import { audioManager } from './audioManager';

/** Choice rhythm is a replaceable loop; cleanup runs whenever play state changes. */
export function playChoiceRhythm(): () => void {
  void audioManager.playLoop('beatMedium');
  return () => audioManager.stopChannel('rhythm');
}

/** Short synthetic sparkle asset used for an invitation/celebration cue. */
export function playCelebrationChime(): () => void {
  void audioManager.play('sparkle');
  return () => audioManager.stopAsset('sparkle');
}
