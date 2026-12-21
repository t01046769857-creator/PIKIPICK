import { useEffect, useRef } from 'react';
import type { GameState } from './reducer';
import { GameApiRecorder } from './apiRecorder';
import { readInstitutionPlay } from './institutionPlay';

export function useGameRecording(state: GameState, onPlannedActivityHandoff?: () => void,
                                 onHandoffPendingChange?: (pending: boolean) => void) {
  const recorder = useRef<GameApiRecorder | null>(null);
  const disabled = useRef(false);
  const lastHandoffAttempt = useRef(0);
  const lastPendingRequestId = useRef('');
  const onHandoffRef = useRef(onPlannedActivityHandoff);
  const onPendingRef = useRef(onHandoffPendingChange);
  onHandoffRef.current = onPlannedActivityHandoff;
  onPendingRef.current = onHandoffPendingChange;
  useEffect(() => {
    // 초기화는 effect 안에서 수행해 렌더링 중에 저장소·네트워크 쓰기가 일어나지 않게 한다.
    if (disabled.current) return;
    try {
      recorder.current ??= new GameApiRecorder();
      recorder.current.observe(state);
      const institutionPlay = readInstitutionPlay();
      const successfulRpsResult = state.phase === 'RESULT' && state.result?.success
        && institutionPlay?.activitySlug === 'rock-paper-scissors'
        && state.inputSequence > lastHandoffAttempt.current;
      const pendingRetry = !!institutionPlay?.pendingHandoff
        && lastPendingRequestId.current !== institutionPlay.pendingHandoff.requestId;
      if (successfulRpsResult || pendingRetry) {
        if (successfulRpsResult) lastHandoffAttempt.current = state.inputSequence;
        if (pendingRetry && institutionPlay?.pendingHandoff) lastPendingRequestId.current = institutionPlay.pendingHandoff.requestId;
        onPendingRef.current?.(true);
        void recorder.current.handoffCompletedPlanIfReady().then(result => {
          if (result) onHandoffRef.current?.();
        }).catch(() => { /* A failed plan lookup must not change the recording or local reward state. */ })
          .finally(() => {
            if (!readInstitutionPlay()?.pendingHandoff) onPendingRef.current?.(false);
          });
      }
    } catch {
      disabled.current = true;
      recorder.current = null;
      console.warn('서버 기록을 시작할 수 없습니다. 게임과 로컬 기록은 계속 사용할 수 있습니다.');
    }
  }, [state]);
  useEffect(() => {
    const retry = () => { void recorder.current?.flush(true); };
    const onPageHide = (event: PageTransitionEvent) => {
      if (!event.persisted) recorder.current?.closeGuestOnPageHide();
    };
    const timer = window.setInterval(() => { void recorder.current?.flush(); }, 15000);
    window.addEventListener('online', retry);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', retry);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);
}
