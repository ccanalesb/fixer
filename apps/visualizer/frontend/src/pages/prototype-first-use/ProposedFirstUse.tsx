// PROTOTYPE — throwaway. Proposed first use: the welcome screen's step cards,
// extended to the agreed journey — archive (prepared in the background) →
// capabilities → AI per capability, tested with a real photo → criteria in
// full → which photos → review and start → results page, which fills in while
// preparation and the culling model are still being made ready.
import { useEffect, useMemo, useReducer, useState, type Dispatch, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/badges/Badge'
import { Card } from '../../components/ui/Card/Card'
import { TabNav } from '../../components/ui/Tabs'
import {
  AppHeader,
  PageMain,
  Dialog,
  PageTitle,
  PhotoDetailModal,
  TopNotice,
  PhotoGrid,
  ProgressBar,
  Proposed,
  WritebackDialog,
  filterPhotos,
  type DecisionFilter,
} from '../prototype-navigation/shared'
import { baseState, reducer, type Action, type ProtoPhoto, type ProtoState } from '../prototype-navigation/state'
import { ProposedCriteria } from './ProposedCriteria'
import { ARCHIVE_COUNT, CAPABILITIES, MODEL_OPTIONS, PROFILE, SCOPES, type CapabilityId } from './data'

type Step = 1 | 2 | 3 | 4 | 5 | 6
type TestState = 'idle' | 'testing' | 'ok' | 'fail'
interface Assignment {
  modelId: string | null
  test: TestState
  consent: boolean
}

const NAV = [
  { id: 'insights', label: 'Insights' },
  { id: 'images', label: 'Images' },
  { id: 'identity', label: 'Identity' },
  { id: 'processing', label: 'Processing' },
]

export type JumpTo = 'start' | 'live' | 'home-first' | 'home-complete' | 'shoot'
/** What goes wrong in the prototype, chosen from the switcher. */
export type Trouble = 'none' | 'source-missing' | 'step-fails' | 'no-cull-model'

const STARTING_CRITERIA = 'Starting criteria from Fixer, not learned from you. Edit them anytime; changes apply from the next run.'
const PREP_STAGES = ['Reading the folder', 'Preparing previews and image features', 'Finding bursts', 'Grouping near-duplicates']
/** Where preparation stops when the source is missing, and where a step fails. */
const SOURCE_STOPS_AT = 14
const STEP_FAILS_AT = 80

interface Snapshot {
  caps: string
  ai: string
  criteria: string
  scope: string
}

export function ProposedFirstUse({
  photos,
  lenses,
  jumpTo = 'start',
  trouble = 'none',
  quitCount = 0,
}: {
  photos: ProtoPhoto[]
  lenses: { name: string; active: boolean; description: string }[]
  jumpTo?: JumpTo
  trouble?: Trouble
  /** Bumped by "Quit and reopen Fixer": the component keeps its state, as Fixer would on disk. */
  quitCount?: number
}) {
  const live = jumpTo === 'live'
  const done = jumpTo !== 'start' && !live
  const setUp = done || live
  const [state, dispatch] = useReducer(reducer, photos, baseState)
  const [step, setStep] = useState<Step>(live ? 6 : 1)
  const [kind, setKind] = useState<'folder' | 'Lightroom catalog' | null>(setUp ? 'Lightroom catalog' : null)
  const [prep, setPrep] = useState(done ? 100 : live ? 30 : 0)
  const [sourceFixed, setSourceFixed] = useState(false)
  const [stepFixed, setStepFixed] = useState(false)
  const [caps, setCaps] = useState<Record<CapabilityId, boolean>>({ cull: true, describe: true, score: true, rediscover: true })
  const [power, setPower] = useState<'mac' | 'key' | 'full' | null>(setUp ? 'mac' : null)
  /** null = not downloaded yet; 0–100 = downloading and preparing; 100 = ready. */
  const [cullDl, setCullDl] = useState<number | null>(done ? 100 : live ? 40 : null)
  const [assign, setAssign] = useState<Record<'describe' | 'score', Assignment>>({
    describe: { modelId: setUp ? 'ollama-qwen' : null, test: setUp ? 'ok' : 'idle', consent: false },
    score: { modelId: setUp ? 'ollama-qwen' : null, test: setUp ? 'ok' : 'idle', consent: false },
  })
  const [lensState, setLensState] = useState(lenses)
  const [forecastLevel, setForecastLevel] = useState(8)
  const [rule, setRule] = useState({ failsAtMost: PROFILE.failsAtMost, strongAtLeast: PROFILE.strongAtLeast })
  const [scope, setScope] = useState('street3')
  const [run, setRun] = useState<'none' | 'running' | 'done'>(done ? 'done' : live ? 'running' : 'none')
  const [checked, setChecked] = useState(0)
  const [screen, setScreen] = useState<'results' | 'home' | 'shoot' | 'shoot-results' | 'criteria'>(jumpTo === 'shoot' ? 'shoot' : done ? 'home' : 'results')
  const [shootDone, setShootDone] = useState(false)
  const [homeStage, setHomeStage] = useState<HomeStage>(jumpTo === 'home-complete' || jumpTo === 'shoot' ? 'complete' : 'first')
  const [reopened, setReopened] = useState<Snapshot | null>(null)
  const [welcomeBack, setWelcomeBack] = useState<{ step: Step; prep: number } | null>(null)

  const sourceMissing = trouble === 'source-missing' && !sourceFixed && prep >= SOURCE_STOPS_AT && prep < 25
  const stepFailed = trouble === 'step-fails' && !stepFixed && prep >= STEP_FAILS_AT && prep < 100
  const cullOffered = trouble !== 'no-cull-model'

  // Preparation runs in the background from the moment the archive is chosen.
  // It stops where the source goes missing or a step fails, and resumes on Retry.
  useEffect(() => {
    if (!kind || prep >= 100 || sourceMissing || stepFailed) return
    const t = setTimeout(() => {
      setPrep((p) => {
        const next = Math.min(100, p + 6)
        if (trouble === 'source-missing' && !sourceFixed && p < SOURCE_STOPS_AT) return Math.min(next, SOURCE_STOPS_AT)
        if (trouble === 'step-fails' && !stepFixed && p < STEP_FAILS_AT) return Math.min(next, STEP_FAILS_AT)
        return next
      })
    }, 900)
    return () => clearTimeout(t)
  }, [kind, prep, sourceMissing, stepFailed, trouble, sourceFixed, stepFixed])

  // The culling model downloads and is prepared in the background too.
  useEffect(() => {
    if (cullDl === null || cullDl >= 100) return
    const t = setTimeout(() => setCullDl((d) => Math.min(100, (d ?? 0) + 4)), 900)
    return () => clearTimeout(t)
  }, [cullDl])

  const scopeObj = SCOPES.find((s) => s.id === scope)!
  // Fixer prepares the photos chosen for the first run first; they are ready once
  // reading has finished and their previews are made.
  const scopeReady = prep < 25 ? 0 : Math.min(scopeObj.count, Math.round((scopeObj.count * (prep - 25)) / 25))
  const cullWaiting = caps.cull && (cullDl ?? 0) < 100

  // The first run checks photos as they become ready. Nothing else runs on a
  // photo until it has been through culling, so the run waits for the model.
  useEffect(() => {
    if (run !== 'running') return
    if (checked >= scopeObj.count) {
      setRun('done')
      setScreen('results')
      return
    }
    if (cullWaiting || checked >= scopeReady) return
    const t = setTimeout(() => setChecked((c) => Math.min(scopeReady, c + Math.ceil(scopeObj.count / 10))), 700)
    return () => clearTimeout(t)
  }, [run, checked, scopeReady, cullWaiting, scopeObj.count])

  // Quitting keeps every choice; reopening lands on the same step.
  useEffect(() => {
    if (quitCount > 0) setWelcomeBack({ step, prep })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quitCount])

  const chosen = CAPABILITIES.filter((c) => caps[c.id])
  const needsVision = caps.describe || caps.score

  const aiReady =
    (!caps.cull || cullDl !== null) &&
    (!caps.describe || assign.describe.test === 'ok') &&
    (!caps.score || assign.score.test === 'ok')

  const status = (s: Step): StepStatus => (s === step ? 'active' : s < step ? 'done' : 'locked')
  const snapshot = (): Snapshot => ({
    caps: JSON.stringify(caps),
    ai: JSON.stringify(assign),
    criteria: JSON.stringify([forecastLevel, rule, lensState.map((l) => l.active)]),
    scope,
  })
  const changed = (k: keyof Snapshot) => !!reopened && reopened[k] !== snapshot()[k]
  const reopen = (at: Step) => {
    setReopened(snapshot())
    setStep(at)
  }
  const closeReopened = () => {
    setReopened(null)
    setScreen('home')
  }

  const prepPanel = (
    <PrepLine
      prep={prep}
      kind={kind}
      sourceMissing={sourceMissing}
      stepFailed={stepFailed}
      onRetrySource={() => setSourceFixed(true)}
      onRetryStep={() => setStepFixed(true)}
    />
  )

  if (run === 'running') {
    const sampleShown = Math.round((state.photos.length * checked) / scopeObj.count)
    const partial = { ...state, photos: state.photos.slice(0, sampleShown) }
    return (
      <Results
        state={partial}
        dispatch={dispatch}
        scopeLabel={scopeObj.label}
        scopeCount={checked}
        caps={caps}
        forecastLevel={forecastLevel}
        onHome={() => {}}
        live={
          <LiveRun
            total={scopeObj.count}
            ready={scopeReady}
            checked={checked}
            caps={caps}
            cullDl={cullDl ?? 0}
            prepPanel={prepPanel}
          />
        }
      />
    )
  }

  if (run === 'done' && !reopened) {
    const common = { state, dispatch, scopeLabel: scopeObj.label, scopeCount: scopeObj.count, caps, forecastLevel }
    const models = { describe: modelLabel(assign.describe.modelId), score: modelLabel(assign.score.modelId) }
    if (screen === 'shoot')
      return (
        <NewShoot
          state={state}
          caps={caps}
          setCaps={setCaps}
          models={models}
          forecastLevel={forecastLevel}
          setForecastLevel={setForecastLevel}
          rule={rule}
          setRule={setRule}
          lenses={lensState}
          onHome={() => setScreen('home')}
          onDone={() => {
            setShootDone(true)
            setScreen('shoot-results')
          }}
        />
      )
    if (screen === 'criteria') return <ProposedCriteria photos={photos} lenses={lensState} onBack={() => setScreen('home')} />
    if (screen === 'shoot-results')
      return <Results {...common} scopeLabel="Street 4" scopeCount={412} title="Street 4: result" onHome={() => setScreen('home')} setupNotice={false} />
    return screen === 'results' ? (
      <Results {...common} onHome={() => setScreen('home')} />
    ) : (
      <Home
        {...common}
        stage={homeStage}
        setStage={setHomeStage}
        onOpenResult={() => setScreen('results')}
        onNewShoot={() => setScreen('shoot')}
        shootDone={shootDone}
        onOpenShoot={() => setScreen('shoot-results')}
        models={models}
        criteria={`${PROFILE.name} v1 · Forecast ${forecastLevel}+ · ${lensState.filter((l) => l.active).length} perspectives`}
        kind={kind ?? 'Lightroom catalog'}
        onReopen={reopen}
        onEditCriteria={() => setScreen('criteria')}
      />
    )
  }

  // When setup is reopened the archive step is left out, so numbering starts at 2 → 1.
  const num = (s: Step) => (reopened ? s - 1 : s)

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={NAV} active="insights" onNav={() => {}} />
      {welcomeBack && !reopened && (
        <TopNotice action={<Button size="sm" onClick={() => setWelcomeBack(null)}>OK</Button>}>
          Welcome back. Your choices are kept and you are on step {welcomeBack.step}.{' '}
          {kind && welcomeBack.prep < 100 && <>Preparation is continuing from where it stopped ({welcomeBack.prep}%).</>}
          <Proposed />
        </TopNotice>
      )}
      {reopened && (
        <TopNotice action={<Button size="sm" variant="ghost" onClick={closeReopened}>Cancel</Button>}>
          Setup, reopened with your current choices. Nothing changes until you review it at the end.<Proposed />
        </TopNotice>
      )}
      <PageMain>
        <div className="mx-auto mt-6 max-w-2xl text-center">
          <h1 className="text-[32px] font-bold tracking-tight text-text mb-2">{reopened ? 'Setup' : 'Welcome to Fixer'}</h1>
          <p className="text-text-secondary">
            Fixer goes through your archive with criteria you can read and edit. It sets aside frames not worth your
            time, describes and scores the rest through perspectives you choose, and brings back strong work you’ve
            overlooked. Nothing changes in Lightroom unless you allow it.
          </p>

          <div className="mt-8 space-y-3 text-left">
            {/* 1 — Archive (left out when setup is reopened) */}
            {!reopened && (
              <StepCard
                n={1}
                status={status(1)}
                title="Choose where your photos are"
                onChange={() => setStep(1)}
                summary={
                  kind && (
                    <>
                      <div className="rounded-lg border border-border bg-surface px-3.5 py-3 text-left">
                        <p className="text-sm font-semibold text-text">{kind === 'folder' ? 'Folder' : 'Lightroom catalog'}</p>
                        <p className="mt-1 text-sm text-text">{sourcePath(kind)}</p>
                        <p className="mt-1 text-sm text-text-tertiary">{ARCHIVE_COUNT.toLocaleString('en-US')} photos</p>
                      </div>
                      {prepPanel}
                    </>
                  )
                }
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <ChoiceCard
                    title="A folder of photos"
                    body="Any folder on this Mac or a drive. Fixer looks in every folder inside and reads the pixels, EXIF and XMP sidecars."
                    action="Choose folder…"
                    onChoose={() => {
                      setKind('folder')
                      setStep(2)
                    }}
                  />
                  <ChoiceCard
                    title="A Lightroom Classic catalog"
                    body="The .lrcat file, usually in Pictures › Lightroom. Brings ratings, picks and keywords too."
                    action="Choose .lrcat…"
                    onChoose={() => {
                      setKind('Lightroom catalog')
                      setStep(2)
                    }}
                  />
                </div>
                <p className="text-xs text-text-tertiary">
                  Fixer starts preparing your photos right away and keeps going while you set up the rest. The first time, it
                  downloads an image model (about 350 MB) as part of it. If you close Fixer, it carries on when you reopen it.<Proposed />
                </p>
              </StepCard>
            )}

            {/* 2 — Capabilities */}
            <StepCard
              n={num(2)}
              status={status(2)}
              title="Choose what Fixer does for you"
              onChange={() => setStep(2)}
              summary={<p className="text-sm text-text-secondary">{chosen.map((c) => c.title).join(' · ') || 'Nothing chosen'}</p>}
            >
              <p className="text-sm text-text-secondary">Each one works on its own. Untick what you don’t want; you can turn any of them on later.<Proposed /></p>
              <div className="rounded-card border border-border divide-y divide-border">
                {CAPABILITIES.map((c) => {
                  const blocked = c.requires && !caps[c.requires]
                  return (
                    <label key={c.id} className={`flex gap-3 p-4 ${blocked ? 'opacity-50' : 'cursor-pointer'}`}>
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={caps[c.id] && !blocked}
                        disabled={!!blocked}
                        onChange={(e) => setCaps({ ...caps, [c.id]: e.target.checked })}
                      />
                      <div className="min-w-0 space-y-1.5">
                        <div className="text-sm font-semibold text-text">{c.title}</div>
                        <p className="text-sm text-text-secondary">{c.body}</p>
                        <div className="rounded-base border border-border bg-surface px-3 py-2 text-xs text-text-secondary">
                          <span className="font-semibold uppercase tracking-wide text-text-tertiary">Example</span> · {c.example}
                          <Proposed />
                        </div>
                        <p className="text-xs text-text-tertiary">
                          Needs: {c.id === 'cull' && !cullOffered ? 'a culling model you add. Fixer has none it can offer yet.' : c.needs}
                          {blocked && ' Turn on scoring to use it.'}
                        </p>
                      </div>
                    </label>
                  )
                })}
              </div>
              <Button variant="primary" disabled={chosen.length === 0} onClick={() => setStep(3)}>Continue</Button>
            </StepCard>

            {/* 3 — AI per capability */}
            <StepCard
              n={num(3)}
              status={status(3)}
              title="Connect the AI each one needs"
              onChange={() => setStep(3)}
              summary={
                <ul className="text-sm text-text-secondary space-y-0.5">
                  {caps.cull && <li>Set aside: laya-base, on this Mac{(cullDl ?? 0) < 100 && ` (preparing, ${cullDl ?? 0}%)`}</li>}
                  {caps.describe && <li>Describe: {modelLabel(assign.describe.modelId)}</li>}
                  {caps.score && <li>Score: {modelLabel(assign.score.modelId)}</li>}
                </ul>
              }
            >
              {caps.cull && cullOffered && (
                <AiRow title="Set aside frames" subtitle="laya-base answers your culling questions and the Forecast, on this Mac.">
                  {cullDl === null ? (
                    <div className="flex flex-col items-end gap-1">
                      <Button size="sm" variant="primary" onClick={() => setCullDl(0)}>Download and prepare</Button>
                      <span className="text-xs text-text-tertiary">About 800 MB, plus several GB of tools, once</span>
                    </div>
                  ) : cullDl < 100 ? (
                    <div className="w-56"><ProgressBar value={cullDl} label="Downloading and preparing" /></div>
                  ) : (
                    <Badge variant="success">Ready on this Mac</Badge>
                  )}
                </AiRow>
              )}
              {caps.cull && cullOffered && (
                <p className="-mt-1 text-xs text-text-tertiary">
                  From thaitea/laya-vision on Hugging Face. Licence CC BY-NC-SA 4.0: non-commercial use, with attribution. Preparing it takes a few
                  minutes and carries on in the background; you can continue now.<Proposed />
                </p>
              )}
              {caps.cull && !cullOffered && (
                <div className="rounded-card border border-border p-4 space-y-3">
                  <div>
                    <div className="text-sm font-semibold text-text">Set aside frames</div>
                    <p className="text-sm text-text-secondary">This needs a culling model. There isn’t one Fixer can offer yet.<Proposed /></p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm">Add your own culling model…</Button>
                    <Button size="sm" variant="ghost" onClick={() => setCaps({ ...caps, cull: false })}>Continue without it</Button>
                  </div>
                </div>
              )}

              {needsVision && (
                <div className="rounded-card border border-border p-4 space-y-3">
                  <p className="text-sm font-semibold text-text">How do you want to run describing and scoring?</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {(
                      [
                        ['mac', 'On this Mac', 'Use a model running here. Photos stay on this Mac.'],
                        ['key', 'With your own key', 'An online service you pay for. Photos are sent to it.'],
                        ['full', 'Full setup', 'Add any OpenAI-compatible server by hand.'],
                      ] as const
                    ).map(([id, t, b]) => (
                      <button
                        key={id}
                        onClick={() => setPower(id)}
                        className={`rounded-card border p-3 text-left ${power === id ? 'border-accent shadow-[0_0_0_3px_var(--color-accent-light)]' : 'border-border hover:border-border-strong'}`}
                      >
                        <div className="text-sm font-semibold text-text">{t}</div>
                        <div className="text-xs text-text-secondary mt-0.5">{b}</div>
                      </button>
                    ))}
                  </div>
                  {power === 'full' && <p className="text-xs text-text-tertiary">Opens the full provider form (today’s Providers tab) and brings you back here.</p>}
                </div>
              )}

              {needsVision && power && power !== 'full' &&
                (['describe', 'score'] as const)
                  .filter((k) => caps[k])
                  .map((k) => (
                    <ModelAssign
                      key={k}
                      title={k === 'describe' ? 'Describe' : 'Score through your perspectives'}
                      options={MODEL_OPTIONS.filter((o) => (power === 'mac' ? o.where === 'mac' : o.where === 'online'))}
                      value={assign[k]}
                      onChange={(v) => setAssign((cur) => ({ ...cur, [k]: v }))}
                      thumb={photos[0]?.thumb ?? null}
                    />
                  ))}

              <Button variant="primary" disabled={!aiReady} onClick={() => setStep(4)}>Continue</Button>
              {!aiReady && <p className="text-xs text-text-tertiary">Continue unlocks when every chosen capability has its AI: the culling model downloading, and the others answering their test.</p>}
            </StepCard>

            {/* 4 — Criteria */}
            <StepCard
              n={num(4)}
              status={status(4)}
              title="Read and edit your criteria"
              onChange={() => setStep(4)}
              summary={
                <p className="text-sm text-text-secondary">
                  {caps.cull && `${PROFILE.name} · Forecast ${forecastLevel}+ · `}
                  {lensState.filter((l) => l.active).length} perspectives
                </p>
              }
            >
              <p className="text-sm text-text-secondary">{STARTING_CRITERIA}<Proposed /></p>
              {caps.cull && <ProfileEditor rule={rule} setRule={setRule} />}
              {caps.cull && (
                <Card>
                  <h3 className="font-semibold text-text">Forecast</h3>
                  <p className="text-sm text-text-tertiary">
                    A pre-check derived from your perspectives. Photos not likely to reach this score on any active perspective are set aside before they are described.
                  </p>
                  <div className="mt-3 flex items-center gap-3 text-sm text-text-secondary">
                    Keep photos likely to reach
                    <select value={forecastLevel} onChange={(e) => setForecastLevel(Number(e.target.value))} className="rounded-base border border-border bg-bg px-3 py-1.5 text-text">
                      {[5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}+</option>)}
                    </select>
                    on at least one perspective
                  </div>
                  <p className="mt-2 text-xs text-text-tertiary">Its questions are written from your perspectives; open them to edit.</p>
                </Card>
              )}
              {(caps.score || caps.cull) && (
                <Card padding="none">
                  <div className="p-4 pb-2">
                    <h3 className="font-semibold text-text">Perspectives</h3>
                    <p className="text-sm text-text-tertiary">The lenses each kept photo is scored through. Each one has a rubric you can open and edit.</p>
                  </div>
                  <div className="divide-y divide-border">
                    {lensState.map((l, i) => (
                      <label key={l.name} className="flex items-start gap-3 px-4 py-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="mt-1"
                          checked={l.active}
                          onChange={(e) => setLensState(lensState.map((x, j) => (j === i ? { ...x, active: e.target.checked } : x)))}
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-text">{l.name}</div>
                          <div className="text-xs text-text-tertiary line-clamp-1">{l.description}</div>
                        </div>
                        <button className="ml-auto shrink-0 text-sm font-medium text-accent hover:underline" onClick={(e) => e.preventDefault()}>Edit rubric</button>
                      </label>
                    ))}
                  </div>
                </Card>
              )}
              <Button variant="primary" onClick={() => setStep(5)}>Continue</Button>
            </StepCard>

            {/* 5 — Scope */}
            <StepCard
              n={num(5)}
              status={status(5)}
              title={reopened ? 'Choose which photos to run on' : 'Choose which photos to start with'}
              onChange={() => setStep(5)}
              summary={<p className="text-sm text-text-secondary">{scopeObj.label} · {scopeObj.count.toLocaleString('en-US')} photos</p>}
            >
              <p className="text-sm text-text-secondary">
                {reopened
                  ? 'Your choices apply from the next run. Pick photos to run on now, or save without running.'
                  : 'Start small to see a result in minutes. Fixer prepares these photos first. The rest of your archive is offered afterwards, with what it will take.'}
              </p>
              <div className="rounded-card border border-border divide-y divide-border">
                {SCOPES.map((s) => (
                  <label key={s.id} className="flex items-center gap-3 p-3.5 cursor-pointer">
                    <input type="radio" name="scope" checked={scope === s.id} onChange={() => setScope(s.id)} />
                    <div className="flex-1">
                      <div className="text-sm font-medium text-text">{s.label}</div>
                      <div className="text-xs text-text-tertiary">{s.detail}</div>
                    </div>
                    <span className="text-sm text-text-secondary tabular-nums">{s.count.toLocaleString('en-US')} photos</span>
                  </label>
                ))}
                <div className="p-3.5 text-sm font-medium text-accent">Choose another folder or dates…</div>
              </div>
              <Button variant="primary" onClick={() => setStep(6)}>Continue</Button>
            </StepCard>

            {/* 6 — Review and start */}
            <StepCard n={num(6)} status={status(6)} title="Review and start">
              <dl className="rounded-card border border-border divide-y divide-border text-sm">
                <ReviewRow label="Photos" value={`${scopeObj.label} · ${scopeObj.count.toLocaleString('en-US')}`} onChange={() => setStep(5)} changed={changed('scope')} />
                <ReviewRow label="Fixer will" value={chosen.map((c) => c.title).join(' → ')} onChange={() => setStep(2)} changed={changed('caps')} />
                <ReviewRow
                  label="AI"
                  value={[caps.cull && 'laya-base on this Mac', caps.describe && modelLabel(assign.describe.modelId), caps.score && modelLabel(assign.score.modelId)].filter(Boolean).join(' · ')}
                  onChange={() => setStep(3)}
                  changed={changed('ai')}
                />
                <ReviewRow
                  label="Criteria"
                  value={`${caps.cull ? `${PROFILE.name} · Forecast ${forecastLevel}+ · ` : ''}${lensState.filter((l) => l.active).map((l) => l.name).join(', ')}`}
                  onChange={() => setStep(4)}
                  changed={changed('criteria')}
                />
                {!reopened && (prep < 100 || cullWaiting) && (
                  <ReviewRow
                    label="Still preparing"
                    value={[
                      prep < 100 && `your photos (${prep}%; these ${scopeObj.count} come first)`,
                      cullWaiting && `the culling model (${cullDl ?? 0}%; setting aside waits for it, and nothing else runs on a photo before it)`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                )}
                <ReviewRow label="Takes about" value={`${estimate(scopeObj.count, caps)}${cullWaiting ? ', plus a few minutes to finish preparing the culling model' : ''}`} />
                <ReviewRow label={kind === 'folder' ? 'Files' : 'Lightroom'} value="Nothing is written. You decide after seeing the result." />
              </dl>
              {reopened ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" onClick={closeReopened}>Save and start on {scopeObj.label}</Button>
                  <Button onClick={closeReopened}>Save without running</Button>
                </div>
              ) : (
                <>
                  <Button
                    variant="primary"
                    onClick={() => {
                      setChecked(0)
                      setRun('running')
                    }}
                  >
                    Start
                  </Button>
                  {(prep < 100 || cullWaiting) && (
                    <p className="text-xs text-text-tertiary">You can start now. The result page fills in as photos are ready.<Proposed /></p>
                  )}
                </>
              )}
              <p className="text-xs text-text-tertiary">The numbers here are illustrative.</p>
            </StepCard>
          </div>
        </div>
      </PageMain>
    </div>
  )
}

function sourcePath(kind: 'folder' | 'Lightroom catalog') {
  return kind === 'folder' ? '/Volumes/Photos/Fotos' : '/Volumes/Photos/Lightroom/Lightroom Catalog.lrcat'
}

type StepStatus = 'active' | 'done' | 'locked'

/** FirstRunSetupScreen's step card, with a summary and Change… once done. */
function StepCard({ n, status, title, summary, onChange, children }: { n: number; status: StepStatus; title: string; summary?: ReactNode; onChange?: () => void; children?: ReactNode }) {
  return (
    <div
      className={`flex gap-4 rounded-card border p-5 ${
        status === 'active' ? 'border-accent shadow-[0_0_0_3px_var(--color-accent-light)]' : status === 'locked' ? 'border-border opacity-50' : 'border-border'
      }`}
    >
      <div
        className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-sm font-bold ${
          status === 'active' ? 'bg-accent text-white' : status === 'done' ? 'bg-success text-white' : 'bg-surface text-text'
        }`}
      >
        {status === 'done' ? <span className="text-white">✓</span> : n}
      </div>
      <div className="min-w-0 flex-1 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold text-text">{title}</p>
          {status === 'done' && onChange && (
            <button type="button" onClick={onChange} className="shrink-0 text-sm font-medium text-accent hover:underline">Change…</button>
          )}
        </div>
        {status === 'done' && summary}
        {status === 'active' && children}
      </div>
    </div>
  )
}

function ChoiceCard({ title, body, action, onChoose }: { title: string; body: string; action: string; onChoose: () => void }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-card border border-border p-4 text-left">
      <h4 className="text-base font-semibold text-text">{title}</h4>
      <p className="flex-1 text-sm text-text-secondary">{body}</p>
      <Button type="button" variant="primary" size="md" className="w-full" onClick={onChoose}>{action}</Button>
    </div>
  )
}

/** Archive preparation: its four steps, what is usable, and what went wrong. */
function PrepLine({
  prep,
  kind,
  sourceMissing,
  stepFailed,
  onRetrySource,
  onRetryStep,
}: {
  prep: number
  kind: 'folder' | 'Lightroom catalog' | null
  sourceMissing: boolean
  stepFailed: boolean
  onRetrySource: () => void
  onRetryStep: () => void
}) {
  const at = Math.min(PREP_STAGES.length - 1, Math.floor(prep / 25))
  if (prep >= 100) return <p className="text-sm text-success">Archive prepared. Bursts and near-duplicates are grouped.</p>
  return (
    <div className="space-y-2">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface">
        <div className={`h-full rounded-full transition-[width] duration-300 ${sourceMissing || stepFailed ? 'bg-error' : 'bg-accent'}`} style={{ width: `${prep}%` }} />
      </div>
      <ol className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-4">
        {PREP_STAGES.map((s, i) => {
          const failed = i === at && (sourceMissing || stepFailed)
          return (
            <li key={s} className={failed ? 'text-error font-medium' : i < at ? 'text-success' : i === at ? 'text-text' : 'text-text-tertiary'}>
              {i < at ? '✓ ' : failed ? '✕ ' : i === at ? '● ' : '○ '}
              {kind === 'Lightroom catalog' && i === 0 ? 'Reading the catalog' : s}
            </li>
          )
        })}
      </ol>
      {sourceMissing ? (
        <div role="status" className="rounded-base border border-error/25 bg-error/[0.06] p-3 text-sm space-y-2">
          <p className="font-medium text-text">Fixer can’t find {kind ? sourcePath(kind) : 'your photos'}.</p>
          <p className="text-text-secondary">
            Is the drive or NAS connected? Preparation is paused at {prep}%. Nothing done so far is lost, and photos already read stay visible.<Proposed />
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={onRetrySource}>Retry</Button>
            <Button size="sm">Choose another location…</Button>
          </div>
        </div>
      ) : stepFailed ? (
        <div role="status" className="rounded-base border border-error/25 bg-error/[0.06] p-3 text-sm space-y-2">
          <p className="font-medium text-text">Grouping near-duplicates failed: the similarity index could not be written (disk full).</p>
          <p className="text-text-secondary">
            Everything before it is ready: your photos, their previews and bursts. Setting aside, describing and scoring can go ahead.<Proposed />
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="primary" onClick={onRetryStep}>Retry this step</Button>
            <Button size="sm" variant="ghost">See the log</Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">
          {PREP_STAGES[at]} · {prep}%. {prep >= 25 ? 'Your photos are in Images; previews fill in as they are made.' : 'Your photos appear in Images when this step finishes.'}
        </p>
      )}
    </div>
  )
}

/** The status card at the top of the first result while it is still filling in. */
function LiveRun({
  total,
  ready,
  checked,
  caps,
  cullDl,
  prepPanel,
}: {
  total: number
  ready: number
  checked: number
  caps: Record<CapabilityId, boolean>
  cullDl: number
  prepPanel: ReactNode
}) {
  const waitingForCull = caps.cull && cullDl < 100
  const Line = ({ ok, children }: { ok: boolean; children: ReactNode }) => (
    <li className="flex gap-2">
      <span className={ok ? 'text-success' : 'text-text-tertiary'}>{ok ? '✓' : '●'}</span>
      <span className="text-text">{children}</span>
    </li>
  )
  return (
    <Card className="mb-8">
      <h3 className="text-card-title text-text">Filling in</h3>
      <p className="mt-1 text-sm text-text-secondary">
        Fixer works on these photos as they are ready. You can leave this page; Insights shows the same progress.<Proposed />
      </p>
      <ul className="mt-3 space-y-1.5 text-sm">
        <Line ok={ready >= total}>Your photos: {ready.toLocaleString('en-US')} of {total.toLocaleString('en-US')} prepared</Line>
        {caps.cull && (
          <Line ok={!waitingForCull}>
            {waitingForCull
              ? `Waiting for the culling model (${cullDl}%). Nothing else runs on a photo before it has been through culling.`
              : 'Culling model ready on this Mac'}
          </Line>
        )}
        <Line ok={checked >= total}>
          Checked {checked.toLocaleString('en-US')} of {total.toLocaleString('en-US')}
          {caps.cull && ' · describing and scoring run only on photos kept by culling'}
        </Line>
      </ul>
      <div className="mt-4">
        <ProgressBar value={Math.round((checked / total) * 100)} label="First result" />
      </div>
      <div className="mt-4 border-t border-border pt-3">
        <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-2">The whole archive</div>
        {prepPanel}
      </div>
    </Card>
  )
}

function AiRow({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="rounded-card border border-border p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-text">{title}</div>
        <div className="text-sm text-text-secondary">{subtitle}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function ModelAssign({
  title,
  options,
  value,
  onChange,
  thumb,
}: {
  title: string
  options: typeof MODEL_OPTIONS
  value: Assignment
  onChange: (v: Assignment) => void
  thumb: string | null
}) {
  const opt = MODEL_OPTIONS.find((o) => o.id === value.modelId)
  const online = opt?.where === 'online'
  const canTest = !!opt && (!online || value.consent)
  return (
    <div className="rounded-card border border-border p-4 space-y-3">
      <div className="text-sm font-semibold text-text">{title}</div>
      <select
        value={value.modelId ?? ''}
        onChange={(e) => onChange({ modelId: e.target.value || null, test: 'idle', consent: false })}
        className="w-full rounded-base border border-border bg-bg px-3 py-2 text-sm text-text"
      >
        <option value="">Choose a model…</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label} — {o.provider}</option>
        ))}
      </select>
      {online && (
        <label className="flex items-start gap-2 text-sm text-text-secondary">
          <input type="checkbox" className="mt-1" checked={value.consent} onChange={(e) => onChange({ ...value, consent: e.target.checked, test: 'idle' })} />
          <span>I agree that my photos are sent to OpenRouter to {title.toLowerCase().startsWith('describe') ? 'describe' : 'score'} them. You can see and withdraw this in AI helpers.<Proposed /></span>
        </label>
      )}
      {opt && (
        <div className="flex items-start gap-3">
          <Button
            size="sm"
            disabled={!canTest || value.test === 'testing'}
            onClick={() => {
              onChange({ ...value, test: 'testing' })
              setTimeout(() => onChange({ ...value, test: opt.answer ? 'ok' : 'fail' }), 1200)
            }}
          >
            {value.test === 'testing' ? 'Sending a photo…' : 'Test with one of your photos'}
          </Button>
          <span className="text-xs text-text-tertiary pt-1.5">Sends one photo and checks the answer describes it.<Proposed /></span>
        </div>
      )}
      {value.test === 'ok' && opt?.answer && (
        <div className="flex gap-3 rounded-base border border-success/25 bg-success/[0.06] p-3">
          {thumb && <img src={thumb} alt="" className="h-14 w-20 flex-none rounded object-cover" />}
          <div className="text-sm">
            <div className="font-medium text-text">It answered. Saved.</div>
            <div className="text-text-secondary">“{opt.answer}”</div>
          </div>
        </div>
      )}
      {value.test === 'fail' && opt?.failure && (
        <div className="rounded-base border border-error/25 bg-error/[0.06] p-3 text-sm">
          <div className="font-medium text-text">Not saved · problem with: {opt.failure.layer}</div>
          <div className="text-text-secondary">{opt.failure.detail} Choose another model.</div>
        </div>
      )}
    </div>
  )
}

function ProfileEditor({ rule, setRule }: { rule: { failsAtMost: number; strongAtLeast: number }; setRule: (r: { failsAtMost: number; strongAtLeast: number }) => void }) {
  const [open, setOpen] = useState<string | null>('point-of-tension')
  const names = Object.fromEntries(PROFILE.dimensions.map((d) => [d.slug, d.name]))
  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-text">Culling profile · {PROFILE.name}</h3>
          <p className="text-sm text-text-tertiary">The culling model answers each question on a {PROFILE.levels}-level scale.</p>
        </div>
        <Badge variant="success">Active</Badge>
      </div>
      <div className="mt-3 rounded-base border border-border bg-surface px-3.5 py-2.5 text-sm text-text">
        Set aside a photo when <b>{PROFILE.filterDimensions.map((s) => names[s]).join(' and ')}</b> are both{' '}
        <select value={rule.failsAtMost} onChange={(e) => setRule({ ...rule, failsAtMost: Number(e.target.value) })} className="rounded border border-border bg-bg px-1.5 py-0.5">
          {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
        </select>{' '}
        or lower.
      </div>
      <div className="mt-3 divide-y divide-border">
        {PROFILE.dimensions.map((d) => (
          <div key={d.slug} className="py-2.5">
            <button className="w-full text-left" onClick={() => setOpen(open === d.slug ? null : d.slug)}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-text">{d.name}</span>
                <span className="text-xs text-accent">{open === d.slug ? 'Hide levels' : 'Levels'}</span>
              </div>
              <p className="text-sm text-text-secondary">{d.question}</p>
            </button>
            {open === d.slug && (
              <ol className="mt-2 space-y-1">
                {(PROFILE.levelText[d.slug] ?? PROFILE.levelText['point-of-tension']).map((t, i) => {
                  const lvl = i + 1
                  const band = lvl <= rule.failsAtMost ? 'fail' : lvl >= rule.strongAtLeast ? 'strong' : 'mid'
                  return (
                    <li
                      key={i}
                      className={`flex gap-2 rounded-base px-2 py-1 text-xs ${band === 'fail' ? 'bg-error/[0.06] text-text' : band === 'strong' ? 'bg-success/[0.06] text-text' : 'text-text-secondary'}`}
                    >
                      <span className="w-4 shrink-0 font-semibold tabular-nums">{lvl}</span>
                      <span className="flex-1">{t}</span>
                      {band !== 'mid' && <span className="shrink-0 font-medium">{band === 'fail' ? 'fails' : 'strong'}</span>}
                    </li>
                  )
                })}
              </ol>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-text-tertiary">Questions, levels and the rule are all editable here; a 10-level set is also available.</p>
    </Card>
  )
}

function ReviewRow({ label, value, onChange, changed }: { label: string; value: string; onChange?: () => void; changed?: boolean }) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5">
      <dt className="w-28 shrink-0 text-text-tertiary">{label}</dt>
      <dd className="flex-1 text-text">
        {value}
        {changed && <span className="ml-2"><Badge variant="accent">Changed</Badge></span>}
      </dd>
      {onChange && <button className="shrink-0 text-sm font-medium text-accent hover:underline" onClick={onChange}>Change</button>}
    </div>
  )
}

function modelLabel(id: string | null) {
  const o = MODEL_OPTIONS.find((m) => m.id === id)
  return o ? `${o.label} (${o.where === 'mac' ? 'this Mac' : 'online'})` : 'not chosen'
}

function estimate(count: number, caps: Record<CapabilityId, boolean>) {
  // Describing and scoring only run on photos kept by culling (~15%).
  const keptShare = caps.cull ? 0.15 : 1
  const mins =
    (caps.cull ? (count / 1000) * 6 : 0) +
    (caps.describe ? (count * keptShare / 1000) * 40 : 0) +
    (caps.score ? (count * keptShare / 1000) * 55 : 0)
  const m = Math.max(1, Math.round(mins))
  return m < 60 ? `${m} minutes on this Mac` : `${Math.round(m / 60)} hours on this Mac`
}

/* ---------- Results page ---------- */

function Results({
  state,
  dispatch,
  scopeLabel,
  scopeCount,
  caps,
  forecastLevel,
  onHome,
  title,
  setupNotice = true,
  live,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  scopeLabel: string
  scopeCount: number
  caps: Record<CapabilityId, boolean>
  forecastLevel: number
  onHome: () => void
  title?: string
  setupNotice?: boolean
  /** While the first run is still filling in: its status card. */
  live?: ReactNode
}) {
  const [tab, setTab] = useState<DecisionFilter>('all')
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [writeOpen, setWriteOpen] = useState(false)
  const visible = useMemo(() => filterPhotos(state, tab), [state, tab])
  const idx = visible.findIndex((p) => p.key === openKey)
  const openPhoto = state.photos.find((p) => p.key === openKey)

  // Scale the sample grid's decisions to the run's scope.
  const sample = state.photos.length || 1
  const n = (pred: (d: string) => boolean) => Math.round((Object.values(state.decisions).filter(pred).length / sample) * scopeCount)
  const kept = n((d) => d === 'kept' || d === 'kept-by-you')
  const setAside = n((d) => d === 'set-aside')
  const byProfile = Math.round(setAside * 0.2)
  const best = [...state.photos].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 5)

  const Num = ({ value, onClick }: { value: number; onClick: () => void }) => (
    <button onClick={onClick} className="font-semibold text-accent hover:underline tabular-nums">{value.toLocaleString('en-US')}</button>
  )

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={NAV} active="images" onNav={(id) => id === 'insights' && onHome()} />
      {live ? (
        <TopNotice>Setup is finished. Your first result fills in below as photos are ready.<Proposed /></TopNotice>
      ) : setupNotice ? (
        <TopNotice action={<Button size="sm" onClick={onHome}>Done</Button>}>
          Setup is finished. From now on, Insights is your starting point.<Proposed />
        </TopNotice>
      ) : (
        <TopNotice action={<Button size="sm" onClick={onHome}>Back to Insights</Button>}>
          Street 4 is done. Keep anything you disagree with, then carry it to Lightroom when you are ready.
        </TopNotice>
      )}
      <PageMain>
        <PageTitle
          title={title ?? `${scopeLabel}: first result`}
          subtitle={live ? <>In progress · {scopeCount.toLocaleString('en-US')} photos checked so far<Proposed /></> : <>Finished just now · {scopeCount.toLocaleString('en-US')} photos<Proposed /></>}
          actions={live ? undefined : <Button size="sm" onClick={() => setWriteOpen(true)}>Carry to Lightroom…</Button>}
        />
        {live}

        <Card className="mb-8">
          <div className="grid gap-6 md:grid-cols-[1fr_auto]">
            <div className="space-y-2 text-text-secondary">
              <p>
                Fixer checked <b className="text-text">{scopeCount.toLocaleString('en-US')}</b> photos. It kept <Num value={kept} onClick={() => setTab('kept')} /> and set aside{' '}
                <Num value={setAside} onClick={() => setTab('set-aside')} />.
              </p>
              {caps.cull && (
                <ul className="list-disc pl-5 text-sm space-y-0.5">
                  <li><Num value={setAside - byProfile} onClick={() => setTab('set-aside')} /> by the Forecast: not likely to reach {forecastLevel} on any perspective.</li>
                  <li><Num value={byProfile} onClick={() => setTab('set-aside')} /> by the culling profile: no point of tension and no connotation.</li>
                </ul>
              )}
              {(caps.describe || caps.score) && (
                <p className="text-sm">
                  {caps.describe && <>Described <Num value={kept} onClick={() => setTab('kept')} />. </>}
                  {caps.score && <>Scored <Num value={kept} onClick={() => setTab('kept')} /> through your perspectives.</>}
                </p>
              )}
              <p className="text-sm text-text-tertiary">Disagree with a decision? Open the photo, read why, and press Keep.</p>
            </div>
            {caps.score && (
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary mb-2">Best by your perspectives</div>
                <div className="flex gap-2">
                  {best.map((p) => (
                    <button key={p.key} onClick={() => setOpenKey(p.key)} className="h-16 w-24 overflow-hidden rounded-base bg-surface">
                      {p.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Card>

        <TabNav
          tabs={[
            { id: 'all', label: 'All' },
            { id: 'kept', label: 'Kept' },
            { id: 'set-aside', label: 'Set aside' },
          ]}
          activeTab={tab}
          onTabChange={(t) => setTab(t as DecisionFilter)}
        />
        <div className="mt-6">
          <PhotoGrid state={state} photos={visible} onOpen={setOpenKey} />
        </div>

        {!live && <Card className="mt-10">
          <h3 className="font-semibold text-text">Next</h3>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm text-text-secondary">
            <span>
              Run the same on the other {(ARCHIVE_COUNT - scopeCount).toLocaleString('en-US')} photos of your archive · about {estimate(ARCHIVE_COUNT - scopeCount, caps)}.
            </span>
            <Button size="sm">Review and start…</Button>
          </div>
        </Card>}
      </PageMain>

      {openPhoto && (
        <PhotoDetailModal
          state={state}
          photo={openPhoto}
          dispatch={dispatch}
          onClose={() => setOpenKey(null)}
          onPrev={idx > 0 ? () => setOpenKey(visible[idx - 1].key) : undefined}
          onNext={idx >= 0 && idx < visible.length - 1 ? () => setOpenKey(visible[idx + 1].key) : undefined}
          onWhy={() => setOpenKey(null)}
        />
      )}
      {writeOpen && <WritebackDialog state={state} count={setAside} dispatch={dispatch} onClose={() => setWriteOpen(false)} />}
    </div>
  )
}

/* ---------- Home: what Fixer shows once setup is done ---------- */

type HomeStage = 'first' | 'running' | 'complete'

function Home({
  state,
  dispatch,
  scopeLabel,
  scopeCount,
  caps,
  stage,
  setStage,
  onOpenResult,
  onNewShoot,
  shootDone,
  onOpenShoot,
  models,
  criteria,
  kind,
  onReopen,
  onEditCriteria,
}: {
  state: ProtoState
  dispatch: Dispatch<Action>
  scopeLabel: string
  scopeCount: number
  caps: Record<CapabilityId, boolean>
  forecastLevel: number
  stage: HomeStage
  setStage: (s: HomeStage) => void
  onOpenResult: () => void
  onNewShoot: () => void
  shootDone: boolean
  onOpenShoot: () => void
  models: { describe: string; score: string }
  criteria: string
  kind: 'folder' | 'Lightroom catalog'
  /** Reopens setup at a step (2 = capabilities, 3 = AI), with current choices filled in. */
  onReopen: (step: 2 | 3) => void
  onEditCriteria: () => void
}) {
  const [reviewOpen, setReviewOpen] = useState(false)
  const [writeOpen, setWriteOpen] = useState(false)
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const rest = ARCHIVE_COUNT - scopeCount
  const thumbs = state.photos.slice(0, 6)
  const best = [...state.photos].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 8)
  const openPhoto = state.photos.find((p) => p.key === openKey)
  const where = kind === 'folder' ? 'the files' : 'Lightroom'

  useEffect(() => {
    if (stage !== 'running') return
    if (progress >= 100) {
      setStage('complete')
      return
    }
    const t = setTimeout(() => setProgress((p) => Math.min(100, p + 10)), 600)
    return () => clearTimeout(t)
  }, [stage, progress, setStage])

  const Thumbs = ({ list }: { list: ProtoPhoto[] }) => (
    <div className="flex gap-2 overflow-hidden">
      {list.map((p) => (
        <button key={p.key} onClick={() => setOpenKey(p.key)} className="h-20 w-28 flex-none overflow-hidden rounded-base bg-surface">
          {p.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}
        </button>
      ))}
    </div>
  )

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={NAV} active="insights" onNav={(id) => id === 'images' && onOpenResult()} />
      <PageMain>
        <PageTitle
          title="Insights"
          subtitle={`${kind === 'folder' ? 'Folder' : 'Lightroom catalog'} · ${ARCHIVE_COUNT.toLocaleString('en-US')} photos · prepared`}
        />
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <div className="space-y-6">
            {stage === 'complete' && !shootDone && (
              <Card>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-card-title text-text">412 new photos</h3>
                    <p className="text-sm text-text-secondary">Found when Fixer synced your {kind === 'folder' ? 'folder' : 'catalog'} · 24 Oct 2026 · Street 4</p>
                  </div>
                  <Badge variant="accent">New</Badge>
                </div>
                <div className="mt-3"><Thumbs list={thumbs} /></div>
                <div className="mt-4 flex items-center gap-3">
                  <Button variant="primary" size="sm" onClick={onNewShoot}>Review and start…</Button>
                  <span className="text-xs text-text-tertiary">Same choices as last time; change anything before starting.<Proposed /></span>
                </div>
              </Card>
            )}

            {stage === 'complete' && caps.score && (
              <Card>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-card-title text-text">Worth showing</h3>
                    <p className="text-sm text-text-secondary">Strong photos you haven’t posted, by your perspectives.</p>
                  </div>
                  <button className="text-sm font-medium text-accent hover:underline">See all</button>
                </div>
                <div className="mt-3"><Thumbs list={best} /></div>
                <p className="mt-3 text-sm text-text-secondary">
                  Your style: <span className="text-text">Interpretive &amp; Human Charge and Framing are your strongest perspectives.</span>{' '}
                  <button className="font-medium text-accent hover:underline">Open</button>
                </p>
              </Card>
            )}

            <Card>
              <h3 className="text-card-title text-text">{stage === 'complete' ? 'Results' : 'Your first result'}</h3>
              <div className="mt-3 divide-y divide-border">
                {shootDone && (
                  <ResultRow title="Street 4" meta="Finished just now · 412 photos · 63 kept · 349 set aside" onOpen={onOpenShoot} />
                )}
                {stage === 'complete' && (
                  <ResultRow
                    title="The rest of your archive"
                    meta={`Finished today · ${rest.toLocaleString('en-US')} photos · 4,512 kept · 26,311 set aside`}
                    onOpen={onOpenResult}
                  />
                )}
                <ResultRow title={scopeLabel} meta={`Finished ${stage === 'complete' ? '1 Dec' : 'just now'} · ${scopeCount} photos · 61 kept · 351 set aside`} onOpen={onOpenResult} thumbs={stage !== 'complete' ? <Thumbs list={thumbs} /> : undefined} />
              </div>
            </Card>

            {stage !== 'complete' && (
              <Card>
                <h3 className="text-card-title text-text">The rest of your archive</h3>
                {stage === 'first' ? (
                  <>
                    <p className="mt-1 text-sm text-text-secondary">
                      {rest.toLocaleString('en-US')} photos not checked yet. Running the same on them takes {estimate(rest, caps)}. You can keep using Fixer meanwhile, and stop at any point.
                    </p>
                    <div className="mt-4"><Button variant="primary" size="sm" onClick={() => setReviewOpen(true)}>Review and start…</Button></div>
                  </>
                ) : (
                  <>
                    <ProgressBar value={progress} label={`Setting aside, describing and scoring · ${Math.round((rest * progress) / 100).toLocaleString('en-US')} of ${rest.toLocaleString('en-US')}`} />
                    <p className="mt-2 text-xs text-text-tertiary">Results appear here as each batch finishes. (The prototype speeds this up.)</p>
                  </>
                )}
              </Card>
            )}
          </div>

          <div className="space-y-6">
            <Card padding="none">
              <div className="p-4 pb-2 flex items-center justify-between">
                <h3 className="font-semibold text-text">AI helpers</h3>
                <button className="text-sm font-medium text-accent hover:underline" onClick={() => onReopen(3)}>Change…</button>
              </div>
              <div className="divide-y divide-border text-sm">
                {caps.cull && <HelperLine task="Set aside" model="laya-base · this Mac · CC BY-NC-SA 4.0" />}
                {caps.describe && <HelperLine task="Describe" model={models.describe} />}
                {caps.score && <HelperLine task="Score" model={models.score} />}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-text">Criteria</h3>
                <button className="text-sm font-medium text-accent hover:underline" onClick={onEditCriteria}>Edit</button>
              </div>
              <p className="mt-1 text-sm text-text-secondary">{criteria}</p>
              <p className="mt-1 text-xs text-text-tertiary">{STARTING_CRITERIA}</p>
            </Card>

            <Card>
              <h3 className="font-semibold text-text">{kind === 'folder' ? 'Marks in the files' : 'Lightroom marks'}</h3>
              {state.writeback === 'allowed' ? (
                <p className="mt-1 text-sm text-text-secondary">Written for {scopeLabel}. Each photo shows what Fixer wrote, with Undo.</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-text-secondary">Nothing written yet.</p>
                  <div className="mt-3"><Button size="sm" onClick={() => setWriteOpen(true)}>Carry {scopeLabel} to {where}…</Button></div>
                </>
              )}
            </Card>

            <p className="text-sm text-text-tertiary">
              <button className="font-medium text-accent hover:underline" onClick={() => onReopen(2)}>Reopen setup</button> to change your archive or what Fixer does.<Proposed />
            </p>
          </div>
        </div>
      </PageMain>

      {reviewOpen && (
        <Dialog
          title="Review and start"
          onClose={() => setReviewOpen(false)}
          actions={
            <>
              <Button size="sm" variant="ghost" onClick={() => setReviewOpen(false)}>Cancel</Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setReviewOpen(false)
                  setProgress(0)
                  setStage('running')
                }}
              >
                Start
              </Button>
            </>
          }
        >
          <dl className="rounded-card border border-border divide-y divide-border">
            <ReviewRow label="Photos" value={`The rest of your archive · ${rest.toLocaleString('en-US')}`} onChange={() => {}} />
            <ReviewRow label="Fixer will" value={CAPABILITIES.filter((c) => caps[c.id]).map((c) => c.title).join(' → ')} onChange={() => {}} />
            <ReviewRow label="Criteria" value={criteria} onChange={() => {}} />
            <ReviewRow label="Takes about" value={estimate(rest, caps)} />
            <ReviewRow label="Reused" value={`${scopeCount} photos already checked under these criteria`} />
          </dl>
        </Dialog>
      )}
      {writeOpen && <WritebackDialog state={state} count={351} dispatch={dispatch} onClose={() => setWriteOpen(false)} />}
      {openPhoto && (
        <PhotoDetailModal state={state} photo={openPhoto} dispatch={dispatch} onClose={() => setOpenKey(null)} onWhy={() => setOpenKey(null)} />
      )}
    </div>
  )
}

function ResultRow({ title, meta, onOpen, thumbs }: { title: string; meta: string; onOpen: () => void; thumbs?: ReactNode }) {
  return (
    <div className="py-3 space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-sm font-semibold text-text">{title}</div>
          <div className="text-sm text-text-tertiary">{meta}</div>
        </div>
        <Button size="sm" onClick={onOpen}>Open result</Button>
      </div>
      {thumbs}
    </div>
  )
}

function HelperLine({ task, model }: { task: string; model: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <div className="min-w-0">
        <div className="text-text">{task}</div>
        <div className="text-xs text-text-tertiary truncate">{model} · answered its last test</div>
      </div>
      <Badge variant="success">Ready</Badge>
    </div>
  )
}

/* ---------- Journey B: cull a new shoot ---------- */

type ShootRun = 'review' | 'running' | 'paused' | 'done'

function NewShoot({
  state,
  caps,
  setCaps,
  models,
  forecastLevel,
  setForecastLevel,
  rule,
  setRule,
  lenses,
  onHome,
  onDone,
}: {
  state: ProtoState
  caps: Record<CapabilityId, boolean>
  setCaps: (c: Record<CapabilityId, boolean>) => void
  models: { describe: string; score: string }
  forecastLevel: number
  setForecastLevel: (n: number) => void
  rule: { failsAtMost: number; strongAtLeast: number }
  setRule: (r: { failsAtMost: number; strongAtLeast: number }) => void
  lenses: { name: string; active: boolean; description: string }[]
  onHome: () => void
  onDone: () => void
}) {
  const COUNT = 412
  const [editing, setEditing] = useState<'caps' | 'ai' | 'criteria' | 'photos' | null>(null)
  const [run, setRun] = useState<ShootRun>('review')
  const [progress, setProgress] = useState(0)
  const [failedOnce, setFailedOnce] = useState(false)
  const [runModel, setRunModel] = useState<string>(models.describe)
  const chosen = CAPABILITIES.filter((c) => caps[c.id])

  // The run pauses once part-way, to show what an AI failure looks like.
  useEffect(() => {
    if (run !== 'running') return
    if (progress >= 100) {
      setRun('done')
      onDone()
      return
    }
    if (progress >= 55 && !failedOnce) {
      setFailedOnce(true)
      setRun('paused')
      return
    }
    const t = setTimeout(() => setProgress((p) => Math.min(100, p + 11)), 600)
    return () => clearTimeout(t)
  }, [run, progress, failedOnce, onDone])

  const done = Math.round((COUNT * progress) / 100)

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={NAV} active="insights" onNav={(id) => id === 'insights' && onHome()} />
      <PageMain>
        <PageTitle
          title="Street 4"
          subtitle={<>412 new photos · found when Fixer synced your catalog · 24 Oct 2026<Proposed /></>}
          actions={<Button size="sm" variant="ghost" onClick={onHome}>‹ Insights</Button>}
        />
        <div className="mb-6 flex gap-2 overflow-hidden">
          {state.photos.slice(0, 10).map((p) => (
            <div key={p.key} className="h-20 w-28 flex-none overflow-hidden rounded-base bg-surface">
              {p.thumb && <img src={p.thumb} alt={p.filename} className="h-full w-full object-cover" />}
            </div>
          ))}
        </div>

        <div className="max-w-3xl space-y-4">
          {run === 'review' && (
            <Card>
              <h3 className="text-card-title text-text">Review and start</h3>
              <p className="mt-1 text-sm text-text-secondary">The same choices as last time, with this shoot as the photos. Change anything before you start.<Proposed /></p>
              <dl className="mt-4 rounded-card border border-border divide-y divide-border text-sm">
                <ReviewRow label="Photos" value={`Street 4 · ${COUNT}`} onChange={() => setEditing(editing === 'photos' ? null : 'photos')} />
                {editing === 'photos' && (
                  <div className="px-4 py-3 text-sm text-text-secondary space-y-2">
                    <label className="flex items-center gap-2"><input type="radio" defaultChecked name="shoot-scope" /> Only Street 4 (412)</label>
                    <label className="flex items-center gap-2"><input type="radio" name="shoot-scope" /> Street 4 and anything else not checked yet (412)</label>
                  </div>
                )}
                <ReviewRow label="Fixer will" value={chosen.map((c) => c.title).join(' → ')} onChange={() => setEditing(editing === 'caps' ? null : 'caps')} />
                {editing === 'caps' && (
                  <div className="px-4 py-3 space-y-2">
                    {CAPABILITIES.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm text-text">
                        <input type="checkbox" checked={caps[c.id]} onChange={(e) => setCaps({ ...caps, [c.id]: e.target.checked })} /> {c.title}
                      </label>
                    ))}
                  </div>
                )}
                <ReviewRow
                  label="AI"
                  value={[caps.cull && 'culling model on this Mac', caps.describe && `describe: ${models.describe}`, caps.score && `score: ${models.score}`].filter(Boolean).join(' · ')}
                  onChange={() => setEditing(editing === 'ai' ? null : 'ai')}
                />
                {editing === 'ai' && (
                  <div className="px-4 py-3 text-sm text-text-secondary">
                    Each capability keeps the model it answered its last test with. Change one here for this run only, or in AI helpers for every run.
                  </div>
                )}
                <ReviewRow
                  label="Criteria"
                  value={`${PROFILE.name} v1 · Forecast ${forecastLevel}+ · ${lenses.filter((l) => l.active).map((l) => l.name).join(', ')}`}
                  onChange={() => setEditing(editing === 'criteria' ? null : 'criteria')}
                />
                {editing === 'criteria' && (
                  <div className="px-4 py-3 space-y-3">
                    <ProfileEditor rule={rule} setRule={setRule} />
                    <div className="flex items-center gap-3 text-sm text-text-secondary">
                      Forecast: keep photos likely to reach
                      <select value={forecastLevel} onChange={(e) => setForecastLevel(Number(e.target.value))} className="rounded-base border border-border bg-bg px-3 py-1.5 text-text">
                        {[5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}+</option>)}
                      </select>
                    </div>
                    <p className="text-xs text-text-tertiary">A change here is saved to your criteria; photos already decided keep their decision and show they were made under the older version.<Proposed /></p>
                  </div>
                )}
                <ReviewRow label="Takes about" value={estimate(COUNT, caps)} />
                <ReviewRow label="Lightroom" value="Nothing is written. You decide on the result." />
              </dl>
              <div className="mt-4">
                <Button variant="primary" onClick={() => setRun('running')}>Start</Button>
              </div>
            </Card>
          )}

          {(run === 'running' || run === 'paused') && (
            <Card>
              <h3 className="text-card-title text-text">Working on Street 4</h3>
              <ProgressBar value={progress} label={`${done} of ${COUNT} photos`} />
              <p className="mt-2 text-xs text-text-tertiary">You can leave this page; the card on Insights shows the same progress.</p>
            </Card>
          )}

          {run === 'paused' && (
            <div role="status" className="rounded-card border border-error/25 bg-error/[0.06] p-4 space-y-3">
              <div>
                <p className="font-semibold text-text">Paused at {done} of {COUNT} · Describe</p>
                <p className="text-sm text-text-secondary">
                  Problem with: <b className="text-text">Local model</b>. Ollama isn’t answering on this Mac; it may have been closed.
                </p>
                <p className="mt-1 text-sm text-text-secondary">The {done} photos already done are kept. The {COUNT - done} still to do wait here.<Proposed /></p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="primary" onClick={() => setRun('running')}>Retry</Button>
                <span className="text-sm text-text-secondary">or switch model for this run:</span>
                <select value={runModel} onChange={(e) => setRunModel(e.target.value)} className="rounded-base border border-border bg-bg px-3 py-1.5 text-sm text-text">
                  <option>{models.describe}</option>
                  <option>moonshotai/kimi-vl (online, asks for consent)</option>
                </select>
                <Button size="sm" onClick={() => setRun('running')}>Continue with it</Button>
              </div>
              <p className="text-xs text-text-tertiary">For an online service that hit its limit, a third option waits and retries when the limit resets.</p>
            </div>
          )}
        </div>
      </PageMain>
    </div>
  )
}
