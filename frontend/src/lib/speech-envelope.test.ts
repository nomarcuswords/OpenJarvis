import { describe, expect, it } from 'vitest';
import { computeEnvelope, levelAt } from './speech-envelope';

describe('computeEnvelope', () => {
  it('normalizes loudness so the loudest frame is 1', () => {
    // 1 s at 100 Hz sample rate, 10 fps: first half quiet, second half loud.
    const samples = new Float32Array(100);
    for (let i = 0; i < 50; i++) samples[i] = 0.1;
    for (let i = 50; i < 100; i++) samples[i] = 0.5;
    const env = computeEnvelope(samples, 100, 10);
    expect(env.values.length).toBe(10);
    expect(env.values[9]).toBeCloseTo(1);
    expect(env.values[0]).toBeCloseTo(0.2);
  });

  it('returns zeros for silence instead of dividing by zero', () => {
    const env = computeEnvelope(new Float32Array(30), 30, 10);
    expect(env.values.length).toBe(10);
    expect(env.values.every((v) => v === 0)).toBe(true);
  });
});

describe('levelAt', () => {
  const env = computeEnvelope(Float32Array.from([0, 0, 1, 1]), 4, 2);

  it('samples the frame at the given time', () => {
    expect(levelAt(env, 0.1)).toBe(0);
    expect(levelAt(env, 0.6)).toBeCloseTo(1);
  });

  it('is silent outside the clip', () => {
    expect(levelAt(env, -1)).toBe(0);
    expect(levelAt(env, 5)).toBe(0);
  });
});
