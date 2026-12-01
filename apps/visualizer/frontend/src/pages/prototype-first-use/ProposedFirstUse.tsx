// PROTOTYPE — throwaway. Proposed first use: the welcome screen's step cards,
// extended to the agreed journey — archive (prepared in the background) →
// capabilities → AI per capability, tested with a real photo → criteria in
// full → which photos → review and start → results page.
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

export type JumpTo = 'start' | 'home-first' | 'home-complete' | 'shoot'

export function ProposedFirstUse({
  photos,
  lenses,
  jumpTo = 'start',
}: {
  photos: ProtoPhoto[]
  lenses: { name: string; active: boolean; description: string }[]
  jumpTo?: JumpTo
}) {
  const done = jumpTo !== 'start'
  const [state, dispatch] = useReducer(reducer, photos, baseState)
  const [step, setStep] = useState<Step>(1)
  const [kind, setKind] = useState<'folder' | 'Lightroom catalog' | null>(done ? 'Lightroom catalog' : null)
  const [prep, setPrep] = useState(done ? 100 : 0)
  const [caps, setCaps] = useState<Record<CapabilityId, boolean>>({ cull: true, describe: true, score: true, rediscover: true })
  const [power, setPower] = useState<'mac' | 'key' | 'full' | null>(null)
  const [cullModel, setCullModel] = useState<'idle' | 'downloading' | 'ready'>(done ? 'ready' : 'idle')
  const [assign, setAssign] = useState<Record<'describe' | 'score', Assignment>>({
    describe: { modelId: done ? 'ollama-qwen' : null, test: done ? 'ok' : 'idle', consent: false },
    score: { modelId: done ? 'ollama-qwen' : null, test: done ? 'ok' : 'idle', consent: false },
  })
  const [lensState, setLensState] = useState(lenses)
  const [forecastLevel, setForecastLevel] = useState(8)
  const [rule, setRule] = useState({ failsAtMost: PROFILE.failsAtMost, strongAtLeast: PROFILE.strongAtLeast })
  const [scope, setScope] = useState('street3')
  const [run, setRun] = useState<'none' | 'running' | 'done'>(done ? 'done' : 'none')
  const [screen, setScreen] = useState<'results' | 'home' | 'shoot' | 'shoot-results'>(jumpTo === 'shoot' ? 'shoot' : done ? 'home' : 'results')
  const [shootDone, setShootDone] = useState(false)
  const [homeStage, setHomeStage] = useState<HomeStage>(jumpTo === 'home-complete' || jumpTo === 'shoot' ? 'complete' : 'first')
  const [runProgress, setRunProgress] = useState(0)

  // Preparation runs in the background from the moment the archive is chosen.
  useEffect(() => {
    if (!kind || prep >= 100) return
    const t = setTimeout(() => setPrep((p) => Math.min(100, p + 7)), 900)
    return () => clearTimeout(t)
  }, [kind, prep])

  useEffect(() => {
    if (run !== 'running') return
    if (runProgress >= 100) {
      setRun('done')
      return
    }
    const t = setTimeout(() => setRunProgress((p) => Math.min(100, p + 20)), 700)
    return () => clearTimeout(t)
  }, [run, runProgress])

  const chosen = CAPABILITIES.filter((c) => caps[c.id])
  const needsVision = caps.describe || caps.score
  const scopeObj = SCOPES.find((s) => s.id === scope)!

  const aiReady =
    (!caps.cull || cullModel === 'ready') &&
    (!caps.describe || assign.describe.test === 'ok') &&
    (!caps.score || assign.score.test === 'ok')

  const status = (s: Step): StepStatus => (s === step ? 'active' : s < step ? 'done' : 'locked')

  if (run === 'done') {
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
      />
    )
  }

  return (
    <div className="min-h-screen bg-bg">
      <AppHeader items={NAV} active="insights" onNav={() => {}} />
      <PageMain>
        <div className="mx-auto mt-6 max-w-2xl text-center">
          <h1 className="text-[32px] font-bold tracking-tight text-text mb-2">Welcome to Fixer</h1>
          <p className="text-text-secondary">
            Fixer goes through your archive with criteria you can read and edit. It sets aside frames not worth your
            time, describes and scores the rest through perspectives you choose, and brings back strong work you’ve
            overlooked. Nothing changes in Lightroom unless you allow it.
          </p>

          <div className="mt-8 space-y-3 text-left">
            {/* 1 — Archive */}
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
                      <p className="mt-1 text-sm text-text">{kind === 'folder' ? '/Volumes/Photos/Fotos' : '/Volumes/Photos/Lightroom/Lightroom Catalog.lrcat'}</p>
                      <p className="mt-1 text-sm text-text-tertiary">{ARCHIVE_COUNT.toLocaleString('en-US')} photos</p>
                    </div>
                    <PrepLine prep={prep} />
                  </>
                )
              }
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <ChoiceCard
                  title="A folder of photos"
                  body="Any folder on this Mac or a drive. Fixer looks in every folder inside and reads the pixels and EXIF."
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
                Fixer starts preparing your photos right away and keeps going while you set up the rest.<Proposed />
              </p>
            </StepCard>

            {/* 2 — Capabilities */}
            <StepCard
              n={2}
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
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-text">{c.title}</div>
                        <p className="text-sm text-text-secondary">{c.body}</p>
                        <p className="mt-1 text-xs text-text-tertiary">
                          Needs: {c.needs}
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
              n={3}
              status={status(3)}
              title="Connect the AI each one needs"
              onChange={() => setStep(3)}
              summary={
                <ul className="text-sm text-text-secondary space-y-0.5">
                  {caps.cull && <li>Set aside: Fixer’s culling model, on this Mac</li>}
                  {caps.describe && <li>Describe: {modelLabel(assign.describe.modelId)}</li>}
                  {caps.score && <li>Score: {modelLabel(assign.score.modelId)}</li>}
                </ul>
              }
            >
              {caps.cull && (
                <AiRow title="Set aside frames" subtitle="Fixer’s culling model answers your culling questions and the Forecast.">
                  {cullModel === 'ready' ? (
                    <Badge variant="success">Ready on this Mac</Badge>
                  ) : cullModel === 'downloading' ? (
                    <div className="w-48"><ProgressBar value={60} label="Downloading" /></div>
                  ) : (
                    <div className="flex flex-col items-end gap-1">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setCullModel('downloading')
                          setTimeout(() => setCullModel('ready'), 1800)
                        }}
                      >
                        Download
                      </Button>
                      <span className="text-xs text-text-tertiary">Size to be set<Proposed /></span>
                    </div>
                  )}
                </AiRow>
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
              {!aiReady && <p className="text-xs text-text-tertiary">Continue unlocks when every chosen capability has an AI that answered its test.</p>}
            </StepCard>

            {/* 4 — Criteria */}
            <StepCard
              n={4}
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
              <p className="text-sm text-text-secondary">
                These are Fixer’s starting criteria. They are not learned from you. Change anything now, or start with them and change them later.
              </p>
              {caps.cull && (
                <ProfileEditor rule={rule} setRule={setRule} />
              )}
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
              n={5}
              status={status(5)}
              title="Choose which photos to start with"
              onChange={() => setStep(5)}
              summary={<p className="text-sm text-text-secondary">{scopeObj.label} · {scopeObj.count.toLocaleString('en-US')} photos</p>}
            >
              <p className="text-sm text-text-secondary">Start small to see a result in minutes. The rest of your archive is offered afterwards, with what it will take.</p>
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
            <StepCard n={6} status={status(6)} title="Review and start">
              <dl className="rounded-card border border-border divide-y divide-border text-sm">
                <ReviewRow label="Photos" value={`${scopeObj.label} · ${scopeObj.count.toLocaleString('en-US')}`} onChange={() => setStep(5)} />
                <ReviewRow label="Fixer will" value={chosen.map((c) => c.title).join(' → ')} onChange={() => setStep(2)} />
                <ReviewRow
                  label="AI"
                  value={[caps.cull && 'culling model on this Mac', caps.describe && modelLabel(assign.describe.modelId), caps.score && modelLabel(assign.score.modelId)].filter(Boolean).join(' · ')}
                  onChange={() => setStep(3)}
                />
                <ReviewRow
                  label="Criteria"
                  value={`${caps.cull ? `${PROFILE.name} · Forecast ${forecastLevel}+ · ` : ''}${lensState.filter((l) => l.active).map((l) => l.name).join(', ')}`}
                  onChange={() => setStep(4)}
                />
                <ReviewRow label="Takes about" value={estimate(scopeObj.count, caps)} />
                <ReviewRow label={kind === 'folder' ? 'Files' : 'Lightroom'} value="Nothing is written. You decide after seeing the result." />
              </dl>
              {prep < 100 && (
                <p className="text-sm text-text-secondary">Fixer is still preparing your archive ({prep}%). The run starts on these photos as soon as they are ready.</p>
              )}
              {run === 'running' ? (
                <ProgressBar value={runProgress} label="Setting aside, describing and scoring" />
              ) : (
                <Button
                  variant="primary"
                  onClick={() => {
                    setRun('running')
                    setRunProgress(0)
                  }}
                >
                  Start
                </Button>
              )}
              <p className="text-xs text-text-tertiary">The numbers here are illustrative.</p>
            </StepCard>
          </div>
        </div>
      </PageMain>
    </div>
  )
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

function PrepLine({ prep }: { prep: number }) {
  const stages = ['Reading the folder', 'Building previews', 'Computing image embeddings', 'Detecting burst stacks', 'Grouping near-duplicates']
  const at = Math.min(stages.length - 1, Math.floor(prep / 20))
  if (prep >= 100) return <p className="text-sm text-success">Archive prepared. Bursts and near-duplicates are grouped.</p>
  return (
    <div className="space-y-1.5">
      <div className="h-1.5 overflow-hidden rounded-full bg-surface">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${prep}%` }} />
      </div>
      <p className="text-xs text-text-tertiary">
        {stages[at]} · {prep}%. You can browse Images meanwhile; it fills in after the first step.
      </p>
    </div>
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

function ReviewRow({ label, value, onChange }: { label: string; value: string; onChange?: () => void }) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5">
      <dt className="w-28 shrink-0 text-text-tertiary">{label}</dt>
      <dd className="flex-1 text-text">{value}</dd>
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
      {setupNotice ? (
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
          subtitle={<>Finished just now · {scopeCount.toLocaleString('en-US')} photos<Proposed /></>}
          actions={<Button size="sm" onClick={() => setWriteOpen(true)}>Carry to Lightroom…</Button>}
        />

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

        <Card className="mt-10">
          <h3 className="font-semibold text-text">Next</h3>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-sm text-text-secondary">
            <span>
              Run the same on the other {(ARCHIVE_COUNT - scopeCount).toLocaleString('en-US')} photos of your archive · about {estimate(ARCHIVE_COUNT - scopeCount, caps)}.
            </span>
            <Button size="sm">Review and start…</Button>
          </div>
        </Card>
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
                <button className="text-sm font-medium text-accent hover:underline">Open</button>
              </div>
              <div className="divide-y divide-border text-sm">
                {caps.cull && <HelperLine task="Set aside" model="Fixer’s culling model · this Mac" />}
                {caps.describe && <HelperLine task="Describe" model={models.describe} />}
                {caps.score && <HelperLine task="Score" model={models.score} />}
              </div>
            </Card>

            <Card>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-text">Criteria</h3>
                <button className="text-sm font-medium text-accent hover:underline">Edit</button>
              </div>
              <p className="mt-1 text-sm text-text-secondary">{criteria}</p>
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
              <button className="font-medium text-accent hover:underline">Reopen setup</button> to change your archive or what Fixer does.<Proposed />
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
