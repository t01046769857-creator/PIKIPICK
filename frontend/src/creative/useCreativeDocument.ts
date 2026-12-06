import { useCallback, useRef, useState } from 'react';
import { commitCreativeGesture, commitCreativeHistory, createCreativeHistory, redoCreativeHistory, undoCreativeHistory } from './history';
import type { CreativeHistory } from './history';

export function useCreativeDocument<T>(initialDocument: T) {
  const [history, setHistory] = useState<CreativeHistory<T>>(() => createCreativeHistory(initialDocument));
  const gestureStart = useRef<T | null>(null);
  const presentRef = useRef(history.present);
  presentRef.current = history.present;

  const replace = useCallback((document: T) => { gestureStart.current = null; setHistory(createCreativeHistory(document)); }, []);
  const update = useCallback((recipe: (document: T) => T) => {
    setHistory(current => commitCreativeHistory(current, recipe(current.present)));
  }, []);
  const beginGesture = useCallback(() => { gestureStart.current ??= presentRef.current; }, []);
  const updateGesture = useCallback((recipe: (document: T) => T) => {
    beginGesture();
    setHistory(current => ({ ...current, present: recipe(current.present) }));
  }, [beginGesture]);
  const commitGesture = useCallback(() => {
    const before = gestureStart.current;
    gestureStart.current = null;
    if (before === null) return;
    setHistory(current => commitCreativeGesture(current, before));
  }, []);
  const cancelGesture = useCallback(() => {
    const before = gestureStart.current;
    gestureStart.current = null;
    if (before !== null) setHistory(current => ({ ...current, present: before }));
  }, []);
  const undo = useCallback(() => setHistory(undoCreativeHistory), []);
  const redo = useCallback(() => setHistory(redoCreativeHistory), []);

  return {
    document: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    update,
    beginGesture,
    updateGesture,
    commitGesture,
    cancelGesture,
    undo,
    redo,
    replace,
  };
}
