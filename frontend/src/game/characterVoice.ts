/** Character voice playback; recorded clips may be provided without changing callers. */
export type VoiceCue = { text: string; recordingUrl?: string };
export type VoiceStatus = 'playing' | 'stopped';

export class CharacterVoice {
  private audio: HTMLAudioElement | null = null;
  private generation = 0;

  constructor(private readonly onStatus: (status: VoiceStatus) => void) {}

  stop(notify = true): void {
    this.generation += 1;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      this.audio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    if (notify) this.onStatus('stopped');
  }

  play(cue: VoiceCue): void {
    this.stop();
    const generation = this.generation;
    const active = () => generation === this.generation;
    const fallback = () => {
      if (!active() || typeof window === 'undefined' || !('speechSynthesis' in window)
        || typeof SpeechSynthesisUtterance === 'undefined') return;
      const utterance = new SpeechSynthesisUtterance(cue.text);
      utterance.lang = 'ko-KR';
      utterance.rate = 0.9;
      utterance.pitch = 1.25;
      utterance.onstart = () => { if (active()) this.onStatus('playing'); };
      utterance.onend = utterance.onerror = () => { if (active()) this.onStatus('stopped'); };
      window.speechSynthesis.speak(utterance);
    };
    if (!cue.recordingUrl) { fallback(); return; }
    const audio = new Audio(cue.recordingUrl);
    this.audio = audio;
    audio.preload = 'auto';
    audio.onplaying = () => { if (active()) this.onStatus('playing'); };
    audio.onended = () => { if (active()) this.onStatus('stopped'); };
    // A blocked or failed recording falls back without allowing stale callbacks after navigation.
    void audio.play().catch(() => { if (active()) { this.audio = null; fallback(); } });
  }
}
