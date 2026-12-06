import { describe, expect, it } from 'vitest';
import { commitCreativeHistory, createCreativeHistory, redoCreativeHistory, undoCreativeHistory } from './history';

describe('creative history', () => {
  it('supports undo and redo without keeping a stale future branch', () => {
    const first = createCreativeHistory(1);
    const second = commitCreativeHistory(first, 2);
    const undone = undoCreativeHistory(second);
    expect(undone.present).toBe(1);
    expect(redoCreativeHistory(undone).present).toBe(2);
    expect(commitCreativeHistory(undone, 3).future).toEqual([]);
  });
});
