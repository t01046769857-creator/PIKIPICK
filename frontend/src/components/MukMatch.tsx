import { useEffect, useRef, useState } from 'react';
import { audioManager } from '../game/audioManager';
import { CharacterVoice } from '../game/characterVoice';
import { readSoundEnabled } from '../game/audioSettings';
import { learningRecordingService } from '../game/learning/learningApiRecorder';
import { gestureName, playMukTurn, type MukSide, type MukTurn } from '../game/learning/mukJjiPpa';
import type { Gesture } from '../game/types';
import { PikiHand } from './PikiHand';
import { PikiOpponent } from './PikiOpponent';

const hands: readonly Gesture[] = ['ROCK', 'SCISSORS', 'PAPER'];
const calls = { ROCK: '묵!', SCISSORS: '찌!', PAPER: '빠!' };
const practice: readonly [Gesture, Gesture, string][] = [
  ['SCISSORS', 'ROCK', '가위바위보! 가위를 내 봐요'],
  ['PAPER', 'ROCK', '보로 이겨서 공격을 가져와요'],
  ['SCISSORS', 'SCISSORS', '같은 손을 내면 내가 이겨요'],
];

type Props = { practice: true; onComplete: () => void; onExit: () => void; disabled: boolean }
  | { practice: false; onExit: () => void };

function sideLabel(side: MukSide) {
  return side === 'CHILD' ? '나' : '피키';
}

function turnMessage(turn: MukTurn) {
  if (turn.winner) return turn.winner === 'CHILD' ? '내가 이겼어요!' : '피키가 이겼어요!';
  if (!turn.next_attacker) return '비겼어요! 가위바위보 한 번 더';
  const who = turn.next_attacker === 'CHILD' ? '내가' : '피키가';
  return who + (turn.attacker === null ? ' 먼저 공격해요!' : turn.attacker === turn.next_attacker ? ' 계속 공격해요!' : ' 공격을 가져왔어요!');
}

export function MukMatch(props: Props) {
  const [sequence, setSequence] = useState(1);
  const [attacker, setAttacker] = useState<MukSide | null>(null);
  const [turn, setTurn] = useState<MukTurn | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [save, setSave] = useState<'idle' | 'pending' | 'saved' | 'failed'>('idle');
  const [hint, setHint] = useState(false);
  const [usedHint, setUsedHint] = useState(false);
  const [tryAgain, setTryAgain] = useState(false);
  const locked = useRef(false);
  const queued = useRef(false);
  const guide = props.practice ? practice[sequence - 1] : undefined;
  const complete = revealed && turn?.winner && save === 'saved';
  const disabled = props.practice && props.disabled;
  const shout = turn && turn.attacker ? calls[turn.attacker === 'CHILD' ? turn.player : turn.opponent] : '가위바위보!';
  const cue = turn ? revealed ? turnMessage(turn) : shout : guide?.[2] ?? (attacker ? '묵, 찌, 빠!' : '가위바위보!');
  useEffect(() => {
    if (!readSoundEnabled()) return;
    const voice = new CharacterVoice(() => {});
    voice.play({ text: cue });
    return () => voice.stop(false);
  }, [cue]);

  async function persist(result: MukTurn) {
    if (props.practice) { setSave('saved'); return; }
    setSave('pending');
    try {
      const ok = queued.current
        ? await learningRecordingService.confirmMukTurn()
        : await learningRecordingService.recordMukTurn(result, sequence);
      queued.current = true;
      setSave(ok ? 'saved' : 'failed');
    } catch { setSave('failed'); }
  }

  function choose(player: Gesture) {
    if (locked.current || disabled) return;
    if (guide && player !== guide[0]) {
      setTryAgain(true);
      void audioManager.play('retryGentle');
      return;
    }
    locked.current = true;
    const opponent = guide?.[1] ?? hands[Math.floor(Math.random() * hands.length)];
    const result = playMukTurn(attacker, player, opponent, usedHint);
    setTurn(result);
    void persist(result);
  }

  function advance() {
    if (!turn || !revealed || save !== 'saved' || !locked.current) return;
    setSequence(turn.winner ? 1 : sequence + 1);
    setAttacker(turn.next_attacker);
    setTurn(null);
    setRevealed(false);
    setSave('idle');
    setHint(false);
    setUsedHint(false);
    setTryAgain(false);
    queued.current = false;
    locked.current = false;
  }

  return <div className="learning-question learning-question--muk muk-match" data-turn={sequence}>
    <h2>{props.practice ? '묵찌빠 해보기' : '묵찌빠 대결'}</h2>
    <div className="muk-match__roles">
      {(['CHILD', 'PIKI'] as const).map(side =>
        <strong key={side} className={attacker === side ? 'is-attacking' : ''}>
          {sideLabel(side)} {attacker ? attacker === side ? '⚡ 공격' : '🛡 방어' : ''}
        </strong>)}
    </div>
    <div className="learning-character-row">
      <PikiOpponent gesture={turn?.opponent ?? null} roundKey={sequence} celebrating={false}
        onReveal={() => {
          setRevealed(true);
          if (turn?.winner) void audioManager.play(turn.winner === 'CHILD' ? 'success' : 'retryGentle');
        }} />
      {turn && <PikiHand gesture={turn.player} label={'내가 낸 ' + gestureName(turn.player)} />}
    </div>
    <p className="learning-question__prompt" role="status">{cue}</p>
    {!turn && <>
      <div className="learning-choice-grid learning-choice-grid--gestures">
        {hands.map(hand => <button type="button" key={hand} disabled={disabled}
          className={'learning-choice learning-choice--gesture' + (guide?.[0] === hand ? ' is-guided' : '')}
          onClick={() => choose(hand)}>
          <PikiHand gesture={hand} decorative /><strong>{gestureName(hand)}</strong>
        </button>)}
      </div>
      {tryAgain && <p>빛나는 손을 다시 눌러 봐요</p>}
      {!props.practice && <button type="button" className="text-action" onClick={() => {
        setHint(!hint); setUsedHint(true);
      }}>{hint ? '힌트 닫기' : '도움 보기'}</button>}
      {hint && <p className="learning-hint">{!attacker ? '이긴 쪽이 먼저 공격해요' : '같으면 공격자가 이겨요. 다르면 이긴 쪽이 공격해요.'}</p>}
    </>}
    {turn && revealed && save === 'pending' && <p>기록하는 중…</p>}
    {turn && revealed && save === 'failed' && <button type="button" className="primary" onClick={() => void persist(turn)}>다시 저장</button>}
    {revealed && save === 'saved' && <button type="button" className="primary" disabled={disabled}
      onClick={props.practice && complete ? props.onComplete : advance}>
      {complete ? props.practice ? '놀이 시작' : '한 판 더' : '다음 손'}
    </button>}
    <div><button type="button" className="secondary-action" disabled={disabled || save === 'pending'} onClick={props.onExit}>
      {props.practice ? '나중에' : '규칙 연습으로'}
    </button></div>
  </div>;
}
