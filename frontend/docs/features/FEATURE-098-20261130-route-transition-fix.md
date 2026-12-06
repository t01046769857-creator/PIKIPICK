# FEATURE-098 preview route and transition fix

## Scope

This change is limited to the connected-scene development preview. Approved art, badge/DB logic, V3 rig logic, and the operating world are unchanged.

## Fixes

- The active FEATURE-095 long-walk route ended at native image coordinate `(1850, 410)`, which is inside the spring pool. The endpoint is now `(1850, 445)`, on the painted dirt approach.
- The preview no longer appends a synthetic point at the right image edge. The path therefore stops where the painted trail stops instead of crossing water or vegetation.
- The opaque camera fade using RGB `(104, 78, 58)` was removed. After the painted exit is crossed, the next scene is installed immediately, the camera is centered on Piki, and the existing 160px entry walk provides the passage feeling.
- A low-opacity warm transition cue remains, without hiding the whole scene.

## Verification

- Related Vitest: 12/12 passed.
- Full Vitest: 127/127 passed.
- TypeScript/Vite build: passed.
- Local preview HTTP response: `200` at `/play/world-phaser-scenes?testUnlock=walk` on the active Vite port.
- Browser visual playback: not verified; the Windows browser automation host stopped while resolving the local URL.
