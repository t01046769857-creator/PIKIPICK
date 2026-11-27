/** Generated from validated 70 PNG bundle and the draft mapping CSV.
 * The mapping to rules is PROVISIONAL: NOT a claim that artwork meaning matches rules.
 * Database UUIDs must be joined by ruleSlug only after DB catalogue validation.
 */
const imageUrls = import.meta.glob('../../assets/badges/collection/badge-*.png', {
  eager: true,
  import: 'default',
  query: '?url',
}) as Record<string, string>;

export interface BadgeArtwork {
  number: number;
  name: string;
  ruleSlug: string;
  activeCandidate: boolean;
  imageUrl: string;
}

const source: ReadonlyArray<{ number: number; name: string; ruleSlug: string; activeCandidate: boolean }> =
[
  {
    "number": 1,
    "name": "구름 위 수정 궁전",
    "ruleSlug": "draft-v1:RPS:experience",
    "activeCandidate": true
  },
  {
    "number": 2,
    "name": "황금 드래곤 알",
    "ruleSlug": "draft-v1:muk-jji-ppa:experience",
    "activeCandidate": true
  },
  {
    "number": 3,
    "name": "무지개 날개 나비",
    "ruleSlug": "draft-v1:finger-count:experience",
    "activeCandidate": true
  },
  {
    "number": 4,
    "name": "반짝 보물상자",
    "ruleSlug": "draft-v1:number-play:experience",
    "activeCandidate": true
  },
  {
    "number": 5,
    "name": "초승달 별빛",
    "ruleSlug": "draft-v1:pattern-order:experience",
    "activeCandidate": true
  },
  {
    "number": 6,
    "name": "하트 마법 열쇠",
    "ruleSlug": "draft-v1:muk-jji-ppa:level-1",
    "activeCandidate": true
  },
  {
    "number": 7,
    "name": "빛나는 보랏빛 별",
    "ruleSlug": "draft-v1:muk-jji-ppa:level-2",
    "activeCandidate": true
  },
  {
    "number": 8,
    "name": "별빛 무지개",
    "ruleSlug": "draft-v1:muk-jji-ppa:level-3",
    "activeCandidate": true
  },
  {
    "number": 9,
    "name": "리본 선물상자",
    "ruleSlug": "draft-v1:muk-jji-ppa:level-4",
    "activeCandidate": true
  },
  {
    "number": 10,
    "name": "반딧불 등불",
    "ruleSlug": "draft-v1:finger-count:level-1",
    "activeCandidate": true
  },
  {
    "number": 11,
    "name": "마법 새싹",
    "ruleSlug": "draft-v1:finger-count:level-2",
    "activeCandidate": true
  },
  {
    "number": 12,
    "name": "행운의 네잎클로버",
    "ruleSlug": "draft-v1:finger-count:level-3",
    "activeCandidate": true
  },
  {
    "number": 13,
    "name": "분홍 벚꽃",
    "ruleSlug": "draft-v1:finger-count:level-4",
    "activeCandidate": true
  },
  {
    "number": 14,
    "name": "햇살 해바라기",
    "ruleSlug": "draft-v1:number-play:level-1",
    "activeCandidate": true
  },
  {
    "number": 15,
    "name": "반짝 눈꽃",
    "ruleSlug": "draft-v1:number-play:level-2",
    "activeCandidate": true
  },
  {
    "number": 16,
    "name": "황금 단풍잎",
    "ruleSlug": "draft-v1:number-play:level-3",
    "activeCandidate": true
  },
  {
    "number": 17,
    "name": "무지개 구름다리",
    "ruleSlug": "draft-v1:number-play:level-4",
    "activeCandidate": true
  },
  {
    "number": 18,
    "name": "푸른 바다 물결",
    "ruleSlug": "draft-v1:number-play:level-5",
    "activeCandidate": true
  },
  {
    "number": 19,
    "name": "모래성 모험",
    "ruleSlug": "draft-v1:pattern-order:level-1",
    "activeCandidate": true
  },
  {
    "number": 20,
    "name": "눈 덮인 산봉우리",
    "ruleSlug": "draft-v1:pattern-order:level-2",
    "activeCandidate": true
  },
  {
    "number": 21,
    "name": "초록 숲 나무",
    "ruleSlug": "draft-v1:pattern-order:level-3",
    "activeCandidate": true
  },
  {
    "number": 22,
    "name": "불꽃 화산",
    "ruleSlug": "draft-v1:pattern-order:level-4",
    "activeCandidate": true
  },
  {
    "number": 23,
    "name": "수정 비밀 동굴",
    "ruleSlug": "draft-v1:pattern-order:level-5",
    "activeCandidate": true
  },
  {
    "number": 24,
    "name": "숲속 푸른 폭포",
    "ruleSlug": "draft-v2:muk-jji-ppa:independent-level-1",
    "activeCandidate": true
  },
  {
    "number": 25,
    "name": "음악의 리본",
    "ruleSlug": "draft-v2:muk-jji-ppa:independent-level-2",
    "activeCandidate": true
  },
  {
    "number": 26,
    "name": "무지개 물감",
    "ruleSlug": "draft-v2:muk-jji-ppa:independent-level-3",
    "activeCandidate": true
  },
  {
    "number": 27,
    "name": "지혜의 마법책",
    "ruleSlug": "draft-v2:muk-jji-ppa:independent-level-4",
    "activeCandidate": true
  },
  {
    "number": 28,
    "name": "색색의 블록",
    "ruleSlug": "draft-v2:finger-count:independent-level-1",
    "activeCandidate": true
  },
  {
    "number": 29,
    "name": "퍼즐 조각",
    "ruleSlug": "draft-v2:finger-count:independent-level-2",
    "activeCandidate": true
  },
  {
    "number": 30,
    "name": "알록달록 주판",
    "ruleSlug": "draft-v2:finger-count:independent-level-3",
    "activeCandidate": true
  },
  {
    "number": 31,
    "name": "탐험 돋보기",
    "ruleSlug": "draft-v2:finger-count:independent-level-4",
    "activeCandidate": true
  },
  {
    "number": 32,
    "name": "모험 수리 도구",
    "ruleSlug": "draft-v2:number-play:independent-level-1",
    "activeCandidate": true
  },
  {
    "number": 33,
    "name": "우정의 악수",
    "ruleSlug": "draft-v2:number-play:independent-level-2",
    "activeCandidate": true
  },
  {
    "number": 34,
    "name": "친구들의 약속",
    "ruleSlug": "draft-v2:number-play:independent-level-3",
    "activeCandidate": true
  },
  {
    "number": 35,
    "name": "사랑의 보석 하트",
    "ruleSlug": "draft-v2:number-play:independent-level-4",
    "activeCandidate": true
  },
  {
    "number": 36,
    "name": "황금 우승컵",
    "ruleSlug": "draft-v2:number-play:independent-level-5",
    "activeCandidate": true
  },
  {
    "number": 37,
    "name": "반짝 왕관",
    "ruleSlug": "draft-v2:pattern-order:independent-level-1",
    "activeCandidate": true
  },
  {
    "number": 38,
    "name": "모험 나침반",
    "ruleSlug": "draft-v2:pattern-order:independent-level-2",
    "activeCandidate": true
  },
  {
    "number": 39,
    "name": "보물 지도",
    "ruleSlug": "draft-v2:pattern-order:independent-level-3",
    "activeCandidate": true
  },
  {
    "number": 40,
    "name": "비밀 편지 두루마리",
    "ruleSlug": "draft-v2:pattern-order:independent-level-4",
    "activeCandidate": true
  },
  {
    "number": 41,
    "name": "달빛 구름 궁전",
    "ruleSlug": "draft-v2:pattern-order:independent-level-5",
    "activeCandidate": true
  },
  {
    "number": 42,
    "name": "숲속 황금 알",
    "ruleSlug": "draft-v2:rock-paper-scissors:growth",
    "activeCandidate": true
  },
  {
    "number": 43,
    "name": "꿈꾸는 나비",
    "ruleSlug": "draft-v2:muk-jji-ppa:growth",
    "activeCandidate": true
  },
  {
    "number": 44,
    "name": "분홍빛 보물함",
    "ruleSlug": "draft-v2:finger-count:growth",
    "activeCandidate": true
  },
  {
    "number": 45,
    "name": "달의 소원",
    "ruleSlug": "draft-v2:number-play:growth",
    "activeCandidate": true
  },
  {
    "number": 46,
    "name": "마법 별 훈장",
    "ruleSlug": "draft-v2:pattern-order:growth",
    "activeCandidate": true
  },
  {
    "number": 47,
    "name": "비밀 이야기책",
    "ruleSlug": "draft-v2:rock-paper-scissors:variety",
    "activeCandidate": true
  },
  {
    "number": 48,
    "name": "요정 그림 붓",
    "ruleSlug": "draft-v2:muk-jji-ppa:variety",
    "activeCandidate": true
  },
  {
    "number": 49,
    "name": "행복의 멜로디",
    "ruleSlug": "draft-v2:finger-count:variety",
    "activeCandidate": true
  },
  {
    "number": 50,
    "name": "행운의 잎사귀",
    "ruleSlug": "draft-v2:number-play:variety",
    "activeCandidate": true
  },
  {
    "number": 51,
    "name": "보랏빛 수정",
    "ruleSlug": "draft-v2:pattern-order:variety",
    "activeCandidate": true
  },
  {
    "number": 52,
    "name": "잠든 아기 여우",
    "ruleSlug": "draft-v2:rock-paper-scissors:retry-recovery",
    "activeCandidate": true
  },
  {
    "number": 53,
    "name": "꽃밭 흰 토끼",
    "ruleSlug": "draft-v2:muk-jji-ppa:retry-recovery",
    "activeCandidate": true
  },
  {
    "number": 54,
    "name": "숲속 아기 사슴",
    "ruleSlug": "draft-v2:finger-count:retry-recovery",
    "activeCandidate": true
  },
  {
    "number": 55,
    "name": "지혜로운 부엉이",
    "ruleSlug": "draft-v2:number-play:retry-recovery",
    "activeCandidate": true
  },
  {
    "number": 56,
    "name": "꿈꾸는 고래",
    "ruleSlug": "draft-v2:pattern-order:retry-recovery",
    "activeCandidate": true
  },
  {
    "number": 57,
    "name": "진주 조개",
    "ruleSlug": "draft-v2:rock-paper-scissors:return-3",
    "activeCandidate": true
  },
  {
    "number": 58,
    "name": "바닷가 등대",
    "ruleSlug": "draft-v2:muk-jji-ppa:return-3",
    "activeCandidate": true
  },
  {
    "number": 59,
    "name": "파도 위 돛단배",
    "ruleSlug": "draft-v2:finger-count:return-3",
    "activeCandidate": true
  },
  {
    "number": 60,
    "name": "모험의 조타륜",
    "ruleSlug": "draft-v2:number-play:return-3",
    "activeCandidate": true
  },
  {
    "number": 61,
    "name": "미소 짓는 구름",
    "ruleSlug": "draft-v2:pattern-order:return-3",
    "activeCandidate": true
  },
  {
    "number": 62,
    "name": "꿈의 열기구",
    "ruleSlug": "draft-v1:RPS:WIN",
    "activeCandidate": true
  },
  {
    "number": 63,
    "name": "희망의 무지개",
    "ruleSlug": "draft-v1:RPS:LOSE",
    "activeCandidate": true
  },
  {
    "number": 64,
    "name": "미소 햇님",
    "ruleSlug": "draft-v1:RPS:DRAW",
    "activeCandidate": true
  },
  {
    "number": 65,
    "name": "겨울의 눈송이",
    "ruleSlug": "draft-v2:RPS:gesture-variety",
    "activeCandidate": true
  },
  {
    "number": 66,
    "name": "튤립 꽃다발",
    "ruleSlug": "draft-v2:RPS:balanced-choices",
    "activeCandidate": true
  },
  {
    "number": 67,
    "name": "봄날의 꽃잎",
    "ruleSlug": "draft-v2:RPS:mode-variety",
    "activeCandidate": true
  },
  {
    "number": 68,
    "name": "노란 꽃송이",
    "ruleSlug": "draft-v1:EXPRESSION:experience",
    "activeCandidate": false
  },
  {
    "number": 69,
    "name": "빨간 사과",
    "ruleSlug": "draft-v1:EXPRESSION:ROCK",
    "activeCandidate": false
  },
  {
    "number": 70,
    "name": "참나무 도토리",
    "ruleSlug": "draft-v1:EXPRESSION:SCISSORS",
    "activeCandidate": false
  }
] as const;

export const badgeArtworkCatalog: readonly BadgeArtwork[] = source.map((entry) => {
  const file = `../../assets/badges/collection/badge-${String(entry.number).padStart(2, '0')}.png`;
  const imageUrl = imageUrls[file];
  if (!imageUrl) throw new Error(`배지 이미지 누락: ${file}`);
  return { ...entry, imageUrl };
});

export const badgeArtworkByRuleSlug = new Map(badgeArtworkCatalog.map((item) => [item.ruleSlug, item]));

if (badgeArtworkByRuleSlug.size !== badgeArtworkCatalog.length) {
  throw new Error('중복 배지 규칙 slug: 매핑 파일 확인 필요');
}
if (new Set(badgeArtworkCatalog.map((item) => item.name)).size !== badgeArtworkCatalog.length) {
  throw new Error('중복 배지 이름: 매핑 파일 확인 필요');
}
