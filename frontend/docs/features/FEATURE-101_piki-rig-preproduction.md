# FEATURE-101 — 피키 측면 리깅 및 워크 사이클 사전 설계

## 범위와 결론

이번 조사는 소스·PNG·매니페스트를 읽어 확인했다. 런타임 코드, 기존 캐릭터 원화, 패키지, DB는 수정하지 않았다. 권장안은 **새 이미지를 바로 리깅하는 것이 아니라, 기존 Explorer 측면 원화를 기준으로 관절이 보이지 않는 연결부와 발 지지점을 명시한 원화 마스터를 먼저 제작한 뒤 Phaser Container로 소규모 워크 사이클을 검증하는 것**이다. 현재 실행 중인 캐릭터는 스켈레톤 리그가 아니라 정지 PNG와 전신 걷기 프레임을 교체하는 구조다.

기준 원화는 프로젝트에 있는 [Explorer 원본 참조](../../src/assets/characters/piki/adventure/piki-explorer-original-user-reference.png)와 [오른쪽 측면 러닝 원화](../../src/assets/characters/piki/adventure/piki-explorer-run-right-source.png)다. 참고용으로 [PIKI_MASTER_A](../../src/assets/characters/piki/references/PIKI_MASTER_A.png)도 보존되어 있지만 정면 표정 시트에 가까워 측면 파츠의 위치 기준으로 쓰기 어렵다.

## 현재 두 이동 체계 — 좌표를 혼합하지 말 것

| 실행 경로 | 현재 코드상 좌표계 | 이동 속도 | 상태 |
|---|---:|---:|---|
| 일반 앱의 비밀나라 대시보드 `LxpSecretLandDashboard` | 9,000×900 월드, 900×420 뷰포트 | 100 world px/s | 일반 사용자용 화면. SVG/DOM 경로와 별도 스크롤 뷰포트 사용 |
| `/play/world-phaser` 기본 실행 | 14,554×1,200 월드, `secretLandRoute` 40점 | 운영 200 world px/s | Phaser 기본 경로. 씬에서 직접 선택한 Catmull–Rom 경로 |
| `/play/world-phaser?testUnlock=walk&prototypeLongWalk=6` | 13,000×1,200 | 개발 2,000 world px/s | 개발 후보. `FULL_WORLD_ROUTE`/`FULL_WORLD_ART`를 사용하므로 기본 월드 좌표의 근거로 쓰지 않음 |

Phaser는 `Scale.RESIZE`로 호스트 크기에 맞추고, 별도의 Phaser 카메라 `startFollow` 대신 `cameraX/cameraY`와 `worldToScreen()`으로 화면 좌표를 계산한다. `viewportScale = max(viewWidth/worldWidth, viewHeight/1200)`이고 피키의 표시 폭은 월드 확대율과 무관하게 116 화면 px로 고정된다. PC·태블릿은 동일한 CSS 픽셀 크기라도 월드의 화면 내 확대율이 달라져 피키 대 배경 상대 크기가 달라질 수 있다. Phaser 리그를 붙일 때 화면 픽셀 좌표와 월드/경로 좌표를 구분해야 한다.

### 기본 Phaser 월드 보행 중심선

아래는 `SecretLandPhaserScene.tsx`의 기본 `secretLandRoute`이며, 점 사이를 Catmull–Rom으로 보간한다. 노드 간 직선 합은 약 14,392.7px, 현재 코드와 같은 구간별 16분할 추정 곡선 길이는 약 14,415.6px다. 이는 코드 좌표에서 계산한 값이며 이미지 위 접지의 시각적 승인 결과는 아니다.

| 노드 | X | Y | 노드 | X | Y | 노드 | X | Y | 노드 | X | Y |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 550 | 920 | 10 | 1315 | 555 | 20 | 4190 | 780 | 30 | 9390 | 780 |
| 1 | 1070 | 865 | 11 | 1320 | 635 | 21 | 4710 | 800 | 31 | 9910 | 770 |
| 2 | 1290 | 840 | 12 | 1350 | 720 | 22 | 5230 | 840 | 32 | 10430 | 760 |
| 3 | 1370 | 795 | 13 | 1370 | 795 | 23 | 5750 | 840 | 33 | 10950 | 760 |
| 4 | 1350 | 720 | 14 | 1510 | 840 | 24 | 6270 | 840 | 34 | 11470 | 760 |
| 5 | 1320 | 635 | 15 | 1590 | 825 | 25 | 6790 | 825 | 35 | 11990 | 770 |
| 6 | 1315 | 555 | 16 | 2110 | 800 | 26 | 7310 | 700 | 36 | 12510 | 780 |
| 7 | 1350 | 475 | 17 | 2630 | 850 | 27 | 7830 | 550 | 37 | 13030 | 780 |
| 8 | 1435 | 415 | 18 | 3150 | 810 | 28 | 8350 | 610 | 38 | 13550 | 700 |
| 9 | 1350 | 475 | 19 | 3670 | 790 | 29 | 8870 | 770 | 39 | 13950 | 600 |

새싹 언덕은 노드 2–14가 같은 돌길을 올라갔다가 되돌아오는 분기다. 평지 연결 구간은 대체로 y=760–850이다. 무지개 다리 구간은 노드 24–29로 본다. 이미지 월드 y는 아래쪽이 양수다.

| 구간 | 시작→끝 | Δy/Δx | 현 좌표의 직선 기울기 | 설계상 해석 |
|---|---|---:|---:|---|
| 다리 진입 | (6270,840)→(6790,825) | -0.029 | -1.7° | 거의 평지 |
| 오르막 1 | (6790,825)→(7310,700) | -0.240 | -13.5° | 상승 |
| 오르막 2/정상 접근 | (7310,700)→(7830,550) | -0.288 | -16.1° | 가장 가파른 상승 |
| 정상 후 하산 1 | (7830,550)→(8350,610) | +0.115 | +6.6° | 하강 시작 |
| 하산/출구 | (8350,610)→(8870,770) | +0.308 | +17.1° | 가장 가파른 하강 |

각도는 노드 사이 직선의 근삿값이다. 실제 Catmull–Rom의 순간 접선각과 다리 원화의 보행 데크 기울기는 별도 비교가 필요하다.

### 앱 대시보드 경로(별도 좌표계)

`LxpSecretLandDashboard.tsx`의 `adventureRoute`는 9,000×900 안에 27개 점을 둔다. 5개 장소 stop은 routeNode `[1, 7, 14, 20, 25]`를 사용한다. 다리 주변은 `(3800,570) → (4030,510) → (4150,470) → (4400,410) → (4520,440) → (4640,470) → (4800,485) → (5080,510) → (5315,445) → (6300,610)`이다. 이 경로는 코드 기반 풍경에서 쓰며 Phaser 기본 다리 경로 `(6790..8870)`와 한 표로 합치면 안 된다. 현재 카메라/지면 평가와 새 리그 기준은 Phaser 경로를 주 기준으로 삼고, 대시보드 축소판은 별도 어댑터로 연결한다.

## 실제 피키 자산 및 리깅 여부

### 현재 런타임에서 쓰는 에셋

| 파일 | 해상도·모드 | Alpha 범위(Alpha>0, 오른쪽/아래 경계 exclusive) | 실제 사용 |
|---|---|---|---|
| `adventure/piki-explorer-idle-front.png` | 1312×1199 RGBA | (0,0)–(1242,1199) | Phaser 및 대시보드 정지 프레임 |
| `adventure/walk-v2/right/piki-walk-right-01..04.png` | 각 1254×1254 RGBA | 프레임별 상이; 아래 값 참고 | Phaser와 대시보드 걷기 텍스처 |
| `adventure/walk-v2/left/piki-walk-left-01..04.png` | 각 1254×1254 RGBA | 프레임별 상이; 아래 값 참고 | Phaser와 대시보드 걷기 텍스처 |
| `adventure/piki-explorer-run-right-source.png` | 1254×1254 RGBA | (0,0)–(1236,1222) | 대시보드 방향별 달리기 그림. 기본 Phaser 걷기 프레임은 아님 |
| `adventure/piki-explorer-run-left-source.png` | 1254×1254 RGBA | (0,23)–(1222,1254) | 대시보드 방향별 달리기 그림 |
| `adventure/piki-explorer-original-user-reference.png` | 1460×1078 RGBA | (0,28)–(1436,1078) | 원본 참조, 런타임 이동 프레임은 아님 |

현재 walk-v2 Alpha>0 bounds:

| 방향 | 프레임 01 | 프레임 02 | 프레임 03 | 프레임 04 |
|---|---|---|---|---|
| 왼쪽 | (260,78)–(995,1198) | (256,78)–(997,1198) | (266,78)–(987,1198) | (262,78)–(993,1198) |
| 오른쪽 | (220,78)–(1034,1198) | (212,78)–(1043,1198) | (214,78)–(1040,1198) | (214,78)–(1041,1198) |

범위는 비투명 픽셀 전체를 포함하고 흐린 그림자/반투명 픽셀도 포함하므로 발바닥 측정치로 사용하지 않는다. 예를 들어 현재 Phaser는 정지 프레임 폭 116×약106 화면 px, 이동 프레임 116×116 화면 px로 설정한다. 또한 정지·이동 origin은 각각 `(668/1312,1191/1199)`와 `(627/1254,1198/1254)`여서 정지↔걷기 전환 때 anchor가 달라진다. walk-v2는 캔버스 가운데 x=627을 공통 origin으로 쓰지만 지지발은 프레임마다 옮겨간다. 화면 표시 폭도 프레임의 투명 여백과 silhouette 크기에 따라 달라질 수 있다.

### 기존 파츠/후보의 재사용 한계

- `adventure/rig/`의 8개 PNG는 정면 디자인의 머리, 눈, 입, 몸통, 손 흔들기/뻗기 파츠다. 2.5D 측면 Explorer 캐릭터의 관절 위치·시점·색칠 경계가 맞지 않아 측면 걷기 리그에 직접 합성하기 어렵다.
- `adventure/walk-v3-review/manifest.json`은 8개 후보를 `REVIEW_ONLY_NOT_RUNTIME_APPROVED`라고 표시한다. 캔버스와 밑선을 맞췄을 뿐 지지발 x, 좌우 발바닥, contact/pass 단계는 미검증이다. 런타임 적용 후보가 아니다.
- `piki-explorer-motion-reference-sheet.png`는 checkerboard가 실제 RGB 그림에 포함되어 투명 스프라이트시트가 아니다. 자동 자르기나 런타임 텍스처로 사용하지 않는다.
- 현재 코드에는 뼈대/관절 계층이 없다. 완성된 캐릭터 전체 PNG 프레임을 4장씩 텍스처 교체한다. 앞/뒤 다리의 가림은 각 PNG 안에 이미 그려진다.

## 현재 발 접점·워크 사이클의 원인

`SecretLandPhaserScene.tsx`는 `WALK_FRAME_DISTANCE=20`마다 4개 이미지를 순환하고, 기본 속도 200px/s에서는 프레임이 약 10번/초 바뀐다. 개발 속도 2,000px/s에서는 거리 기준 프레임 변화 요구가 약 100번/초가 되어 60Hz 화면에서 여러 프레임을 건너뛸 수 있다. 개발 고속 주행은 월드 횡단 확인에는 유용하지만 자연스러운 걸음 검수 기준으로 쓰기 어렵다.

화면상 피키 위치는 보행 경로 점을 Sprite의 origin으로 놓아 밑선에 정렬하는 방식이다. 고정된 단일 발 위치만 경로에 붙이고, 각 프레임에서 지지하는 신발/발의 위치를 계산하지 않는다. `LxpSecretLandDashboard`에는 walk-v2 프레임별 발 x 기록이 있으나 화면의 좌우 점프를 줄이려고 실제 렌더 anchor는 공통 캔버스 중앙으로 두고 있다. 이 방식은 몸 전체의 프레임 흔들림을 줄이지만 지지발의 월드 위치는 고정하지 않는다. 따라서 이동 중 미끄러짐은 자연스러운 결과다.

오르막/내리막에서는 Catmull–Rom 경로의 y만 따라가며 몸통 기울기, 발바닥 접선, 무릎 위치를 풀지 않는다. 평지에서 보이는 anchor drift와 경사면에서 보이는 뜸/관통은 별도 문제로 다뤄야 한다. 기존 화면과 거리를 변경하지 않고 고치려면 새 artwork의 공통 pivot + 지지발 메타데이터와 런타임 발 접촉 해결기가 함께 필요하다.

## 새 Rig-ready 원화/파츠 제작 사양(초안)

아래는 원화가 제작될 때 사용할 **기준 아트보드 좌표 초안**이지, 현재 PNG에서 측정한 해부학 좌표가 아니다. 중립 오른쪽 측면 원화가 나오면 관절 중심을 최종 조정하고 좌우 발 접촉을 실제 프레임으로 검증한다.

- 공통 마스터 보드: **1536×1536 RGBA**, 발바닥 기준선 `y=1450`, 캐릭터 전체 실루엣 목표 `x=240..1320, y=64..1450`.
- 출력은 공통 마스터와 같은 Registration을 보존한다. 저장 용량을 위해 개별 레이어 PNG를 트리밍할 때는 `sourceSize`, `spriteSourceSize`, `trimOffset`, `pivot`, `parent`, `drawOrder`, `supportFoot`를 JSON에 기록한다. 트리밍 PNG를 다시 원점에 붙이기 위한 위치 데이터가 필수다.
- 모든 부분의 관절 연결은 관절을 가릴 수 있도록 24–40px(마스터 해상도 기준) 겹침을 둔다. 보이지 않는 뒤쪽 다리/팔도 완전한 독립 실루엣으로 그린다. 배경색/체커보드를 픽셀로 칠하지 않고 alpha 0으로 둔다. 안티앨리어싱 가장자리의 matte/halo와 crop된 손발은 금지한다.
- 오른쪽 측면을 기준으로 `near/far` 팔다리를 분리한다. 왼쪽 바라보기는 우선 좌우 반전하지만, 얼굴/손전등/가방/별 로고 같은 비대칭은 flip 시 어색할 수 있으므로 액세서리 swap·방향별 face overlay를 JSON에 명시한다. 필요하면 왼쪽 전용 정리 파츠만 추가 제작한다.

| 파일명 | 권장 트림 PNG 크기(px) | 공통 보드상 배치 영역 x,y,w,h | 권장 Pivot/연결점(보드 좌표) | Parent · Draw Order | 관절 범위 초안 | 겹침 |
|---|---:|---|---|---|---|---|
| `piki-side-head-shell.png` | 760×760 | 390,170,760,760 | 목 (770,790) | torso/head · 60 | 목 ±5° | 목 32px |
| `piki-side-hat-goggles.png` | 820×470 | 350,50,820,470 | 모자 중심 (770,420) | head · 70 | ±4° bob | 머리 위 28px |
| `piki-side-face-profile.png` *(표정 전환 필요 시)* | 420×360 | 690,365,420,360 | 머리 local 기준 (770,560) | head · 65 | 고정 | 얼굴 셸 안쪽 16px |
| `piki-side-torso-scarf.png` | 640×590 | 470,700,640,590 | 허리 (770,1120), 어깨 (800,820) | pelvis→torso · 50 | ±4° | 허리/목 32px |
| `piki-side-pelvis-shorts.png` | 500×390 | 520,1060,500,390 | Root/hip (770,1160) | root · 40 | ±3° bob | 양쪽 hip 36px |
| `piki-side-far-thigh.png` | 360×390 | 540,1100,360,390 | hip (700,1170), knee (660,1350) | pelvis/far leg · 20 | hip ±28° | hip 40px |
| `piki-side-far-shin.png` | 340×350 | 490,1270,340,350 | knee (660,1350), ankle (590,1440) | far thigh→shin · 21 | knee 0..55° | knee 36px |
| `piki-side-far-boot.png` | 390×260 | 420,1330,390,260 | ankle (590,1440), sole contact (560,1450) | far shin→boot · 22 | ankle ±12° | ankle 32px |
| `piki-side-near-thigh.png` | 370×390 | 650,1100,370,390 | hip (820,1170), knee (860,1350) | pelvis/near leg · 41 | hip ±28° | hip 40px |
| `piki-side-near-shin.png` | 350×350 | 700,1270,350,350 | knee (860,1350), ankle (990,1440) | near thigh→shin · 42 | knee 0..55° | knee 36px |
| `piki-side-near-boot.png` | 400×260 | 820,1330,400,260 | ankle (990,1440), sole contact (1020,1450) | near shin→boot · 43 | ankle ±12° | ankle 32px |
| `piki-side-far-upper-arm.png` | 300×290 | 610,780,300,290 | shoulder (760,850), elbow (720,1010) | torso/far arm · 30 | shoulder ±24° | shoulder/elbow 32px |
| `piki-side-far-forearm.png` | 300×300 | 570,940,300,300 | elbow (720,1010), wrist (680,1120) | upper→forearm · 31 | elbow 0..95° | elbow/wrist 30px |
| `piki-side-far-hand.png` | 210×190 | 590,1030,210,190 | wrist (680,1120) | forearm/hand · 32 | wrist ±15° | wrist 24px |
| `piki-side-near-upper-arm.png` | 310×300 | 800,780,310,300 | shoulder (900,850), elbow (1010,1010) | torso/near arm · 55 | shoulder ±24° | shoulder/elbow 32px |
| `piki-side-near-forearm.png` | 310×300 | 860,940,310,300 | elbow (1010,1010), wrist (950,1120) | upper→forearm · 56 | elbow 0..95° | elbow/wrist 30px |
| `piki-side-near-hand.png` | 210×190 | 850,1030,210,190 | wrist (950,1120) | forearm/hand · 57 | wrist ±15° | wrist 24px |
| `piki-side-backpack-lantern.png` | 520×650 | 250,760,520,650 | strap attach (690,850), lantern hinge (480,1120) | torso/back · 10; lantern swing sublayer · 58 | pack ±3°, lamp ±8° | strap 28px |

최종 관절값은 아트보드에 검은 십자/명도 표식을 넣은 **작업용 가이드 레이어**로 제공하고, 배포 PNG에서는 가이드를 제거한다. 모든 파츠가 같은 1536² 전체 캔버스인 무거운 출력 대신 트리밍 파일+JSON 등록을 권장한다. 아트보드 기준 등록 좌표는 유지되어야 한다.

### 계층과 가림

역할별 부모 관계는 `world/groundContact → pelvis → torso → head → hat/face`를 기본으로 하며 팔다리는 pelvis/torso 관절 자식이다. **부모 관계와 Draw Order는 별개**다. 표의 초기 측면 Draw Order 번호를 뒤→앞으로 읽으면 `backpack → far leg → far arm → pelvis → near leg → torso/scarf → near arm/hand → lantern → head → face → hat`이다. 몸통은 허리·어깨 연결부를 덮어 관절 틈을 막는다. 걷기 contact/pass에서 앞·뒤 다리가 교차할 때만 cycle event로 near/far 다리(필요 시 팔) 순서를 교대한다. 모든 Pivot과 번호는 승인 측면 마스터에 맞춰 재검증할 초안이다.

별도 Mermaid 파일: [piki-rig-hierarchy.mmd](./piki-rig-hierarchy.mmd).

## 리깅 구현 방식 비교 및 권장

| 방식 | 현재 호환/비용 | 장점 | 제한·위험 | 판단 |
|---|---|---|---|---|
| Phaser Container + Phaser Tween | Phaser 4.2.1 이미 사용, 신규 의존성 없음 | 동일 렌더러/카메라/깊이 순서, 스프라이트 계층/Pivot, 가벼운 rig prototype | 2-bone IK, 발 접촉·스키닝을 직접 구현해야 함; Tween만으로 지속적인 cycle을 구성하면 이동과 위상 관리가 분리될 수 있음 | **1차 권장.** Phaser Container 계층에 직접 업데이트하는 gait solver, Tween은 짧은 보조 동작에만 사용 |
| GSAP cutout | 저장소에 3.15.1 설치되어 있음(보물상자 실험에서 도입) | timeline/label/ease로 인사·착지·문 통과 같은 연출을 묶기 좋음 | 게임 매 프레임 경로/발 IK를 GSAP tween으로 만들면 게임 업데이트와 시계가 이중화될 수 있음 | 선택적 연출용. cycle 루프의 권위 있는 clock으로 쓰지 않음 |
| PixiJS Sprite/Container | 저장소에 8.23.0, 별도 canvas 프로토타입에서 사용 | scene graph와 transform이 편리하고 독립 lab에 적합 | Phaser와 렌더러/캔버스/좌표계를 분리하면 캡처·깊이·카메라 입력이 복잡해짐 | **운영 캐릭터에는 비권장.** 보물상자와 같은 독립 실험에 한정 |
| Rive | 현재 프로젝트에 미설치; WebGL 2 런타임 | 상태 머신·벡터/리깅 도구가 함께 있어 아티스트 handoff 용이 | 별도 런타임/canvas, Phaser 깊이·월드 좌표 연결 검증 필요. Rive 런타임은 MIT지만 도구에서 export/ship 가능한 플랜 조건은 현재 요금표 확인 필요 | 복잡한 UI/상태형 캐릭터가 필요할 때 비교 프로토타입. 지금은 과투자 |
| Spine | 미설치; Phaser 통합 시 runtime/plugin 호환 검증 필요 | 성숙한 2D skeletal/mesh deformation, timeline/skin/slot | Spine Editor 상용 라이선스·버전 호환·빌드 자산 파이프라인 비용. 단순 cutout에는 제작 오버헤드 큼 | 정교한 mesh/deformation이 승인 요구로 확인될 때만 선정 |
| Phaser SpriteSheet/Texture Atlas | 이미 로더/애니메이션 API가 포함됨 | 기존 전신 그림체를 유지하고, 검수된 완성 프레임 재생에 가장 단순 | 모든 보폭/경사/가림 포즈를 그려야 해 용량과 원화 제작량 증가; 접지 수정은 프레임 재작업 | fallback 및 최종 감성 원화에 적합. 지금의 개별 PNG 4장보다 승인된 8–10 frame atlas가 바람직 |

Phaser Container는 아이들을 그룹으로 변환/회전하고 깊이 순서를 구성한다. Phaser Tween은 임의 객체의 속성을 움직일 수 있다. Pixi Container도 자식 좌표 변환을 누적한다. 이 프로젝트는 Phaser가 이미 입력/카메라/월드 렌더를 소유하므로 같은 캐릭터를 두 렌더러에서 구현하는 이득보다 통합 부담이 크다. 자세한 API는 [Phaser Container](https://docs.phaser.io/phaser/concepts/gameobjects/container), [Phaser Tween](https://docs.phaser.io/phaser/concepts/tweens), [Pixi Container](https://pixijs.com/8.x/guides/components/scene-objects/container), [GSAP Timeline](https://gsap.com/docs/v3/GSAP/Timeline/)을 참고한다.

라이선스/비용은 2026-11-27 조사 시점 기준이다. Phaser와 PixiJS는 저장소/공식 배포 기준 MIT, GSAP은 공식 Standard “no charge” 조건, Rive runtime은 MIT로 안내되지만 Rive Editor 내보내기 플랜 조건이 별도로 있다. Spine은 편집기/런타임 라이선스 조건이 적용된다. 도입 직전 최신 약관을 다시 확인한다: [Phaser license](https://github.com/phaserjs/phaser/blob/master/LICENSE.md), [PixiJS package](https://github.com/pixijs/pixijs), [GSAP license](https://gsap.com/standard-license), [Rive plans](https://www.rive.app/pricing), [Spine license/purchase](https://esotericsoftware.com/spine-purchase).

## 워크 사이클·발 접지 설계

1. **평지 기준 포즈:** 오른쪽 측면 8 phase를 제작한다: near-foot contact → compression → passing → lift → far-foot contact → compression → passing → lift. 좌우발을 번갈아 지지하고 팔은 반대 다리와 반대 위상으로 흔든다. 너무 큰 점프 대신 5–8px 수준의 몸통 bob을 상한으로 시험한다.
2. **속도 동기:** 현재 운영 200 world px/s에서 cycle 0.8–1.0초(약 2.0–2.5Hz), cycle 이동 160–200 world px, 발 교대 간격 80–100px를 시작값으로 둔다. 제작 프레임에서 발이 닿는 contact 구간은 45–60% 유지한다. 100px/s 대시보드에는 cycle frequency를 절반 수준으로 적용할 수 있다. 2,000px/s는 고속 검사 전용이며 동일 cycle 재생을 미관 검수로 간주하지 않는다.
3. **지원발 / root:** root 위치는 경로 위 캐릭터 기준점이다. 지지 구간에서는 support-foot의 world X/Y를 고정하고 골반/무릎이 뒤로 뻗게 한다. swing 구간만 다음 접촉 위치로 포물선 이동한다. sprite anchor는 캔버스 중앙 하나로 고정하지 말고 프레임 메타의 `supportFoot`/`nearSole`/`farSole`을 통해 보정한다. 캐릭터의 전체 바닥 anchor와 두 발의 애니메이션 접촉점은 서로 다른 값이다.
4. **경사:** Catmull–Rom 접선으로 지면 tangent/normal을 얻는다. 우선 몸통 기울기를 약 ±8° 이내로 제한하고, 발바닥은 local tangent를 따라 회전한다. 무지개 다리의 현재 노드 직선은 약 -16.1°까지 올라가고 +17.1°까지 내려간다. 해당 범위에서 2-bone leg IK를 프로토타입으로 확인한다. IK가 필요 없을 만큼 단순한 원화인지 확인되면 solver를 줄인다.
5. **역방향:** right rig를 단순 flip할 때 얼굴, backpack/lantern, 별 장식 방향을 검사한다. 비대칭이 어색하면 좌향용 액세서리/얼굴 overlay만 추가한다. 경로 방향과 프레임 phase를 분리해 방향을 바꾸더라도 발 접촉 주기가 즉시 반전/점프하지 않도록 phase를 이어간다.

Foot IK는 평지 전신 프레임만 쓰면 불필요할 수 있지만, 요청된 경사면에서 발을 고정하고 신발 각도를 지면에 맞추려면 최소 2관절 위치 해결이 유용하다. Phaser 자체에 없는 정밀 리깅 기능을 외부 라이브러리로 가져오기보다, 우선 가까운 다리의 2-bone 계산만 작은 실험으로 확인한다.

## 이미지 제작 AI/외부 아티스트 전달 프롬프트

> PIKIPICK 승인 Explorer 피키의 기존 측면 원화를 정체성·재질·조명·색상 기준으로 사용해 2.5D 동화풍의 **오른쪽 측면 중립 리그 마스터**를 설계한다. 정면 PIKI_MASTER_A의 선화 스타일을 측면에 섞거나 완전히 다른 캐릭터로 바꾸지 않는다. 투명 1536×1536 공통 아트보드, 발바닥 기준 y=1450. 카메라 정측면/약한 기존 2.5D 원근을 일정하게 유지한다. 팔·다리는 걷기 포즈가 아닌 관절이 읽히는 중립 자세이며, 좌우/near/far 다리와 팔을 완전한 독립 레이어로 분리한다. 각 파츠는 원래 다른 레이어에 가려지는 영역까지 관절 안쪽으로 24–40px 연장해 회전 시 구멍이 생기지 않게 한다. 머리·모자/고글·몸통/스카프·골반·near/far 위팔·아래팔·손·허벅지·종아리·신발·배낭·랜턴을 각각 개별 투명 PNG와 동일 위치 PSD/ORA로 전달한다. 파츠 외부는 alpha=0, checkerboard 미삽입, 바닥 그림자와 텍스트 미포함. 각 파츠 pivot, 관절 연결점, 지지발/스윙발 sole 좌표를 JSON으로 제공한다. 먼저 단일 마스터와 layered proof를 검수하고, 승인 전에 걷기 프레임을 양산하지 않는다.

**금지:** 체커보드 픽셀, 흰색/검정 배경, 그림자 baked-in, 잘린 손·발, 근접/원거리 다리가 한 레이어에 합쳐짐, 연결부 아래가 비어 있는 조각, 좌우 프레임마다 달라지는 캐릭터 크기/카메라, 기존 피키의 모자·고글·스카프·별·배낭 디자인 임의 변경.

## 단계별 검증 계획 및 남은 불확실성

1. 승인된 측면 마스터 1장과 관절 가이드, 8개 walk keypose를 외부 제작한다. 기존 원화 파일은 보존한다.
2. Phaser Container에서 평지 우/좌 한 주기만 재생하고 support-foot 월드 위치 편차, silhouette 크기, 투명 joint gap을 측정한다.
3. 기존 기본 Phaser 경로의 평지→다리 진입→상승→정상→하산 샘플을 통과시켜 tangent 및 발 접촉을 확인한다. 2,000px/s에서는 프레임 샘플링만 평가하고 보행 품질 승인에는 200px/s를 쓴다.
4. `Scale.RESIZE`에서 1440×900, 1024×768, 768×1024와 DPR 1/2를 확인한다. 파츠 texture 수, overdraw, memory, `update` 비용도 tablet 기기에서 측정한다.
5. 경사에서 2-bone IK가 부족하거나 mesh 변형이 꼭 필요한 것으로 드러날 때만 Rive/Spine을 비교 프로토타입으로 올린다.

현재 접지 계산이 화면에서 어느 프레임에 실제로 미끄러지는지는 이번 정적 분석만으로 정량 확정하지 않았다. 또한 현재 `walk-v2` 발바닥의 strong-alpha 경계와 그림자 분리 여부, RGB matte/halo는 원화 제작 단계에서 픽셀·확대 검수해야 한다. 실제 브라우저의 새 리그/애니메이션은 아직 존재하지 않으므로 시각 검증 항목은 모두 후속 프로토타입 단계다.

## 분석 근거 파일

- `frontend/src/components/SecretLandPhaserScene.tsx`: 기본 월드/route/speed/anchor/Scale.RESIZE/render loop.
- `frontend/src/components/secretLandFullWorldPrototype.ts`: 13,000px 개발 전용 후보.
- `frontend/src/components/LxpSecretLandDashboard.tsx`: 일반 대시보드 9,000×900 route, 대시보드 이동/프레임 anchor.
- `frontend/src/assets/characters/piki/adventure/README.txt`, `walk-v3-review/README_KO.txt`, `walk-v3-review/manifest.json`: 준비/검수 상태.
- `frontend/src/assets/characters/piki/adventure/walk-v2/`, `adventure/rig/`, `references/`, `adventure/piki-explorer-original-user-reference.png`: 원화와 실제 PNG 측정.

**이번 단계에서 변경하지 않은 것:** Phaser/React 코드, 경로, 걷기 이미지, 패키지, DB, 해금, 보물상자 어트랙션.
