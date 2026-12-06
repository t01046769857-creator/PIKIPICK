import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImaginationExpressionPlay } from './ImaginationExpressionPlay';

describe('상상 표현 놀이', () => {
  it('shows six creative activities and identifies the number-paint activity', () => {
    const html = renderToStaticMarkup(<ImaginationExpressionPlay onBack={() => undefined} />);
    expect(html).toContain('알록달록 숫자 그림');
    expect(html).toContain('모양으로 상상하기');
    expect(html).toContain('거울 속 마법 그림');
    expect(html).toContain('반짝반짝 패턴 공방');
    expect(html).toContain('나만의 마법 정원');
    expect(html).toContain('똑딱똑딱 블록 공방');
    expect(html.match(/class="creative-activity-card is-ready"/g)).toHaveLength(6);
    expect(html).toContain('data-activity="number-paint"');
    expect(html).toContain('data-activity="shape-invention"');
    expect(html).toContain('data-activity="mirror-drawing"');
    expect(html).toContain('data-activity="pattern-workshop"');
    expect(html).toContain('data-activity="magic-garden"');
    expect(html).toContain('data-activity="block-workshop"');
    expect(html).toContain('01-number-coloring.png');
    expect(html).toContain('02-shape-imagination.png');
    expect(html).toContain('03-mirror-drawing.png');
    expect(html).toContain('04-pattern-workshop.png');
    expect(html).toContain('05-magic-garden.png');
    expect(html).toContain('06-block-workshop.png');
    expect(html).not.toContain('creative-activity-card__icon');
    expect(html).not.toContain('<strong>알록달록 숫자 그림</strong>');
    expect(html).toContain('내 작품 보기');
    expect(html).not.toContain('class="text-action">돌아가기</button>');
  });
});
