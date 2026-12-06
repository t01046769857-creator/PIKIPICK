import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { badgeAssetByConceptId, badgeAssetById, badgeConceptAssets } from '../assets/badges/badgeAssets';
import { LxpBadgeCollection, LxpSecretLandDashboard } from './LxpSecretLandDashboard';

describe('LxpBadgeCollection', () => {
  it('배지 도감을 6개 단위 페이지와 이전·다음 버튼으로 표시한다', () => {
    const html = renderToStaticMarkup(<LxpBadgeCollection successCount={5} onSelect={() => undefined} onPlay={() => undefined} />);
    expect(html).toContain('배지 도감 페이지 이동');
    expect(html).toContain('〈 이전');
    expect(html).toContain('다음 〉');
    expect(html).toContain('수정 궁전');
    expect(html).toContain('piki-character--curious');
    expect(html).toContain('lxp-secret__collection--badge-page');
    expect(html).toContain('lxp-secret__collection-header');
    expect(html).not.toContain('새 놀이 만나기');
    expect(html).toContain('공식 70개 배지 도감');
    expect(html).toContain('1 / 12');
    expect(html).toContain('collection/badge-01.png');
  });
});

describe('LxpSecretLandDashboard world layers', () => {
  it('keeps reward and story UI while reserving the map for the embedded Phaser world', () => {
    const html = renderToStaticMarkup(<LxpSecretLandDashboard successCount={5} partyCount={1} roundCount={5} onBack={() => undefined} onBadges={() => undefined} onPlay={() => undefined} />);

    expect(html).toContain('lxp-secret--phaser-world');
    expect(html).not.toContain('lxp-secret__adventure-header');
    expect(html).not.toContain('aria-label="이전 화면"');
    expect(html).toContain('<section class="lxp-secret__treasure-display" aria-label="내 보물">');
    expect(html).not.toContain('lxp-secret__treasure-display" onClick');
    expect(html).toContain('lxp-secret__badge-book');
    expect(html).not.toContain('lxp-secret__book-earned-badge');
    expect(html).toContain('class="treasure-attraction"');
    expect(html).toContain('chest-master-closed.png');
    expect(html).toContain('lxp-secret__map-loading');
    expect(html).toContain('오늘도 같이 놀았네!');
    expect(html).not.toContain('lxp-secret__path-shadow');
    expect(html).toContain('조금만 더 노력하면!');
    expect(html).toContain('해금 정보를 확인하고 있어요');
    expect(html).not.toContain('0 / 0개 모았어요');
  });

  it('exposes an accessible map region while the Phaser scene is loaded on the client', () => {
    const html = renderToStaticMarkup(<LxpSecretLandDashboard successCount={5} partyCount={1} roundCount={5} onBack={() => undefined} onBadges={() => undefined} onPlay={() => undefined} />);

    expect(html).toContain('aria-label="피키픽 비밀나라 탐험길"');
    expect(html).toContain('role="status"');
    expect(html).toContain('탐험길을 불러오고 있어요.');
  });
});

describe('badge concept assets', () => {
  it('exposes only the 70 official package PNGs through the asset registry', () => {
    expect(badgeConceptAssets).toHaveLength(70);
    expect(new Set(badgeConceptAssets).size).toBe(70);
    expect(Object.values(badgeAssetById)).toHaveLength(4);
    expect(Object.keys(badgeAssetByConceptId)).toHaveLength(4);
    expect(badgeAssetById.FIVE_SUCCESSES).toBeTruthy();
    expect(badgeAssetByConceptId['crystal-palace']).toContain('collection/badge-01');
    expect(badgeAssetByConceptId['dragon-egg']).toContain('collection/badge-02');
    expect(badgeAssetByConceptId['rainbow-butterfly']).toContain('collection/badge-03');
    expect(badgeAssetByConceptId['treasure-chest']).toContain('collection/badge-04');
    expect(badgeAssetByConceptId['future-10']).toBeUndefined();
    expect(badgeAssetByConceptId['starlight-key']).toBeUndefined();
    expect(badgeAssetById.NEW_ACTIVITY).toBeUndefined();
  });
});
