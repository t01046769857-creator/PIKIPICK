export type AudioChannel = 'effect' | 'music' | 'rhythm' | 'ambient';

export const AUDIO_MANIFEST = {
  buttonTap: { src: '/audio/sfx/button_tap.wav', channel: 'effect', volume: 0.24 },
  buttonSelect: { src: '/audio/sfx/button_select.wav', channel: 'effect', volume: 0.28 },
  pageTurn: { src: '/audio/sfx/page_turn.wav', channel: 'effect', volume: 0.28 },
  pikiPeek: { src: '/audio/sfx/piki_peek.wav', channel: 'effect', volume: 0.36 },
  pikiTouch: { src: '/audio/sfx/piki_touch.wav', channel: 'effect', volume: 0.38 },
  playStart: { src: '/audio/sfx/play_start.wav', channel: 'effect', volume: 0.38 },
  success: { src: '/audio/sfx/success.wav', channel: 'effect', volume: 0.32 },
  encourage: { src: '/audio/sfx/encourage.wav', channel: 'effect', volume: 0.28 },
  retryGentle: { src: '/audio/sfx/retry_gentle.wav', channel: 'effect', volume: 0.25 },
  playComplete: { src: '/audio/sfx/play_complete.wav', channel: 'effect', volume: 0.32 },
  chestAppear: { src: '/audio/attraction/chest_appear.wav', channel: 'effect', volume: 0.34 },
  chestOpen: { src: '/audio/attraction/chest_open.wav', channel: 'effect', volume: 0.4 },
  badgeEarned: { src: '/audio/attraction/badge_earned.wav', channel: 'effect', volume: 0.38 },
  themeUnlock: { src: '/audio/attraction/theme_unlock.wav', channel: 'effect', volume: 0.4 },
  sparkle: { src: '/audio/attraction/sparkle.wav', channel: 'effect', volume: 0.24 },
  welcome: { src: '/audio/bgm/welcome.wav', channel: 'music', volume: 0.12, loop: true },
  playful: { src: '/audio/bgm/playful.wav', channel: 'music', volume: 0.1, loop: true },
  secretLand: { src: '/audio/bgm/secret_land.wav', channel: 'music', volume: 0.1, loop: true },
  cloudGarden: { src: '/audio/bgm/cloud_garden.wav', channel: 'music', volume: 0.1, loop: true },
  starlightPalace: { src: '/audio/bgm/starlight_palace.wav', channel: 'music', volume: 0.1, loop: true },
  beatSlow: { src: '/audio/rhythm/beat_slow.wav', channel: 'rhythm', volume: 0.13, loop: true },
  beatMedium: { src: '/audio/rhythm/beat_medium.wav', channel: 'rhythm', volume: 0.13, loop: true },
  beatFast: { src: '/audio/rhythm/beat_fast.wav', channel: 'rhythm', volume: 0.13, loop: true },
  springWater: { src: '/audio/ambient/spring_water.wav', channel: 'ambient', volume: 0.12, loop: true },
  gardenBreeze: { src: '/audio/ambient/garden_breeze.wav', channel: 'ambient', volume: 0.1, loop: true },
  starShimmer: { src: '/audio/ambient/star_shimmer.wav', channel: 'ambient', volume: 0.1, loop: true },
} as const satisfies Record<string, { src: string; channel: AudioChannel; volume: number; loop?: boolean }>;

export type AudioAssetId = keyof typeof AUDIO_MANIFEST;
