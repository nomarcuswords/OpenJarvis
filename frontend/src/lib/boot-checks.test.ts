import { afterEach, describe, expect, it, vi } from 'vitest';
import { summarize, withTimeout } from './boot-checks';

afterEach(() => {
  vi.useRealTimers();
});

describe('withTimeout', () => {
  it('passes through a value that arrives in time', async () => {
    await expect(withTimeout(Promise.resolve('up'), 100, 'down')).resolves.toBe('up');
  });

  it('turns a rejection into the fallback', async () => {
    await expect(withTimeout(Promise.reject(new Error('x')), 100, 'down')).resolves.toBe('down');
  });

  it('gives up on a probe that never answers', async () => {
    vi.useFakeTimers();
    const result = withTimeout(new Promise<string>(() => {}), 4000, 'down');
    vi.advanceTimersByTime(4000);
    await expect(result).resolves.toBe('down');
  });
});

describe('summarize', () => {
  it('is nominal when everything is ok', () => {
    expect(summarize([{ status: 'ok', detail: 'A' }, { status: 'ok', detail: 'B' }]).status).toBe('ok');
  });

  it('reports standby subsystems as a warning', () => {
    expect(summarize([{ status: 'ok', detail: 'A' }, { status: 'warn', detail: 'B' }]).status).toBe('warn');
  });

  it('lets any failure win', () => {
    expect(summarize([{ status: 'warn', detail: 'A' }, { status: 'fail', detail: 'B' }]).status).toBe('fail');
  });
});
