import { describe, expect, it } from 'vitest';
import { gridLine } from './pointer';

describe('gridLine', () => {
  it('fills cells crossed by a fast diagonal drag', () => {
    expect(gridLine({ column: 0, row: 0 }, { column: 3, row: 3 })).toEqual([
      { column: 0, row: 0 }, { column: 1, row: 1 }, { column: 2, row: 2 }, { column: 3, row: 3 },
    ]);
  });
});
