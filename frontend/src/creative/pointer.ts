export interface GridPoint {
  column: number;
  row: number;
}

export function gridPointFromClientPosition(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  columns: number,
  rows: number,
): GridPoint | null {
  if (clientX < rect.left || clientY < rect.top || clientX > rect.right || clientY > rect.bottom) return null;
  const column = Math.min(columns - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * columns)));
  const row = Math.min(rows - 1, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * rows)));
  return { column, row };
}

/** Returns every grid cell crossed by a drag so fast touches do not leave gaps. */
export function gridLine(from: GridPoint, to: GridPoint): GridPoint[] {
  const points: GridPoint[] = [];
  let column = from.column;
  let row = from.row;
  const columnDelta = Math.abs(to.column - from.column);
  const rowDelta = Math.abs(to.row - from.row);
  const stepColumn = from.column < to.column ? 1 : -1;
  const stepRow = from.row < to.row ? 1 : -1;
  let error = columnDelta - rowDelta;

  while (true) {
    points.push({ column, row });
    if (column === to.column && row === to.row) break;
    const twiceError = error * 2;
    if (twiceError > -rowDelta) {
      error -= rowDelta;
      column += stepColumn;
    }
    if (twiceError < columnDelta) {
      error += columnDelta;
      row += stepRow;
    }
  }
  return points;
}
