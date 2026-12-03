/**
 * Loudness envelope for spoken replies.
 *
 * The HUD orb pulses with Jarvis's voice. Rather than routing playback through
 * a Web Audio graph (which can silence the <audio> element when the context is
 * suspended), the synthesized clip is decoded separately and reduced to a short
 * array of loudness values. The orb then samples that array at the element's
 * currentTime, so playback itself is never touched.
 */

export interface SpeechEnvelope {
  /** Normalized loudness per frame, 0..1. */
  values: Float32Array;
  /** Frames per second of `values`. */
  fps: number;
}

/** Reduce PCM samples to a normalized RMS envelope at `fps` frames per second. */
export function computeEnvelope(
  samples: Float32Array,
  sampleRate: number,
  fps = 60,
): SpeechEnvelope {
  const window = Math.max(1, Math.floor(sampleRate / fps));
  const frames = Math.ceil(samples.length / window);
  const values = new Float32Array(frames);
  let peak = 0;
  for (let f = 0; f < frames; f++) {
    const start = f * window;
    const end = Math.min(start + window, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    values[f] = rms;
    if (rms > peak) peak = rms;
  }
  if (peak > 0) {
    for (let f = 0; f < frames; f++) values[f] /= peak;
  }
  return { values, fps };
}

/** Loudness at `seconds` into the clip, or 0 outside it. */
export function levelAt(envelope: SpeechEnvelope, seconds: number): number {
  const idx = Math.floor(seconds * envelope.fps);
  if (idx < 0 || idx >= envelope.values.length) return 0;
  return envelope.values[idx];
}

/** Decode an audio blob into an envelope. Resolves null when decoding is unavailable. */
export async function envelopeFromBlob(blob: Blob): Promise<SpeechEnvelope | null> {
  const Offline =
    typeof window !== 'undefined'
      ? (window.OfflineAudioContext ??
        (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
          .webkitOfflineAudioContext)
      : undefined;
  if (!Offline) return null;
  try {
    const ctx = new Offline(1, 1, 44100);
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    return computeEnvelope(buffer.getChannelData(0), buffer.sampleRate);
  } catch {
    return null;
  }
}
