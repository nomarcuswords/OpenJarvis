import { useEffect, useRef, useState } from 'react';
import { HudOrb } from './Chat/HudOrb';
import { defaultBootChecks, summarize, type BootCheck, type BootResult } from '../lib/boot-checks';

/**
 * HUD startup sequence: the orb powers up while real system checks report in
 * one line at a time, then the overlay fades away. Any key or click skips it.
 */

const TITLE = 'OPENJARVIS // SYSTEM BOOT';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'GOOD MORNING' : h < 18 ? 'GOOD AFTERNOON' : 'GOOD EVENING';
}

function reducedMotion(): boolean {
  return typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

export function BootSequence({
  onDone,
  checks = defaultBootChecks,
}: {
  onDone: () => void;
  checks?: () => BootCheck[];
}) {
  const [list] = useState(checks);
  const [results, setResults] = useState<(BootResult | null)[]>(() => list.map(() => null));
  const [shown, setShown] = useState(0);      // lines visible
  const [settled, setSettled] = useState(0);  // lines showing their status
  const [typed, setTyped] = useState(0);      // title characters typed
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const resultsRef = useRef(results);
  resultsRef.current = results;

  const reduced = useRef(reducedMotion()).current;
  const step = reduced ? 90 : 340;

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    setLeaving(true);
    setTimeout(onDone, reduced ? 150 : 650);
  };

  // Start every probe at once; the display reveals them at its own pace.
  useEffect(() => {
    list.forEach((check, i) => {
      check.run().then((r) => setResults((prev) => {
        const next = [...prev];
        next[i] = r;
        return next;
      }));
    });
  }, [list]);

  // Title typing
  useEffect(() => {
    if (reduced) { setTyped(TITLE.length); return; }
    const t = setInterval(() => setTyped((n) => (n >= TITLE.length ? n : n + 1)), 28);
    return () => clearInterval(t);
  }, [reduced]);

  // Reveal lines, then their statuses, one beat at a time.
  useEffect(() => {
    const t = setInterval(() => {
      setShown((s) => Math.min(list.length, s + 1));
      setSettled((s) => (s < list.length && resultsRef.current[s] ? s + 1 : s));
    }, step);
    return () => clearInterval(t);
  }, [list.length, step]);

  const allSettled = settled >= list.length;
  useEffect(() => {
    if (!allSettled) return;
    const t = setTimeout(finish, reduced ? 500 : 1600);
    return () => clearTimeout(t);
  }, [allSettled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Skip on any key or click.
  useEffect(() => {
    const skip = () => finish();
    window.addEventListener('keydown', skip);
    return () => window.removeEventListener('keydown', skip);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const summary = allSettled ? summarize(results as BootResult[]) : null;
  const progress = Math.round((settled / list.length) * 100);

  return (
    <div
      className={`boot-overlay${leaving ? ' boot-leaving' : ''}`}
      onClick={finish}
      role="status"
      aria-live="polite"
      aria-label="System boot sequence"
    >
      <div className="boot-panel">
        <div className="boot-orb">
          <HudOrb size={200} label={false} />
        </div>

        <div className="boot-title">
          {TITLE.slice(0, typed)}
          <span className="boot-cursor" aria-hidden="true">_</span>
        </div>

        <ul className="boot-lines">
          {list.slice(0, shown).map((check, i) => {
            const r = i < settled ? results[i] : null;
            return (
              <li key={check.label} className="boot-line">
                <span className="boot-label">{check.label}</span>
                <span className="boot-leader" aria-hidden="true" />
                <span className={`boot-status ${r ? `boot-${r.status}` : 'boot-pending'}`}>
                  {r ? r.detail : '···'}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="boot-progress" aria-hidden="true">
          <div className="boot-progress-fill" style={{ width: `${progress}%` }} />
        </div>

        <div className="boot-footer">
          {summary ? (
            <span className={`boot-summary boot-${summary.status}`}>
              {summary.text} &middot; {greeting()}
            </span>
          ) : (
            <span>INITIALIZING {progress}%</span>
          )}
        </div>
        <div className="boot-skip">PRESS ANY KEY TO SKIP</div>
      </div>
    </div>
  );
}
