import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { activities, ActivitySelection } from './ActivitySelection';

describe('전체 놀이 선택', () => {
  it('서버 카탈로그를 받기 전에는 확인된 놀이 외 카드를 준비 중으로 표시한다', () => {
    expect(activities).toHaveLength(7);
    expect(new Set(activities.map(activity => activity.id)).size).toBe(7);
    expect(activities.filter(activity => activity.status === 'READY').map(activity => activity.id)).toEqual(['RPS']);
    expect(activities.filter(activity => activity.status === 'COMING_SOON').map(activity => activity.id)).toEqual(['MUK_JJI_PPA', 'FINGER_COUNT', 'NUMBER', 'PATTERN', 'PICTURE_BOOK', 'IMAGINATION']);
  });

  it('카드마다 키보드로 선택할 수 있는 버튼 이름을 렌더링한다', () => {
    const html = renderToStaticMarkup(<ActivitySelection onSelect={() => undefined} />);
    expect(html).toContain('가위바위보');
    expect(html).toContain('독서');
    expect(html).toContain('준비 중 안내 보기');
    expect(html).toContain('game-rps.png');
    expect(html).toContain('game-mukjjippa.png');
    expect(html).toContain('game-finger-count.png');
    expect(html).toContain('game-number-play.png');
    expect(html).toContain('game-pattern-sequence.png');
    expect(html).toContain('game-reading.png');
    expect(html).toContain('수 세기 놀이');
    expect(html).not.toContain('상상 표현 놀이');
    expect((html.match(/role="listitem"/g) ?? [])).toHaveLength(6);
  });
});
