import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from './audioManager';

class FakeAudio extends EventTarget {
  src: string;
  paused = true;
  loop = false;
  preload = '';
  volume = 1;
  play = vi.fn(async () => { this.paused = false; });
  pause = vi.fn(() => { this.paused = true; });
  removeAttribute = vi.fn((name: string) => { if (name === 'src') this.src = ''; });
  load = vi.fn();

  constructor(source: string) { super(); this.src = source; }
}

describe('AudioManager', () => {
  it('plays effects and loops at a safe volume, replacing same-channel loops', async () => {
    vi.stubGlobal('window', {});
    const created: FakeAudio[] = [];
    const manager = new AudioManager(source => {
      const audio = new FakeAudio(source);
      created.push(audio);
      return audio as unknown as HTMLAudioElement;
    });

    expect(await manager.play('buttonTap')).toBe(true);
    expect(created[0].volume).toBe(0.24);
    expect(await manager.playLoop('welcome')).toBe(true);
    expect(await manager.playLoop('playful')).toBe(true);
    expect(created[1].pause).toHaveBeenCalledOnce();
    expect(created[2].loop).toBe(true);
    expect(await manager.playLoop('success')).toBe(false);
    manager.setEnabled(false);
    expect(created[0].pause).toHaveBeenCalledOnce();
    expect(created[2].pause).toHaveBeenCalledOnce();
    expect(await manager.play('badgeEarned')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('does not retain audio after browser autoplay rejection', async () => {
    vi.stubGlobal('window', {});
    const audio = new FakeAudio('/audio/sfx/button_tap.wav');
    audio.play.mockRejectedValueOnce(new Error('autoplay blocked'));
    const manager = new AudioManager(() => audio as unknown as HTMLAudioElement);
    expect(await manager.play('buttonTap')).toBe(false);
    expect(() => manager.stopAll()).not.toThrow();
    vi.unstubAllGlobals();
  });
});
