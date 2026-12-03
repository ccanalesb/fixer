import { useState } from 'react'
import { keys, useQuery } from '../../data'
import {
  AiHelpersAPI,
  ProvidersAPI,
  type AiHelperTestResult,
  type AiHelpersStatus,
  type DescriptionModel,
} from '../../services/api'
import { AddModelForm } from '../providers/AddModelForm'
import { useOfferedModels } from '../providers/useOfferedModels'
import { AddProviderCard } from '../providers/AddProviderCard'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'
import { thumbnailUrl } from '../../utils/imageUrl'
import {
  AI_HELPERS_ADD_MODEL_TO,
  AI_HELPERS_ANSWERED,
  AI_HELPERS_CHANGE_MODEL,
  AI_HELPERS_CHOOSE_MODEL,
  AI_HELPERS_CONSENT,
  AI_HELPERS_DESCRIBE,
  AI_HELPERS_DESCRIBE_LEAD,
  AI_HELPERS_FAILED,
  AI_HELPERS_LAST_TEST,
  AI_HELPERS_MODEL,
  AI_HELPERS_NO_MODEL,
  AI_HELPERS_NOT_SAVED,
  AI_HELPERS_NOT_TESTED,
  AI_HELPERS_PARKED,
  AI_HELPERS_PROBLEM_WITH,
  AI_HELPERS_SAVED,
  AI_HELPERS_TEST_AGAIN,
  AI_HELPERS_TEST_AND_USE,
  AI_HELPERS_TEST_NOTE,
  AI_HELPERS_TESTING,
  AI_HELPERS_WHERE,
  AI_LAYER_LABEL,
  BOTH_VISION_TASKS,
  type VisionTasks,
} from '../../constants/strings'

type LastTest = NonNullable<AiHelpersStatus['describe']['last_test']>

const when = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const modelKey = (m: Pick<DescriptionModel, 'provider_id' | 'model_id'>) => `${m.provider_id}\u0000${m.model_id}`

/** What a test answered, with the photo it sent, or the layer that failed. */
export function TestOutcome({ test, note }: { test: LastTest | AiHelperTestResult; note?: string }) {
  if (test.ok) {
    return (
      <div className="flex gap-3 rounded-base border border-success/25 bg-success/[0.06] p-3" role="status">
        {test.image_key && (
          <img src={thumbnailUrl('catalog', test.image_key)} alt="" className="h-14 w-20 flex-none rounded object-cover" />
        )}
        <div className="text-sm">
          <div className="font-medium text-text">{note ?? AI_HELPERS_ANSWERED(when(test.tested_at))}</div>
          {test.answer && <div className="text-text-secondary">“{test.answer}”</div>}
        </div>
      </div>
    )
  }
  return (
    <div className="rounded-base border border-error/25 bg-error/[0.06] p-3 text-sm" role="alert">
      <div className="font-medium text-text">{note ?? AI_HELPERS_FAILED(when(test.tested_at))}</div>
      <div className="text-text-secondary">
        {AI_HELPERS_PROBLEM_WITH} <b className="text-text">{AI_LAYER_LABEL[test.layer ?? ''] ?? test.layer}</b>. {test.message}
      </div>
    </div>
  )
}

function ConsentBox({ name, onAgree }: { name: string; onAgree: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <label className="flex items-start gap-2 text-sm text-text-secondary">
      <input
        type="checkbox"
        className="mt-1"
        checked={false}
        disabled={busy}
        onChange={() => {
          setBusy(true)
          void onAgree().finally(() => setBusy(false))
        }}
      />
      <span>{AI_HELPERS_CONSENT(name)}</span>
    </label>
  )
}

/** Describe and score: its model, its last test with a photo, Test again, and another model saved only if it answers. */
export function DescribeHelperCard({ tasks = BOTH_VISION_TASKS }: { tasks?: VisionTasks }) {
  const status = useQuery(keys.providers.aiHelpers(), () => AiHelpersAPI.status())
  const models = useQuery(keys.providers.descriptionModels(), () => ProvidersAPI.listDescriptionModels())
  const providers = useQuery(keys.providers.listAll(), () => ProvidersAPI.list())
  const d = status.describe

  const [testing, setTesting] = useState(false)
  const [choice, setChoice] = useState('')
  const [trying, setTrying] = useState(false)
  const [tried, setTried] = useState<AiHelperTestResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (fn: () => Promise<void>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }
  const testAgain = () =>
    run(async () => {
      setTesting(true)
      setTried(null)
      try {
        await AiHelpersAPI.testDescribe()
      } finally {
        setTesting(false)
      }
    })

  const openAiProvider = providers.find((p) => p.protocol !== 'system_one')
  const addingModel = d.provider_id === null && models.models.length === 0 && openAiProvider ? openAiProvider : null
  const offered = useOfferedModels(addingModel?.id ?? null)
  const candidate = models.models.find((m) => modelKey(m) === choice) ?? null
  const candidateProvider = candidate ? providers.find((p) => p.id === candidate.provider_id) : undefined
  const candidateNeedsConsent = candidateProvider?.where === 'online' && !candidateProvider.photo_consent_at
  const tryCandidate = () =>
    run(async () => {
      if (!candidate) return
      setTrying(true)
      try {
        setTried(await AiHelpersAPI.testDescribe({ provider_id: candidate.provider_id, model: candidate.model_id, save: true }))
      } finally {
        setTrying(false)
      }
    })

  return (
    <Card>
      <h2 className="text-card-title text-text">{AI_HELPERS_DESCRIBE(tasks)}</h2>
      <p className="mb-3 text-sm text-text-secondary">{AI_HELPERS_DESCRIBE_LEAD(tasks)}</p>
      {d.provider_id === null ? (
        <p className="text-sm text-text-secondary">{AI_HELPERS_NO_MODEL(tasks)}</p>
      ) : (
        <div className="space-y-3">
          <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-text-tertiary">{AI_HELPERS_MODEL}</dt>
            <dd className="text-text">
              {d.model} · {d.provider_name}
              {d.where ? ` · ${AI_HELPERS_WHERE[d.where]}` : ''}
              {!d.enabled ? ` · ${AI_HELPERS_PARKED}` : ''}
            </dd>
            <dt className="text-text-tertiary">{AI_HELPERS_LAST_TEST}</dt>
            <dd className="text-text">{d.last_test ? null : AI_HELPERS_NOT_TESTED}</dd>
          </dl>
          {d.last_test && <TestOutcome test={d.last_test} />}
          {d.needs_consent && (
            <ConsentBox
              name={d.provider_name ?? d.provider_id}
              onAgree={() => run(async () => void (await AiHelpersAPI.setConsent(d.provider_id!, true)))}
            />
          )}
          <div className="flex items-center gap-3">
            <Button size="sm" variant="primary" disabled={testing || d.needs_consent} onClick={() => void testAgain()}>
              {testing ? AI_HELPERS_TESTING : AI_HELPERS_TEST_AGAIN}
            </Button>
            <span className="text-xs text-text-tertiary">{AI_HELPERS_TEST_NOTE}</span>
          </div>
        </div>
      )}

      {d.provider_id === null &&
        models.models.length === 0 &&
        (openAiProvider ? (
          <div className="mt-5">
            <h3 className="text-sm font-semibold text-text">{AI_HELPERS_ADD_MODEL_TO(openAiProvider.name)}</h3>
            <AddModelForm
              offered={offered}
              onAdd={async (model) => {
                await ProvidersAPI.addModel(openAiProvider.id, model)
                setChoice(modelKey({ provider_id: openAiProvider.id, model_id: model.id }))
              }}
            />
          </div>
        ) : (
          <div className="mt-5">
            <AddProviderCard onCreate={async (payload) => void (await ProvidersAPI.create(payload))} />
          </div>
        ))}

      {models.models.length > 0 && (
        <div className="mt-5 space-y-3 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-text">{AI_HELPERS_CHANGE_MODEL}</h3>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label={AI_HELPERS_CHANGE_MODEL}
              value={choice}
              onChange={(e) => {
                setChoice(e.target.value)
                setTried(null)
              }}
              className="rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text"
            >
              <option value="">{AI_HELPERS_CHOOSE_MODEL}</option>
              {models.models.map((m) => (
                <option key={modelKey(m)} value={modelKey(m)}>
                  {m.model_name} — {m.provider_name}
                </option>
              ))}
            </select>
            <Button size="sm" disabled={!candidate || trying || candidateNeedsConsent} onClick={() => void tryCandidate()}>
              {trying ? AI_HELPERS_TESTING : AI_HELPERS_TEST_AND_USE}
            </Button>
          </div>
          {candidate && candidateNeedsConsent && (
            <ConsentBox
              name={candidate.provider_name}
              onAgree={() => run(async () => void (await AiHelpersAPI.setConsent(candidate.provider_id, true)))}
            />
          )}
          {tried && <TestOutcome test={tried} note={tried.ok ? AI_HELPERS_SAVED : AI_HELPERS_NOT_SAVED} />}
        </div>
      )}
      {error && <p className="mt-3 text-sm text-error">{error}</p>}
    </Card>
  )
}
