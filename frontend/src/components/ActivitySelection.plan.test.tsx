import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ActivitySelection } from './ActivitySelection';

describe('daily plan activity handoff', () => {
  it('shows only the activity at the current plan position', () => {
    const html = renderToStaticMarkup(
      <ActivitySelection allowedActivitySlug="rock-paper-scissors" onSelect={() => undefined} />,
    );

    expect(html).toContain('data-activity-id="RPS"');
    expect(html).not.toContain('data-activity-id="FINGER_COUNT"');
  });
});
