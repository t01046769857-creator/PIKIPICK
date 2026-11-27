import type { SecretBadge } from '../../components/SecretLandDashboard';
import { badgeArtworkCatalog } from '../../game/rewards/badgeImageCatalog';

/**
 * 공식 배지 패키지의 70개 PNG만 런타임 아트워크로 노출한다.
 * ruleSlug와 운영 DB UUID의 연결은 서버 카탈로그 검증 전까지 확정하지 않는다.
 */
export const badgeConceptAssets = badgeArtworkCatalog.map(artwork => artwork.imageUrl);

const assetAt = (number: number) => badgeArtworkCatalog[number - 1]?.imageUrl;

/**
 * 기존 화면의 개념 ID 호환용 별칭이다. 실제 이미지는 모두 공식 70개 카탈로그에서만 온다.
 * 배지 도감의 서버 해금 여부는 이 별칭이 아니라 RewardSnapshot으로 판정한다.
 */
export const badgeAssetByConceptId: Partial<Record<string, string>> = {
  'crystal-palace': assetAt(1),
  'dragon-egg': assetAt(2),
  'rainbow-butterfly': assetAt(3),
  'treasure-chest': assetAt(4),
};

/** 기존 SecretBadge ID를 사용하는 화면을 위한 공식 아트워크 별칭 */
export const badgeAssetById: Partial<Record<SecretBadge['id'], string>> = {
  FIVE_SUCCESSES: assetAt(1),
  FIRST_SUCCESS: assetAt(2),
  TRY_AGAIN: assetAt(3),
  BRAVE_SUCCESS: assetAt(4),
};
