import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PikiIntroScene } from './PikiIntroScene';

describe('public intro access', () => {
  it('keeps the intro interaction and exposes the teacher demo without a direct URL step', () => {
    const html = renderToStaticMarkup(
      <PikiIntroScene soundEnabled={false} navigation={<nav aria-label="놀이 메뉴" />} onBegin={() => undefined} />,
    );

    expect(html).toContain('play-start-hand');
    expect(html).toContain('교사 화면 체험');
    expect(html).toContain('href="/teacher/demo/child"');
  });
});
