import Ajv2020 from 'ajv/dist/2020'
import addFormats from 'ajv-formats'
import openApi from './dailyOpenApi.json'
import type { components } from './dailyOpenApi.generated'

export type DailyPlan = components['schemas']['PlanView']
export type DailyRound = components['schemas']['RoundView']
export type DailyGuidance = components['schemas']['GuidanceView']
export type DailyReadiness = components['schemas']['PlanReadiness']
export type InstitutionHandoffResponse = components['schemas']['InstitutionPlayHandoffResponse']
export type SupportInteractionRequest = components['schemas']['SupportInteractionRequest']
export type SupportInteractionReceipt = components['schemas']['SupportInteractionReceipt']
export type DailyApiError = components['schemas']['ErrorView'] | components['schemas']['HTTPValidationError']
type ApiItem = components['schemas']['ItemView']
export type DailyItem = { [State in ApiItem['status']]: Omit<ApiItem, 'status'> & { status: State } }[ApiItem['status']]

// Both generated types and runtime validation come from FastAPI OpenAPI.
const schemaId = 'https://pikipick.invalid/contracts/daily-v1'
const ajv = new Ajv2020({ strict: false, allErrors: false })
addFormats(ajv)
ajv.addSchema(openApi, schemaId)
const plan = ajv.compile<DailyPlan>({ $ref: `${schemaId}#/components/schemas/PlanView` })
const round = ajv.compile<DailyRound>({ $ref: `${schemaId}#/components/schemas/RoundView` })
const guidance = ajv.compile<DailyGuidance>({ $ref: `${schemaId}#/components/schemas/GuidanceView` })
const readiness = ajv.compile<DailyReadiness>({ $ref: `${schemaId}#/components/schemas/PlanReadiness` })
const handoff = ajv.compile<InstitutionHandoffResponse>({ $ref: `${schemaId}#/components/schemas/InstitutionPlayHandoffResponse` })
const supportRequest = ajv.compile<SupportInteractionRequest>({ $ref: `${schemaId}#/components/schemas/SupportInteractionRequest` })
const supportReceipt = ajv.compile<SupportInteractionReceipt>({ $ref: `${schemaId}#/components/schemas/SupportInteractionReceipt` })
const error = ajv.compile<components['schemas']['ErrorView']>({ $ref: `${schemaId}#/components/schemas/ErrorView` })
const validationError = ajv.compile<components['schemas']['HTTPValidationError']>({ $ref: `${schemaId}#/components/schemas/HTTPValidationError` })

export function parseDailyPlan(value: unknown): DailyPlan {
  if (!plan(value)) throw new Error('Invalid daily plan response')
  return value
}

export function parseDailyRound(value: unknown): DailyRound {
  if (!round(value)) throw new Error('Invalid daily round response')
  return value
}

export function parseDailyGuidance(value: unknown): DailyGuidance {
  if (!guidance(value)) throw new Error('Invalid daily guidance response')
  return value
}

export function parseDailyReadiness(value: unknown): DailyReadiness {
  if (!readiness(value)) throw new Error('Invalid daily-plan readiness response')
  return value
}

export function parseInstitutionHandoffResponse(value: unknown): InstitutionHandoffResponse {
  if (!handoff(value)) throw new Error('Invalid institution handoff response')
  return value
}

export function parseSupportInteractionRequest(value: unknown): SupportInteractionRequest {
  if (!supportRequest(value)) throw new Error('Invalid support interaction request')
  return value
}

export function parseSupportInteractionReceipt(value: unknown): SupportInteractionReceipt {
  if (!supportReceipt(value)) throw new Error('Invalid support interaction receipt')
  return value
}

export function parseDailyError(value: unknown): DailyApiError {
  if (value === null || typeof value !== 'object' || !('detail' in value)) throw new Error('Invalid daily error response')
  if (!error(value) && !validationError(value)) throw new Error('Invalid daily error response')
  return value
}
