import { describe, expect, it } from 'vitest'
import { parseDailyError, parseDailyGuidance, parseDailyPlan, parseDailyReadiness, parseDailyRound } from './dailyApiContract'

describe('daily API OpenAPI contract', () => {
  it('accepts a server plan and rejects invalid states', () => {
    const payload = {
      id: '11111111-1111-4111-8111-111111111111',
      player_id: '22222222-2222-4222-8222-222222222222',
      institution_id: '33333333-3333-4333-8333-333333333333',
      local_date: '2026-12-14', version: 1, data_origin: 'synthetic', max_child_added: 1,
      allowed_activity_version_ids: [],
      items: [{ id: '44444444-4444-4444-8444-444444444444',
        activity_version_id: '55555555-5555-4555-8555-555555555555',
        configuration: { round_limit: 1 }, position: 0, origin: 'teacher_planned', status: 'pending', revision: 1 }],
    }
    expect(parseDailyPlan(payload).items[0].status).toBe('pending')
    expect(() => parseDailyPlan({ ...payload, items: [{ ...payload.items[0], status: 'unknown' }] })).toThrow()
    expect(() => parseDailyPlan({ ...payload, institution_id: 'bad-id' })).toThrow()
  })

  it('validates result, guidance and error shapes', () => {
    const id = '11111111-1111-4111-8111-111111111111'
    expect(parseDailyRound({ round_id: id, attempt_count: 2, first_result: false, last_result: true, state: 'completed' }).attempt_count).toBe(2)
    expect(() => parseDailyRound({ round_id: id, attempt_count: '2', state: 'open' })).toThrow()
    expect(parseDailyGuidance({ player_id: id, feature: 'rps', version: '1', participation_days: 7,
      tutorial_completed: true, guidance_level: 'on_demand', timezone: 'Asia/Seoul' }).guidance_level).toBe('on_demand')
    expect(parseDailyError({ detail: 'Not found' }).detail).toBe('Not found')
    expect(() => parseDailyError({ detail: 123 })).toThrow()
    expect(() => parseDailyError({})).toThrow()
  })

  it('validates the authenticated schema readiness response', () => {
    expect(parseDailyReadiness({ ready: false, missing_tables: ['phase01_plans'], migration_recorded: false }).ready).toBe(false)
    expect(() => parseDailyReadiness({ ready: 'true', missing_tables: [], migration_recorded: true })).toThrow()
  })
})
