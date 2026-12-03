import { useEffect, useRef } from 'react';
import { useAppStore } from '../../lib/store';
import { getSpeechLevel } from '../../lib/tts';

/**
 * Holographic core shown in the HUD theme.
 *
 * Moods, in priority order:
 *   speaking – read-aloud is playing: pulses with the voice's loudness
 *   writing  – reply text is streaming in: pulses as each chunk arrives
 *   thinking – waiting for the first token: rings spin up
 *   idle     – slow breathing
 *
 * Everything is read inside a requestAnimationFrame loop straight from the
 * stores, so the orb never causes React re-renders of the chat.
 */

type Mood = 'idle' | 'thinking' | 'writing' | 'speaking';

const CYAN = '62, 230, 255';
const TICKS = 72;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function HudOrb({ size = 120, label = true }: { size?: number; label?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const reduced = prefersReducedMotion();
    // Per-tick jitter so the spikes look like a waveform, not a uniform ring.
    const jitter = Array.from({ length: TICKS }, (_, i) => 0.35 + 0.65 * Math.abs(Math.sin(i * 12.9898) * 0.5 + Math.sin(i * 3.7) * 0.5));

    let raf = 0;
    let last = performance.now();
    let spin = 0;
    let level = 0;          // smoothed 0..1 drive for glow and spikes
    let textEnergy = 0;     // bumps when reply text grows
    let lastLength = 0;
    let lastConvo: string | null = null;
    let lastLiveAt = -Infinity;
    let writingUntil = 0;   // keeps the talking pulse going after a chunk lands
    let lastMood: Mood | null = null;

    const frame = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;

      const app = useAppStore.getState();
      const stream = app.streamState;
      const live = stream.isStreaming && stream.conversationId === app.activeId;
      const speech = getSpeechLevel();

      // Watch the reply itself rather than the stream buffer: some backends
      // deliver the whole answer in one final chunk, which the stream state
      // only holds for an instant. Growth only counts while (or just after) a
      // stream is live, so switching conversations never fakes a reply.
      if (live) lastLiveAt = now;
      const lastMsg = app.messages[app.messages.length - 1];
      const length = Math.max(
        live ? stream.content.length : 0,
        lastMsg?.role === 'assistant' ? lastMsg.content.length : 0,
      );
      if (app.activeId !== lastConvo) {
        lastConvo = app.activeId;
        lastLength = length;
      }
      if (length > lastLength && now - lastLiveAt < 1500) {
        const added = length - lastLength;
        // Roughly reading pace: ~12 ms per character, capped at 4 s.
        writingUntil = Math.max(writingUntil, now) + Math.min(4000, 300 + added * 12);
        textEnergy = Math.min(1, textEnergy + 0.3 + added / 80);
      }
      lastLength = length;
      textEnergy *= Math.exp(-dt * 4);
      const talking = now < writingUntil;
      // Syllable-like flutter while the reply is "being said".
      const flutter = talking ? Math.abs(Math.sin(now / 95) * Math.sin(now / 260 + 1)) : 0;

      let mood: Mood = 'idle';
      let target = 0;
      if (speech !== null) {
        mood = 'speaking';
        target = 0.15 + 0.85 * speech;
      } else if (talking || (live && stream.content)) {
        mood = 'writing';
        target = 0.2 + 0.8 * Math.max(textEnergy, flutter);
      } else if (live) {
        mood = 'thinking';
        target = 0.25 + 0.1 * Math.sin(now / 180);
      } else {
        target = reduced ? 0.1 : 0.08 + 0.07 * Math.sin(now / 900);
      }
      // Fast attack, slower release, so syllables punch and then settle.
      const rate = target > level ? 18 : 6;
      level += (target - level) * Math.min(1, dt * rate);

      const speed = mood === 'thinking' ? 2.2 : mood === 'idle' ? 0.25 : 0.9;
      if (!reduced) spin += dt * speed;

      if (mood !== lastMood && labelRef.current) {
        labelRef.current.textContent =
          mood === 'speaking' ? 'SPEAKING' : mood === 'writing' ? 'RESPONDING' : mood === 'thinking' ? 'PROCESSING' : 'STANDBY';
        lastMood = mood;
      }

      draw(ctx, size, spin, level, jitter, now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [size]);

  return (
    <div className="flex flex-col items-center select-none" aria-hidden="true">
      <canvas ref={canvasRef} style={{ width: size, height: size }} />
      {label && (
        <div
          ref={labelRef}
          className="mt-1 text-[10px] tracking-[0.3em]"
          style={{ color: 'var(--color-text-tertiary)', fontFamily: 'var(--font-hud)' }}
        >
          STANDBY
        </div>
      )}
    </div>
  );
}

function draw(
  ctx: CanvasRenderingContext2D,
  size: number,
  spin: number,
  level: number,
  jitter: number[],
  now: number,
) {
  const c = size / 2;
  const R = size / 2;
  ctx.clearRect(0, 0, size, size);

  // Halo
  const halo = ctx.createRadialGradient(c, c, R * 0.1, c, c, R);
  halo.addColorStop(0, `rgba(${CYAN}, ${0.18 + 0.4 * level})`);
  halo.addColorStop(0.55, `rgba(${CYAN}, ${0.05 + 0.15 * level})`);
  halo.addColorStop(1, `rgba(${CYAN}, 0)`);
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = `rgba(${CYAN}, 0.9)`;
  ctx.shadowBlur = 6 + 14 * level;
  ctx.lineCap = 'round';

  // Inner ring
  ctx.strokeStyle = `rgba(${CYAN}, ${0.35 + 0.4 * level})`;
  ctx.lineWidth = Math.max(1, R * 0.015);
  ctx.beginPath();
  ctx.arc(c, c, R * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  // Segmented ring, clockwise
  ctx.lineWidth = Math.max(1.5, R * 0.05);
  ctx.strokeStyle = `rgba(${CYAN}, ${0.55 + 0.35 * level})`;
  for (let i = 0; i < 6; i++) {
    const a = spin + (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(c, c, R * 0.56, a, a + Math.PI / 4.5);
    ctx.stroke();
  }

  // Waveform ticks, counter-clockwise; they reach outward with the voice
  ctx.lineWidth = Math.max(1, R * 0.012);
  for (let i = 0; i < TICKS; i++) {
    const a = -spin * 0.4 + (i / TICKS) * Math.PI * 2;
    const wobble = 0.6 + 0.4 * Math.sin(now / 120 + i * 0.7);
    const len = R * (0.03 + 0.17 * level * jitter[i] * wobble);
    const r0 = R * 0.66;
    ctx.strokeStyle = `rgba(${CYAN}, ${0.25 + 0.6 * level * jitter[i]})`;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a) * (r0 + len), c + Math.sin(a) * (r0 + len));
    ctx.stroke();
  }

  // Outer bracket arcs, slow counter-rotation
  ctx.lineWidth = Math.max(1, R * 0.02);
  ctx.strokeStyle = `rgba(${CYAN}, 0.45)`;
  for (let i = 0; i < 2; i++) {
    const a = -spin * 0.6 + i * Math.PI;
    ctx.beginPath();
    ctx.arc(c, c, R * 0.93, a, a + Math.PI * 0.55);
    ctx.stroke();
  }
  ctx.restore();

  // Core
  const coreR = R * (0.2 + 0.1 * level);
  const core = ctx.createRadialGradient(c, c, 0, c, c, coreR);
  core.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  core.addColorStop(0.35, `rgba(${CYAN}, ${0.85 + 0.15 * level})`);
  core.addColorStop(1, `rgba(${CYAN}, 0)`);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(c, c, coreR, 0, Math.PI * 2);
  ctx.fill();
}
