import { AUDIO_MANIFEST, type AudioAssetId, type AudioChannel } from './audioManifest';
import { readSoundEnabled } from './audioSettings';

type AudioFactory = (source: string) => HTMLAudioElement;

/** Shared audio playback with channel replacement, mute cleanup, and autoplay-safe failure handling. */
export class AudioManager {
  private enabled = readSoundEnabled();
  private readonly loops = new Map<AudioChannel, HTMLAudioElement>();
  private readonly effects = new Map<HTMLAudioElement, AudioAssetId>();

  constructor(private readonly createAudio: AudioFactory = source => new Audio(source)) {}

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.stopAll();
  }

  async play(id: AudioAssetId, volume?: number): Promise<boolean> {
    if (!this.enabled || typeof window === 'undefined') return false;
    const asset = AUDIO_MANIFEST[id];
    const audio = this.createAudio(asset.src);
    audio.preload = 'auto';
    audio.volume = Math.max(0, Math.min(1, volume ?? asset.volume));
    this.effects.set(audio, id);
    const release = () => this.effects.delete(audio);
    audio.addEventListener('ended', release, { once: true });
    audio.addEventListener('error', release, { once: true });
    try {
      await audio.play();
      return true;
    } catch {
      release();
      return false;
    }
  }

  async playLoop(id: AudioAssetId, volume?: number): Promise<boolean> {
    if (!this.enabled || typeof window === 'undefined') return false;
    const asset = AUDIO_MANIFEST[id];
    if (!('loop' in asset) || asset.loop !== true) return false;
    const previous = this.loops.get(asset.channel);
    if (previous?.src.endsWith(asset.src) && !previous.paused) return true;
    if (previous) this.stopElement(previous);
    const audio = this.createAudio(asset.src);
    audio.preload = 'auto';
    audio.loop = true;
    audio.volume = Math.max(0, Math.min(1, volume ?? asset.volume));
    this.loops.set(asset.channel, audio);
    try {
      await audio.play();
      return true;
    } catch {
      if (this.loops.get(asset.channel) === audio) this.loops.delete(asset.channel);
      this.stopElement(audio);
      return false;
    }
  }

  stopChannel(channel: AudioChannel): void {
    const loop = this.loops.get(channel);
    if (loop) this.stopElement(loop);
    this.loops.delete(channel);
  }

  stopAsset(id: AudioAssetId): void {
    for (const [audio, assetId] of this.effects) {
      if (assetId !== id) continue;
      this.stopElement(audio);
      this.effects.delete(audio);
    }
  }

  stopEffects(): void {
    for (const audio of this.effects.keys()) this.stopElement(audio);
    this.effects.clear();
  }

  stopAll(): void {
    for (const audio of this.loops.values()) this.stopElement(audio);
    this.loops.clear();
    this.stopEffects();
  }

  private stopElement(audio: HTMLAudioElement): void {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
}

export const audioManager = new AudioManager();
