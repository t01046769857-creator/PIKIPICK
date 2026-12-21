import { afterEach, describe, expect, it, vi } from 'vitest';
import { CharacterVoice } from './characterVoice';

afterEach(() => vi.unstubAllGlobals());

describe('character voice', () => {
  it('uses recorded audio when provided and stops it on cleanup', () => {
    const pause = vi.fn(); const load = vi.fn(); const removeAttribute = vi.fn();
    const play = vi.fn(() => Promise.resolve());
    class AudioStub { pause = pause; load = load; removeAttribute = removeAttribute; play = play; preload = ''; }
    vi.stubGlobal('Audio', AudioStub);
    const voice = new CharacterVoice(vi.fn());
    voice.play({ text: '안녕', recordingUrl: '/voice/hello.mp3' });
    expect(play).toHaveBeenCalledOnce();
    voice.stop();
    expect(pause).toHaveBeenCalledOnce();
    expect(removeAttribute).toHaveBeenCalledWith('src');
    expect(load).toHaveBeenCalledOnce();
  });

  it('ignores a rejected recording after the scene has stopped', async () => {
    let rejectPlayback: (reason: Error) => void = () => {};
    const speech = { cancel: vi.fn(), speak: vi.fn() };
    class AudioStub {
      preload = ''; pause() {} load() {} removeAttribute() {}
      play() { return new Promise<void>((_, reject) => { rejectPlayback = reject; }); }
    }
    class UtteranceStub { constructor(public text: string) {} }
    vi.stubGlobal('Audio', AudioStub);
    vi.stubGlobal('window', { speechSynthesis: speech });
    vi.stubGlobal('SpeechSynthesisUtterance', UtteranceStub);
    const voice = new CharacterVoice(vi.fn());
    voice.play({ text: '안녕', recordingUrl: '/voice/hello.mp3' });
    voice.stop();
    rejectPlayback(new Error('interrupted'));
    await Promise.resolve();
    expect(speech.speak).not.toHaveBeenCalled();
  });
});
