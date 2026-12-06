export interface CreativeHistory<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createCreativeHistory<T>(document: T): CreativeHistory<T> {
  return { past: [], present: document, future: [] };
}

export function commitCreativeHistory<T>(history: CreativeHistory<T>, next: T): CreativeHistory<T> {
  if (Object.is(history.present, next)) return history;
  return { past: [...history.past, history.present].slice(-80), present: next, future: [] };
}

/** Adds one undo checkpoint for a whole pointer gesture, regardless of move count. */
export function commitCreativeGesture<T>(history: CreativeHistory<T>, before: T): CreativeHistory<T> {
  if (Object.is(before, history.present)) return history;
  return { past: [...history.past, before].slice(-80), present: history.present, future: [] };
}

export function undoCreativeHistory<T>(history: CreativeHistory<T>): CreativeHistory<T> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future].slice(0, 80),
  };
}

export function redoCreativeHistory<T>(history: CreativeHistory<T>): CreativeHistory<T> {
  const next = history.future.at(0);
  if (next === undefined) return history;
  return { past: [...history.past, history.present].slice(-80), present: next, future: history.future.slice(1) };
}
