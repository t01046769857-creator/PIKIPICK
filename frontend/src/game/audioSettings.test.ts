import { afterEach, describe, expect, it, vi } from 'vitest';
import { readSoundEnabled, saveSoundEnabled } from './audioSettings';

describe('audio settings', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('defaults to sound on and restores an explicit mute choice', () => {
    expect(readSoundEnabled()).toBe(true);
    const values = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    });
    saveSoundEnabled(false);
    expect(readSoundEnabled()).toBe(false);
    saveSoundEnabled(true);
    expect(readSoundEnabled()).toBe(true);
  });

  it('falls back safely when local storage is unavailable', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    });
    expect(readSoundEnabled()).toBe(true);
    expect(() => saveSoundEnabled(false)).not.toThrow();
  });
});
