/**
 * Real system checks shown by the HUD boot sequence.
 *
 * Each check resolves to a short status word. Nothing here can block startup:
 * every probe is raced against a timeout, and failures become a status
 * rather than an exception.
 */
import { checkHealth, fetchServerInfo, fetchModels, fetchTtsHealth, fetchSpeechHealth } from './api';
import { listConnectors } from './connectors-api';

/** sessionStorage flag: the boot sequence already played in this session. */
export const BOOT_SEEN_KEY = 'openjarvis-boot-seen';
/** Window event that replays the boot sequence (Settings → Replay). */
export const REPLAY_BOOT_EVENT = 'openjarvis-replay-boot';

export type BootStatus = 'ok' | 'warn' | 'fail';

export interface BootResult {
  status: BootStatus;
  /** Short readout, e.g. "ONLINE", "OLLAMA", "QWEN3.5:2B". */
  detail: string;
}

export interface BootCheck {
  label: string;
  run: () => Promise<BootResult>;
}

/** Resolve to `fallback` if `promise` rejects or takes longer than `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(fallback); },
    );
  });
}

/** Overall verdict line for the end of the sequence. */
export function summarize(results: BootResult[]): { status: BootStatus; text: string } {
  if (results.some((r) => r.status === 'fail')) {
    return { status: 'fail', text: 'CRITICAL SYSTEMS OFFLINE' };
  }
  if (results.some((r) => r.status === 'warn')) {
    return { status: 'warn', text: 'ONLINE — SOME SUBSYSTEMS IN STANDBY' };
  }
  return { status: 'ok', text: 'ALL SYSTEMS NOMINAL' };
}

const TIMEOUT_MS = 4000;
const NO_RESPONSE: BootResult = { status: 'fail', detail: 'NO RESPONSE' };
const upper = (s: string) => s.toUpperCase();

export function defaultBootChecks(): BootCheck[] {
  // Share one /v1/info request between the engine and model lines.
  let info: ReturnType<typeof fetchServerInfo> | null = null;
  const serverInfo = () => (info ??= fetchServerInfo());

  return [
    {
      label: 'API SERVER',
      run: () => withTimeout(
        checkHealth().then((ok): BootResult => (ok ? { status: 'ok', detail: 'ONLINE' } : NO_RESPONSE)),
        TIMEOUT_MS, NO_RESPONSE,
      ),
    },
    {
      label: 'INFERENCE ENGINE',
      run: () => withTimeout(
        serverInfo().then((i): BootResult => ({ status: 'ok', detail: upper(i.engine || 'ONLINE') })),
        TIMEOUT_MS, NO_RESPONSE,
      ),
    },
    {
      label: 'LANGUAGE MODEL',
      run: () => withTimeout(
        Promise.all([serverInfo().catch(() => null), fetchModels().catch(() => [])]).then(([i, models]): BootResult => {
          const name = i?.model || models[0]?.id;
          return name ? { status: 'ok', detail: upper(name) } : { status: 'fail', detail: 'NOT LOADED' };
        }),
        TIMEOUT_MS, NO_RESPONSE,
      ),
    },
    {
      label: 'VOICE SYNTHESIS',
      run: () => withTimeout(
        fetchTtsHealth().then((h): BootResult => (h.available
          ? { status: 'ok', detail: upper(h.backend || 'ONLINE') }
          : { status: 'warn', detail: 'STANDBY' })),
        TIMEOUT_MS, { status: 'warn', detail: 'STANDBY' },
      ),
    },
    {
      label: 'SPEECH RECOGNITION',
      run: () => withTimeout(
        fetchSpeechHealth().then((h): BootResult => (h.available
          ? { status: 'ok', detail: upper(h.backend || 'ONLINE') }
          : { status: 'warn', detail: 'STANDBY' })),
        TIMEOUT_MS, { status: 'warn', detail: 'STANDBY' },
      ),
    },
    {
      label: 'DATA SOURCES',
      run: () => withTimeout(
        listConnectors().then((list): BootResult => {
          const n = list.filter((c) => c.connected).length;
          return { status: 'ok', detail: n ? `${n} LINKED` : 'NONE LINKED' };
        }),
        TIMEOUT_MS, { status: 'warn', detail: 'UNAVAILABLE' },
      ),
    },
  ];
}
