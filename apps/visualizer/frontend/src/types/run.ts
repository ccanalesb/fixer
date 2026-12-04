import type { components } from './api.gen'

/** Generated from backend OpenAPI — see ADR-0013. */
export type Run = components['schemas']['Run']
export type RunStatus = components['schemas']['RunStatus']
export type RunSummary = components['schemas']['RunSummary']
export type RunsListResponse = components['schemas']['RunsListResponse']
/** One number of a run's summary, as a filter on its photos. */
export type RunDecision = 'kept' | 'set_aside' | 'to_do'
