export type InstitutionPlayHandoff = {
  token: string; playerId: string; expiresAt: string;
  planId?: string; planItemId?: string; activitySlug?: string;
  pendingHandoff?: { requestId: string; leaseToken: string };
};
export type InstitutionPlanLink = { playerId: string; planId: string; itemId: string; token: string };
export type InstitutionHandoffResult = {
  nextItem: { id: string; activityVersionId: string; activitySlug: string; title: string } | null;
  recovered: boolean;
};

export function institutionPlanLink(value: InstitutionPlayHandoff | null): InstitutionPlanLink | undefined {
  if (!value?.planId || !value.planItemId) return undefined;
  return { playerId: value.playerId, planId: value.planId, itemId: value.planItemId, token: value.token };
}

const handoffKey = 'pikipick.institution-play.v1';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function saveInstitutionPlay(value: InstitutionPlayHandoff) {
  sessionStorage.setItem(handoffKey, JSON.stringify(value));
}

function createLeaseTokenCandidate(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function prepareInstitutionHandoff(value: InstitutionPlayHandoff): InstitutionPlayHandoff {
  if (value.pendingHandoff) return value;
  const next = { ...value, pendingHandoff: { requestId: crypto.randomUUID(), leaseToken: createLeaseTokenCandidate() } };
  saveInstitutionPlay(next);
  return next;
}

export function readInstitutionPlay(): InstitutionPlayHandoff | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(handoffKey) ?? 'null') as Partial<InstitutionPlayHandoff> | null;
    if (!value || !uuid.test(value.playerId ?? '') || typeof value.token !== 'string' || value.token.length < 32
      || !Number.isFinite(Date.parse(value.expiresAt ?? '')) || Date.parse(value.expiresAt ?? '') <= Date.now()) {
      sessionStorage.removeItem(handoffKey); return null;
    }
    if ((value.planId !== undefined && !uuid.test(value.planId))
      || (value.planItemId !== undefined && !uuid.test(value.planItemId))
      || ((value.planId === undefined) !== (value.planItemId === undefined))
      || (value.activitySlug !== undefined && typeof value.activitySlug !== 'string')) return null;
    if (value.pendingHandoff !== undefined && (!value.pendingHandoff || typeof value.pendingHandoff !== 'object'
      || !uuid.test(value.pendingHandoff.requestId ?? '')
      || typeof value.pendingHandoff.leaseToken !== 'string'
      || !/^[A-Za-z0-9_-]{43,128}$/.test(value.pendingHandoff.leaseToken))) return null;
    return value as InstitutionPlayHandoff;
  } catch { return null; }
}

export function clearInstitutionPlay() { sessionStorage.removeItem(handoffKey); }
