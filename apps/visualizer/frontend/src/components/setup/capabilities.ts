import { keys, useQuery } from '../../data'
import { AiHelpersAPI, type AiHelpersStatus, type OnboardingCapabilities } from '../../services/api'
import { SETUP_CAPABILITIES } from '../../constants/strings'

/** The describe model's last answer on one of the photographer's photos, once it answered; null until then. */
export function useModelAnswer(): string | null {
  const status = useQuery<AiHelpersStatus | null>(
    [...keys.providers.aiHelpers(), 'setup-example'],
    () => AiHelpersAPI.status().catch(() => null),
    { initialValue: null },
  )
  const test = status?.describe.last_test
  return test?.ok && test.answer ? test.answer : null
}

export function chosenCapabilityTitles(caps: OnboardingCapabilities): string[] {
  return SETUP_CAPABILITIES.filter((c) => caps[c.id] && !(c.requires && !caps[c.requires])).map((c) => c.title)
}
