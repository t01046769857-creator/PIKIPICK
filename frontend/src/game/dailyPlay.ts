/** Daily plan domain: no storage, network or changes to existing game rules. */
export type ActivityStatus = 'pending' | 'in_progress' | 'completed' | 'paused' | 'cancelled';
export type ActivityOrigin = 'teacher_planned' | 'child_added' | 'free_play';
export type PlayActivity = 'rock-paper-scissors' | 'finger-count';
export type CompletionPolicy = { kind: 'review_rounds'; rounds: number };
export type DailyPlayItem = {
  id: string;
  activity: PlayActivity;
  version: string;
  origin: ActivityOrigin;
  level: number;
  completion: CompletionPolicy;
  status: ActivityStatus;
  completedRounds: number;
  sessionId: string | null;
};
export type DailyPlayPlan = {
  id: string;
  childId: string;
  items: readonly DailyPlayItem[];
  allowedActivities: readonly PlayActivity[];
  maxChildAdded: number;
  appliedEvents: readonly string[];
};
export type PlanAction =
  | { type: 'add'; eventId: string; item: DailyPlayItem }
  | { type: 'remove'; eventId: string; itemId: string }
  | { type: 'start'; eventId: string; itemId: string; sessionId: string }
  | { type: 'round'; eventId: string; itemId: string; sessionId: string }
  | { type: 'pause'; eventId: string; itemId: string }
  | { type: 'cancel'; eventId: string; itemId: string };

function validItem(item: DailyPlayItem): boolean {
  return Boolean(item.id && item.version) && Number.isSafeInteger(item.level) && item.level > 0
    && Number.isSafeInteger(item.completion.rounds) && item.completion.rounds > 0
    && item.completion.kind === 'review_rounds' && item.status === 'pending'
    && item.completedRounds === 0 && item.sessionId === null;
}

/** Reject invalid transitions rather than infer completion or rewrite past events. */
export function applyPlanAction(plan: DailyPlayPlan, action: PlanAction): DailyPlayPlan {
  if (!action.eventId || plan.appliedEvents.includes(action.eventId)) return plan;
  let items: readonly DailyPlayItem[] = plan.items;
  if (action.type === 'add') {
    const count = items.filter(item => item.origin === 'child_added' && item.status !== 'cancelled').length;
    if (!validItem(action.item) || action.item.origin !== 'child_added' || !plan.allowedActivities.includes(action.item.activity)
      || items.some(item => item.id === action.item.id) || count >= plan.maxChildAdded) return plan;
    items = [...items, action.item];
  } else {
    const index = items.findIndex(item => item.id === action.itemId);
    if (index < 0) return plan;
    const item = items[index];
    if (!item) return plan;
    let updated: DailyPlayItem;
    switch (action.type) {
      case 'remove':
        if (item.origin !== 'child_added' || item.status !== 'pending') return plan;
        updated = { ...item, status: 'cancelled' }; break;
      case 'start': {
        if (!action.sessionId || !['pending', 'paused'].includes(item.status)
          || items.some(other => other.status === 'in_progress')) return plan;
        const first = items.find(other => other.status === 'pending' || other.status === 'paused');
        if (first?.id !== item.id) return plan;
        updated = { ...item, status: 'in_progress', sessionId: action.sessionId }; break;
      }
      case 'round': {
        if (item.status !== 'in_progress' || item.sessionId !== action.sessionId) return plan;
        const completedRounds = item.completedRounds + 1;
        updated = { ...item, completedRounds, status: completedRounds >= item.completion.rounds ? 'completed' : 'in_progress' }; break;
      }
      case 'pause':
        if (item.status !== 'in_progress') return plan;
        updated = { ...item, status: 'paused', sessionId: null }; break;
      case 'cancel':
        if (item.status === 'completed' || item.status === 'cancelled') return plan;
        updated = { ...item, status: 'cancelled', sessionId: null }; break;
      default: { const exhaustive: never = action; return exhaustive; }
    }
    items = items.map((value, position) => position === index ? updated : value);
  }
  return { ...plan, items, appliedEvents: [...plan.appliedEvents, action.eventId] };
}
