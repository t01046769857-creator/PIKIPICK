# PIKIPICK 오디오 에셋 목록

## 제공 파일

`PIKIPICK_actual_audio.zip`의 WAV 26개를 기존 `frontend/public/audio/` 분류에 병합했다. 각 목적 파일은 기존에 없음을 확인하고 exclusive-create 방식으로 저장했다. 음원은 한국어 캐릭터 녹음이 아닌 합성 효과음·음악이다.

| 분류 | 수 | 적용 화면 및 재생 시점 |
|---|---:|---|
| SFX | 10 | 전 화면 버튼 탭, 화면 선택/넘김, 피키 첫 접촉, 놀이 시작·정답·다시 시도·완료 |
| Attraction | 5 | 보물상자 등장·열림, 새 배지, 테마 해금, 반짝임 |
| BGM | 5 | 첫 만남, 놀이, 비밀나라, 구름 정원, 별빛 궁전 |
| Rhythm | 3 | RPS 선택 대기 박자. 현재 선택 템포는 `beat_medium`; 나머지는 자산으로 보존 |
| Ambient | 3 | 비밀나라 기본 환경, 마법 샘, 구름 정원/별빛 궁전 이동 |

## 런타임 연결

- Manifest: `frontend/src/game/audioManifest.ts`
- 재생·채널·음소거·중복 loop 관리: `frontend/src/game/audioManager.ts`
- 실제 DOM 버튼 및 링크 클릭은 root capture listener에서 button tap을 재생한다. 실패한 autoplay는 놀이 입력을 막지 않는다.
- App의 화면 상태가 전환될 때 BGM/리듬/환경음 채널을 교체하거나 종료한다. 페이지 종료 시 AudioManager 채널과 피키 TTS를 정리한다.
- 새 배지·상자·테마 해금은 기존 서버 확인 이벤트를 소비한다. 프론트 진행값을 보상 조건으로 사용하지 않는다.
- 반복 후보 WAV는 ZIP 동봉 목록의 loop 표시를 따랐다. 실제 브라우저에서 반복 경계/음색 이상을 청취 QA하고 기기별 전체 loop 품질을 확인하는 작업은 남아 있다.
- 음성 안내는 기존 `CharacterVoice` 한국어 TTS를 유지한다. 음소거는 기존 저장 설정을 사용한다.

## 실제 파일

- `frontend/public/audio/sfx/`: button_tap, button_select, piki_peek, piki_touch, play_start, success, encourage, retry_gentle, play_complete, page_turn
- `frontend/public/audio/attraction/`: chest_appear, chest_open, badge_earned, theme_unlock, sparkle
- `frontend/public/audio/bgm/`: welcome, playful, secret_land, cloud_garden, starlight_palace
- `frontend/public/audio/rhythm/`: beat_slow, beat_medium, beat_fast
- `frontend/public/audio/ambient/`: spring_water, garden_breeze, star_shimmer
- `frontend/public/audio/voice/`: ZIP에 한국어 음성 파일 없음

실제 Chrome 브라우저 재생 검증 결과는 Phase 01 진행 문서에 기록한다.
