# Fixer: the integrated experience and its implementation phases

Answer to "Agree on an integrated UX proposal and implementation phases" (#600), part of #592.

It combines the agreed directions of #595 (what photographers understand and find), #596 (first use and a new shoot), #597 (first use during preparation), #598 (criteria and the move into execution), #599 (continuity from running work to results) and #605 (what works before the photographer brings models). It checks them against the 57-row coverage matrix of #593 (`research/fixer-current-experience`, `docs/research/fixer-current-experience.md`).

Everything here is **proposed** unless it says **current**. Code identifiers are unchanged. Visible language follows #595.

---

## 1. The experience in one page

### The product sentence

After first use, the photographer can say this from what they saw (#596):

> Fixer goes through my archive with criteria I can read and edit. It sets aside frames not worth my time, describes and scores the rest through perspectives I chose, and brings back strong work I've overlooked. It uses these AI models, which I connected. Nothing changes in Lightroom unless I allow it.

### Places

The prototypes still show today's header (Insights, Images, Identity, Processing). #595 named six goals to find (Photos, Criteria, AI helpers, Activity, Rediscover, Settings) and dropped Insights as a destination. #596 then made the Insights screen the starting point after setup. The recommended final set reconciles both:

| Header item | What it is | Replaces |
|---|---|---|
| **Home** | Starting point. During setup, the onboarding steps. After the first result: that result, the rest of the archive with an estimate, AI helpers and criteria at a glance. Once the archive is done: new photos found on sync, Worth showing, Your style, recent results. | Insights (welcome and dashboard) |
| **Photos** | Every photo list: the archive grid, decisions (Kept, Set aside, Not checked yet), bursts and near-duplicates, and each run's results. | Images, Processing → Culling, Images → Culling catalog, /stacks/confirm |
| **Criteria** | Culling profiles, Forecast and perspectives on one page, with versions. | Processing → Perspectives, the culling part of Processing → Settings |
| **Rediscover** | Worth showing (Advisor) and Your style (Mirror). | Identity |
| **Activity** (right side, as the running-work indicator: "1 running · Street 4, 55%") | Runs now and past runs, each leading to its results page. Archive preparation is a run here. | Processing → Job Queue, Processing → Catalog Cache (progress) |
| **AI helpers** (right side) | Each capability with its model, its last test, Test again and the failing layer. Providers and models in this app sit in its advanced part. | Processing → Providers |
| **Settings** (right side) | The app, the archive (switch, path, burst window, rebuild), and Lightroom marks (the authorization and its rules). | Settings, write-back part of Processing → Settings |

Processing disappears as a place once its last tab has moved. Review and start and the results page are screens, not places: they open from wherever work is asked for or followed.

"Home" rather than "Insights" is a naming recommendation: the screen #596 accepted is a starting point, not the KPI dashboard #595 retired. The behaviour is the accepted one either way.

### Two journeys

**First use** (#596, #597, #605):

1. Choose the archive, a folder or a Lightroom catalog. Preparation starts in the background and survives quitting.
2. What Fixer does: capabilities chosen one by one (set aside frames, describe, score through perspectives, rediscover), each with what it needs, its time, and a fixed example of its result.
3. AI per chosen capability. Set aside frames: an optional, sized download of laya-base with its licence, prepared on this Mac. Describe and score: "On this Mac / With your own key / Full setup", then a model tested with one of the photographer's photos, with consent for online providers.
4. Criteria in full, with the line "Starting criteria from Fixer, not learned from you. Edit them anytime; changes apply from the next run."
5. A starting scope: a folder, a recent shoot or a date range.
6. Review and start.
7. The results page, which fills in while preparation is still running. An optional step writes to Lightroom or the files after a preview.

**Cull a new shoot** (#596, #599):

1. Home: "412 new photos from Oct 24. Review them?" (or a folder chosen by hand).
2. Review and start, prefilled with the last choices and this shoot as scope.
3. The run shows in the header and in Activity. The photographer can leave. A failure pauses it, naming the layer; a rate limit makes it wait and continue.
4. A notice when it finishes: "Street 4 is done: 63 kept, 349 set aside · Open result".
5. The results page: summary above the grid, each number opening those photos. Each photo shows its decision, why in words, and the criterion version; Keep and Set aside overrule.
6. Optional: write to Lightroom or the files, after a preview. Undo per photo or for the whole run.

### Rules that hold everywhere

- One way to start work on many photos: **Review and start**. It shows scope, capabilities, criteria versions, models, what is reused and what is new, and the estimate.
- Every run ends on a **results page**, reachable from Activity, Home and the finish notice.
- A decision is a property of the photo. Review is a filter on Photos, not a separate list.
- Nothing is written to Lightroom or the files without a preview.
- Advanced detail opens from the object (a criterion, a helper, a run) and has one stable home (Criteria, AI helpers, Settings). No beginner or expert mode.
- Internal terms (stage, stage version, pipeline setting, re-decide, System One, endpoint, cascade, catalog cache, checkpoint, slugs, raw job types) appear only behind "Technical details" or in the advanced parts.

---

## 2. Coverage check

Every row of the #593 coverage matrix, with where it lives in the proposal. "Kept as is" means unchanged apart from visible language. **No prototype** marks a capability no tested prototype showed; its home is a recommendation.

| Id | Capability (today) | Where it lives in the proposal | Note |
|---|---|---|---|
| S1 | Desktop loading, startup errors, retry, logs | Kept as is (desktop shell) | No prototype. Copy should name the cause in plain words. |
| S2 | Backend unreachable / busy banners | Kept as is, every page | No prototype. |
| S3 | Welcome: folder or catalog, typed path, count | Home → first use, step 1 (Archive) | |
| S4 | Import stage checklist; CLIP download consent | First use step 1 and Activity ("Preparing your archive"). The CLIP download notice stays, with its size. | Stages described by what becomes possible, not machinery (#597). |
| S5 | Browse while importing | Photos, kept | |
| S6 | Switch catalog / update path | Settings → Archive, kept | |
| S7 | Remote client: catalog read-only | Kept. Onboarding's archive step and Review and start must say when a step needs this computer. | No prototype. |
| L1 | Grid, burst collapse | Photos, kept | |
| L2 | Filters | Photos, kept, plus Decision (Kept / Set aside / Not checked yet), Why (culling profile / Forecast / not a photo), Kept by you, and Run | |
| L3 | Burst stacks to cull | Photos → Bursts, kept | |
| L4 | Session-persistent filters | Photos, kept; must also survive opening a run's results and returning (#595 guarantee 2) | |
| L5 | Culling catalog (passed + sent by hand) | Retired as a view; Photos with Decision = Kept | |
| L6 | Empty states | Photos, kept; decision filters need their own empty states ("Nothing set aside in this run") | |
| P1 | Modal, Prev/Next, Escape | Kept. Opens on the decision section in decision views. | |
| P2 | AI tab, regenerate with model | Kept as a single-photo action (see conflict 2) | |
| P3 | Lightroom/XMP tab: what the app wrote, Undo | Photo detail → **Written to Lightroom** / **Written to the file**: before and after, when, which run, Undo | Run link is new. |
| P4 | File tab, "Posted to Instagram" | Photo detail and Rediscover → **Mark as posted** | Not tied to one outlet. |
| P5 | Stack tab | Kept as is | |
| C1 | Filtered list, stage tabs, forecast sort | Photos with Decision = Set aside; Why filter replaces stage tabs; sort by Forecast kept | |
| C2 | Per-row level readouts | Reason in words on the tile ("predicted not to reach 8 on any perspective"); readings behind "Technical details" in the photo's decision section | |
| C3 | Bulk select; Send N; Agree | Bulk **Keep N** / **Set aside N**. "Agree with culling" retired (see conflict 4). | |
| C4 | Modal culling verdict and actions | Photo detail → decision section: decision, why, criterion and version (one action to Criteria), Keep / Set aside | |
| C5 | Frame substance: void/illegible, Restore | Kept in the decision section as "Not a photo (blank or illegible frame)" with Restore and Undo | No prototype. |
| C6 | Culling off / cannot run notices | Photos decision filters (empty state naming why) and AI helpers | |
| K1 | Perspectives | Criteria → Perspectives, with versions (full text), Restore Fixer's version | |
| K2 | Culling profiles: questions, levels, rule, any/every, stars level set, measured | Criteria → Culling profiles; several active, combined "any" or "all"; stars level set in the profile's advanced part, linked from Settings → Lightroom marks; measured badge kept | Stars level set and measured badge: no prototype. |
| K3 | Save only / Save and queue / Save and apply | Retired. One save for every section; applies from the next run; "Apply to photos already checked…" goes through Review and start. | |
| K4 | Forecast questions | Criteria → Forecast: questions per perspective, offered for update when a rubric changes, hand-written allowed (unlinks), threshold here | Shipped by Fixer. |
| K5 | Pipeline switches, threshold | Capabilities are chosen in onboarding and Review and start; the Forecast switch and threshold sit in Criteria → Forecast; "check without setting aside" (filter off) is advanced in Criteria → Culling profiles | Filter-off as a visible option: no prototype. |
| M1 | Description/score default, fallback order | AI helpers: one model per capability; fallback order in the advanced part | |
| M2 | Culling stage model; Process photos after change | AI helpers → Set aside frames. A model change offers Review and start prefilled ("Check again with the new model"). | |
| M3 | OpenAI-compatible providers | AI helpers, advanced part (presets, manual, test, park, remove, "Doesn't take images") | Consent per online provider is new. |
| M4 | System One providers | AI helpers, advanced part, kept | No prototype. |
| M5 | This app: add model, converting | AI helpers, advanced → Models on this Mac; laya-base offered in first use | |
| M6 | Culling gate dialog | Retired. Review and start shows readiness per capability and repairs in place, returning to the same request. | |
| E1 | Analyze, Force options, advanced overrides, workers, separate stages, visual-tag backfill | Review and start. Force becomes "what is reused / redo these". Model override is "Change for this run only". Workers, separate stages and visual-tag backfill go in Review and start → Advanced. | Workers, separate stages, visual-tag backfill: no prototype. |
| E2 | Send by hand | Retired; replaced by Keep | |
| E3 | Describe / score one photo | Photo detail, kept (single-photo action) | |
| E4 | Cache build, per-stage runs, counts, similarity preview | Preparation in Activity; rebuild steps in Settings → Archive (advanced); counts behind Technical details | Similarity preview moves to Photos (G2). |
| E5 | Write now | Results page → "Write to Lightroom…" with preview; Settings → Lightroom marks → "Write what's pending…" with preview | |
| E6 | Install a model (job) | Activity run ("Preparing the culling model"), started from first use or AI helpers | |
| Q1 | Job list, status, cancel, retry | Activity: runs in plain words, Stop, Resume | |
| Q2 | Job detail, logs, JSON | Activity → run → Technical details | |
| Q3 | Recovered-after-restart banner | Notice naming the runs that continued; runs resume on their own | |
| Q4 | Catalog unavailable banner | Source-missing stop: names the path, Retry, Choose another location; shown on Home and in Activity | |
| G1 | Confirm / reject stack pairs | Photos → Bursts → "Suggested stacks", kept as is | **No prototype.** The unbounded pair backlog (17,697) is not addressed. |
| G2 | Similar-photo groups preview | Photos → Near-duplicates (#595) | **No prototype.** Acting on groups is not designed. |
| G3 | Burst window | Settings → Archive, kept | |
| I1 | Insights KPIs, top scored, next actions, coverage | Home (after setup). KPIs only as links; top photos go to Rediscover; pending work to Activity; perspective coverage to Criteria → Perspectives ("scored on N photos"); raw counters ("no_cache_row") behind Technical details | |
| D1 | Mirror | Rediscover → Your style; exemplars open in Photos; token chips replaced by words | |
| D2 | Advisor | Rediscover → Worth showing; reasons in words ("top 5% of your Street photos"); opens in Photos | |
| W1 | Write-back switches, rules, folder preview, Lightroom-closed guard, automatic after culling | Settings → Lightroom marks holds the authorization and its rules; writing is an explicit step with preview on a results page; **no automatic writing** | Behaviour change (conflict 5). |
| W2 | Protections | Kept; "Kept by you" protects like "sent by hand" | |
| A1 | Port, version, licences, updates, delete data | Settings, kept; laya-base licence added to licences | |
| A2 | Theme | Header, kept | |
| X1 | CLI | Kept as is, out of scope | `search` is listed for removal in the #218 consolidation. |
| X2 | Retired features | Stay retired | |

**Nothing is dropped silently.** Retired on purpose: L5 as a separate view, K3's three save modes, M6, E2, "Agree with culling" (part of C3/C4).

**Not covered by any prototype:** G1 and G2 (bursts and near-duplicates as tasks), C5 (frame substance), S1/S2/S7, M4, the advanced Review and start options in E1, the stars level set (K2) and filter-off (K5). Their homes above are recommendations.

**A capability gap the decisions leave open: the Forecast on a new install.** The Forecast stage today is answered by laya-new, laya-base fine-tuned on this owner's library's AI scores (ADR-0020). #605 offers only laya-base. A new photographer therefore has no model for the Forecast, which #595 calls the dominant reason photos are set aside, and which the first-use prototype shows as active. See risk 1.

---

## 3. Conflicts reconciled

| # | Conflict | Resolution |
|---|---|---|
| 1 | **Header naming.** Prototypes show Insights / Images / Identity / Processing; #595 names Photos / Criteria / AI helpers / Activity / Rediscover / Settings and retires Insights. | Home · Photos · Criteria · Rediscover on the left; Activity indicator, AI helpers, Settings on the right (section 1). Each rename lands in the phase that moves the content. |
| 2 | **"One way to start work" vs single-photo actions** (regenerate, Keep's follow-up description). | Review and start is required for work on more than one photo. Single-photo actions stay in the photo detail and show as small runs in Activity. Keep never waits on Review and start. |
| 3 | **Where Review and start lives.** | Nowhere as a place. It opens from Home (rest of the archive, new shoot), Criteria ("Apply to photos already checked…"), Activity ("Run again with v4", "Re-decide (no AI)"), AI helpers (model changed), and a Photos selection ("Check these photos"). Resume does not open it: it continues the same request. |
| 4 | **Keep vs Send to scoring, and feedback.** #593 has Send and Agree; #595 proposes Keep; #599 adds Set aside. | Keep and Set aside are the only decision actions, in any AI state. Keep marks the photo "Kept by you" (protected like sent by hand), and any missing description or score is queued as a run that waits if AI is not ready. Set aside by you is new (see risk 3). Agree is retired; disagreements keep being recorded, with the line that Fixer does not learn from them yet. |
| 5 | **Write-back switches vs preview every time.** #595 allows authorization "once"; #596, #598 and #599 require a preview before every write, including after a re-decide. | The authorization (per kind: stars, reject) is given once and kept in Settings → Lightroom marks. Writing is always an explicit step with a preview, offered on the results page. Automatic writing after a cull, re-decide or send is removed. A Keep on a photo that has a Fixer reject shows on that photo: "Also remove the reject Fixer wrote", which is its own preview. A "write after every run without asking" option is not offered (risk 4). |
| 6 | **Forecast "derived from perspectives" (#595) vs a full section with hand-written questions (#598).** | Criteria → Forecast lists one question per perspective, labelled with the perspective it follows. Rubric edits offer to update it, showing before and after. Writing by hand unlinks it and says so. The per-photo reason always names perspectives. It is never called a score. |
| 7 | **Insights vs Activity.** Both show progress and results. | Activity is the complete record (runs, past runs, technical details). Home shows only what is next: one card per running run and the latest results, each opening the same results page. |
| 8 | **Results page vs unified review.** | A results page is Photos scoped to one run, with the run summary above the grid. Its numbers set the Decision and Why filters. There is no second grid. |
| 9 | **Saving applies from the next run (#598) vs the photographer expecting to see the change.** | Saving shows the live count (rule or threshold) or the cost (text), then offers "Apply to photos already checked…" through Review and start. Older results are marked as made under the earlier version (#599). |
| 10 | **Onboarding ends before preparation (#597) vs Review and start's estimate.** | Review and start lists "still being prepared" as a line and includes it in the estimate. The run starts; the chosen photos are prepared first; culling waits for laya-base photo by photo. |
| 11 | **Several active profiles combined by a hidden setting (today) vs a run choosing its profiles (#598).** | The Criteria page holds the default set and its combination in words ("set aside if any active profile says so"). Review and start can choose another set for this run only. |
| 12 | **Reopening setup (#597) vs Criteria and AI helpers as stable homes.** | Reopened setup edits the same objects. Nothing applies until saved on Review and start (with or without a run), and changes are marked there. |

---

## 4. Expected improvements

### Against the nine observable signs (#595)

| Sign | Today | With the proposal |
|---|---|---|
| 1. Product sentence inferable after first use | Welcome says "your photos are here"; AI, criteria and write-back are not introduced | Capabilities step, per-capability AI, criteria in full, first results page and the optional write step each carry one part of the sentence |
| 2. Decision → criterion, one action | Level fractions; criterion in another place | Decision section names the criterion and version; one action opens it on Criteria |
| 3. Finished work → its photos, one action | No route from a job | Notice, Activity and Home open the results page; its numbers open the photos |
| 4. Repair returns to the intact request | Fix links cancel the request | Repair happens in Review and start or opens AI helpers and returns; choices survive leaving and restarting |
| 5. No internal term in scenarios 1, 2, 4, 5 | Slugs, raw statuses, `config.yaml`, cache counters | Plain statuses and reasons; machinery behind Technical details |
| 6. Count before applying a criteria change | None | Live no-AI count for rules and thresholds; photos and time for text changes |
| 7. Preview before writing | Only on turning a folder switch on; automatic afterwards | Preview before every write; per-run undo |
| 8. Keep a set-aside photo in one action, any AI state | Send hidden once scored | Keep everywhere a photo appears, singly or in bulk |
| 9. Every matrix row has a home | — | Section 2; gaps flagged |

### Against the four problems (#596)

1. **Too much to prepare before value.** Browsing, bursts and near-duplicates work with no model; laya-base is one sized download; describe and score are connected per capability and tested with a real photo; the first run can start before preparation ends.
2. **Too many places and technical words.** Seven places named by goal; Processing removed; criteria in one page; agreed visible language.
3. **Unclear what work did and where results are.** Activity in plain words, a finish notice, a results page per run, run links on what was written.
4. **Changing criteria is hard, its effect unknown.** One save, versions with full text, the effect shown before saving, apply through Review and start, outdated results marked.

### Continuity and control

The six continuity guarantees of #595 are covered: request survives repair (phase 5), filters survive (phase 2), finished work leads to photos (phase 3), decision leads to its criterion version (phases 2 and 8), unsaved edits warn (phase 8), outdated results marked (phase 8). Control: Stop keeps work, Resume continues, nothing is written without a preview, every write can be undone per photo or per run.

---

## 5. Backend dependencies

Status: **exists** (usable as is), **partial** (some of it exists), **missing**. Paths are relative to `apps/visualizer/backend/src/` unless stated.

| Capability | Status | What exists | What is missing | Pointer |
|---|---|---|---|---|
| A new install reaches setup | **missing** (defect, #604 open) | — | Create the library (or an empty state) with no catalog; health must not answer 503 | `catalog-library.ts`, `server.ts`, `apps/desktop/src-tauri/src/startup.rs` |
| First-import-complete flag set only when preparation ends | **partial** (defect) | `markFirstCatalogImportCompleted` | `backfillFirstCatalogImportMeta` marks first import complete on any open of a library with at least one photo, so an import interrupted after reading drops the photographer out of setup | `db/library/bootstrap.ts` (`backfillFirstCatalogImportMeta`, `upgradeLibrarySchema`) |
| Preparation resumes on its own after quitting | **partial** | `recoverOrphanedJobs` re-queues jobs with a v1 checkpoint; sync and embedding are incremental | Preparation is marked failed "use Retry"; needs a resumable checkpoint and a notice naming it | `jobs/processor.ts` (`recoverOrphanedJobs`), `jobs/handlers/catalog-cache.ts` |
| Source missing stops and says so | **partial** | Folder sync throws `Catalog not found: <root>`; `catalog_missing_since` per photo | A run state "source unavailable" with the path, Retry and Choose another location; Lightroom path equivalent | `folder/sync.ts`, `lightroom/catalog-sync.ts` |
| Prepare the run's photos first; culling before anything else per photo | **missing** | Every photo job builds what is missing for the **whole** catalog first | Per-run priority preparation and photo-by-photo streaming into culling, describe, score | `jobs/registry.ts` (`needsCatalogCache`), `jobs/handlers/analyze.ts` |
| laya-base offered in onboarding (download, conversion, licence) | **partial**; **pending IP Legal** | `app_model_install` converts a Hugging Face id through `uv` | Sized download step, background conversion inside preparation, licence and attribution (CC BY-NC-SA 4.0) shown, an "unavailable" path. Whether the packaged app can run the converter (`uv`, PyTorch) is unverified. **Needs IP Legal approval** and Fixer staying non-commercial (#605). | `jobs/handlers/app-model-install.ts`, `app-models/install.ts`, ADR-0020 |
| A Forecast model for a new photographer | **missing** | laya-new is library-specific | No decision on what answers the Forecast without laya-new (risk 1) | ADR-0020, ADR-0021 |
| Model test with a real photo | **partial** | Address probe and health per provider; "Doesn't take images" mark | Send one of the photographer's photos per capability; save only if it answers; name the failing layer (provider, key, billing, address, local model) | `api/providers.ts` (`/probe`, `/health`), `providers/` |
| Consent per online provider | **missing** | — | Stored consent per provider and capability, shown and withdrawable in AI helpers | `providers.json` schema |
| Runs, not jobs | **partial** | `jobs`; `cull_runs` (kind, job_id, pipeline setting version) | A run that groups its jobs (for example re-decide plus its write-back) with a plain description, scope and models | `db/jobs/jobs.ts`, `db/library/bootstrap.ts` (`cull_runs`) |
| A run leads to the photos it changed (results page) | **partial** | `cull_verdicts.run_id`; held-back counts in job results; `metadata.image_keys` for send | Run id on descriptions and scores; a per-run photo set and summary endpoint | `db/library/bootstrap.ts` (`cull_verdicts`, `image_descriptions`, `image_scores`) |
| Stop keeps work; Resume with the same request | **partial** (current per #599) | Cancel; Retry keeps request and checkpoint | Present Stop/Resume as run actions with "N still to do"; checkpoints for every run type | `jobs/transitions.ts`, `jobs/checkpoint.ts` |
| Pause on AI failure as a run state | **missing** | Failed with error severity | A paused state that keeps done and pending photos, names the layer, offers Retry / Retry when the limit resets / Switch model for this run | `jobs/transitions.ts` (statuses), `jobs/runner.ts` |
| Rate-limit wait shown, then continue | **partial** | Backoff `[2, 8, 32]` s honouring `Retry-After`, silent | Long waits as a visible run state with time left, instead of failing after the ladder | `providers/retry.ts`, `providers/errors.ts` |
| Switch model for this run | **partial** | Analyze's advanced provider/model override in job metadata | Change on a paused run, then continue | `jobs/handlers/analyze.ts` |
| Finish notice anywhere in the app | **partial** | `job_updated`, `jobs_recovered` socket events | A notice component and a run summary in the event | `websocket/events.ts`, frontend `hooks/useJobSocket` |
| Choices survive leaving and restarting | **missing** | Analyze state is local to a tab | Store the draft request (and onboarding step) server-side | — |
| Review and start plan: counts, reuse, new work, estimate | **partial** | Work selection in `work-keys.ts`; Force flags | A dry-run endpoint returning scope count, reused and new per capability, and time; estimates have no source today | `jobs/handlers/work-keys.ts` |
| Scope by folder or shoot | **partial** | Date filters; `metadata.image_keys` | Folder and "this shoot" scopes | `jobs/handlers/analyze.ts` |
| Last choices prefilled | **missing** | — | Store last capabilities, criteria versions, models | — |
| New photos detected on sync and offered | **partial** | Both syncs count `added` | Run sync without a photo job, record which photos are new since the last run, group them into a shoot (date or folder) | `folder/sync.ts`, `lightroom/catalog-sync.ts` |
| Keep in any AI state | **partial** | `sent_by_hand`, protected from reject | Mark kept without enqueueing; queue missing description/score separately; offered when already scored | `db/library/sent-by-hand.ts`, frontend `components/cull/sendLabel.ts` |
| Set aside by you | **missing** | Feedback `should_have_been_filtered` only | A user decision that overrules a pass, with its write-back meaning (risk 3) | `db/library/cull-user-actions.ts`, `cull_verdicts` |
| Record disagreement | **exists** | `cull_user_actions` with the verdict it answered | — | `db/library/cull-user-actions.ts` |
| Decision shows the version that made it | **partial** | `cull_verdicts` stores pipeline setting version and stage version ids | One row per photo, overwritten by the next decision; no history | `db/library/bootstrap.ts` (`cull_verdicts`) |
| Culling profile text versions | **exists** | `cull_profile_versions` with full definition | — | `db/library/cull-profiles*.ts` |
| Rule versioning per profile | **partial** | `cull_profiles.rule_json` is overwritten; pipeline setting versions snapshot rules | Per-profile rule history with full text and restore | `db/library/bootstrap.ts` (`cull_profiles`, `cull_pipeline_settings`) |
| Forecast question versions | **exists** | `score_forecast_question_versions`; going back reuses answers | — | `db/library/score-forecast-questions.ts` |
| Rubric version history | **missing** | `image_scores.prompt_version` is a hash | Perspective versions with full text and the runs that used them | `db/library/bootstrap.ts` (`perspectives`) |
| Live no-AI count for a rule or threshold change | **partial** | Pure decide (`cull/decide.ts`) and the re-decide job | A dry-run endpoint over a scope | `cull/decide.ts`, `jobs/handlers/redecide.ts` |
| Cost of a text change | **partial** | Stage versions show which answers are missing | Count and time of new answers per scope | `cull/stages.ts` |
| Run-level choice of culling profiles | **missing** | Active profiles and combine live in the pipeline setting | Profiles and combine as run input | `db/library/cull-pipeline.ts` |
| Fixer ships forecast questions | **partial** | A script creates them from perspectives | Seed them on a new library | `prompts/`, `db/library/score-forecast-questions.ts` |
| Forecast question follows rubric edits | **missing** | Copied once while the set is empty | Linked question with an update offer | — |
| Restore Fixer's version (incl. deleted default profile) | **partial** | Perspectives reset; factory prompts in resources | Restore for profiles and forecast as a new version | `prompts/culling-profiles/` |
| Result history and outdated marks | **partial** | `cull_runs`, jobs history | Past runs with counts and criteria versions; compare a run's versions with current | — |
| Write only after preview | **partial** | Folder turn-on preview; `lr_writeback` job | Remove automatic queuing after cull, re-decide and send; a per-run preview for Lightroom and folders | `lightroom/writeback.ts`, `folder/writeback-turn-on-preview.ts`, `jobs/handlers/lr-writeback.ts` |
| What was written, per photo, with run | **partial** | `lr_writeback_state` (before/after, written_at), per-photo undo | Run id on each write; history beyond one row per photo and kind | `db/library/lr-writeback-state.ts`, `lightroom/writeback-undo.ts` |
| Undo everything this run wrote | **missing** | Per-photo undo | Undo by run, with preview | `lightroom/writeback-undo.ts` |
| Worth showing reasons in words | **partial** | Advisor ranks by within-perspective percentile | Phrase as "top N% of your <perspective> photos" (backend returns raw `ranking_percentile=`) | `identity/`, `api/identity.ts` |
| Mark as posted | **exists** (named for Instagram) | `instagram_posted` | Visible name only | `db/library/catalog.ts` |
| Plain run and status labels | **partial** (defect) | `jobTypeLabel.ts` | Re-decide key mismatch; "matching" copy; `config.yaml` banner; numbers and plurals; resolver message pointing to a non-existent place | frontend `utils/jobTypeLabel.ts`, `cull/stage-resolver.ts` |

---

## 6. Implementation phases

The owner agreed this order.

Each phase is usable end to end by a photographer, ships its backend and UI together, and is ordered by value and dependency. Phases 1 to 4 help the current library first; phases 5 to 7 complete the new-shoot journey; phases 8 and 9 complete criteria; phase 10 completes first use; phase 11 completes Rediscover.

### Phase 1. A new install reaches its photos, and preparation survives quitting

- **Goal:** a photographer installs Fixer, chooses a folder or catalog, browses while it is prepared, and can quit and come back.
- **Scope:** fix the no-catalog startup defect (#604) and the early first-import flag; preparation resumes on its own with a notice; source-missing stop with Retry and Choose another location; preparation described by what becomes possible; the copy defects (matching, `config.yaml`, plurals).
- **Out of scope:** capabilities, AI, criteria steps; Activity as a place.
- **Dependencies:** none.
- **Acceptance:**
  - Given a fresh install with no archive, when Fixer opens, then the photographer sees "Choose where your photos are" and no error.
  - Given an import that has read the folder but not finished, when the photographer quits and reopens Fixer, then preparation continues from where it stopped, a notice says so, and setup is still open.
  - Given the archive is on a disconnected drive, when preparation runs, then it stops naming the path and asks whether the drive is connected, with Retry and Choose another location, and photos already read stay visible.

### Phase 2. Keep or set aside any photo, and review by decision in Photos

- **Goal:** the photographer overrules any decision in one action and reviews decisions in one grid.
- **Scope:** Images becomes **Photos**; Decision, Why and Kept by you filters; Processing → Culling and the Culling catalog open as Photos with a filter; reason in words on tiles and in the photo's decision section, with the criterion and version one action away; **Keep** and **Set aside** singly and in bulk in any AI state; "Kept by you" protects from reject; Send to scoring and Agree retired; disagreements recorded with the "does not learn yet" line.
- **Out of scope:** results pages; write-back changes beyond protection; criteria editing.
- **Dependencies:** decision on Set aside by you (risk 3); Keep without enqueue.
- **Acceptance:**
  - Given a set-aside photo that is already described and scored, when the photographer chooses Keep, then it shows "Kept by you" and moves to Kept with no AI work.
  - Given no AI model is connected, when the photographer keeps a set-aside photo that was never described, then it is kept at once, and a description waits for an AI helper.
  - Given a photo set aside by the Forecast, when the photographer opens it, then the reason reads "predicted not to reach 8 on any perspective" and one action opens the Forecast version that decided it.
  - Given filters on Photos, when the photographer opens a photo and returns, then the filters and position are unchanged.

### Phase 3. Activity and a results page for every run

- **Goal:** the photographer always knows what is running and reaches what a run produced in one action.
- **Scope:** header indicator; **Activity** listing runs in plain words (what, on which photos, which models, progress, status sentences); Technical details for logs and JSON; finish notice anywhere; results page (summary above the Photos grid scoped to the run, each number a filter); Stop keeps work; Resume with "N still to do"; past runs list; runs continue after reopening and are named. Job Queue retired as a place.
- **Out of scope:** pause on AI failure and rate-limit waits (phase 7); criteria versions on runs (phase 8).
- **Dependencies:** run grouping; run id on decisions, descriptions and scores; summary endpoint; notice component.
- **Acceptance:**
  - Given a cull is running, when the photographer is on Rediscover, then the header shows "1 running · Street 4, 55%", and when it finishes a notice says "Street 4 is done: 63 kept, 349 set aside · Open result".
  - Given a finished run, when the photographer opens its result and selects "349 set aside", then the grid shows exactly those photos.
  - Given a running run, when the photographer stops it, then its results page shows what was done and "N still to do · Resume", and Resume continues with the same choices.

### Phase 4. Lightroom marks only after a preview

- **Goal:** nothing reaches Lightroom or the files without the photographer seeing it, and a run's writes can be undone together.
- **Scope:** authorization per kind in Settings → Lightroom marks (moved out of Processing → Settings); automatic writing removed; "Write to Lightroom…" (or "Write to the files…") on a results page with a preview of how many photos change and how; **Written to Lightroom** section per photo with the run; **Undo everything this run wrote** after a preview; Keep offers to remove a Fixer reject on that photo; a failed live Lightroom read says so.
- **Out of scope:** new write semantics (what gets stars or reject stays as today).
- **Dependencies:** phase 3; run id on writes; undo by run.
- **Acceptance:**
  - Given write-back is authorized, when a re-decide finishes, then nothing is written and its results page offers "Write to Lightroom…".
  - Given the photographer chooses Write to Lightroom, when the preview opens, then it lists how many photos get stars, how many get reject, and which are protected, and nothing is written until they confirm.
  - Given a run wrote to 349 photos, when the photographer chooses Undo everything this run wrote, then a preview shows the 349 photos, and after confirming each returns to its earlier marks except those changed by hand since.

### Phase 5. Review and start: one way to start work

- **Goal:** the photographer commissions work knowing its scope, reuse, models and time, and a repair never loses the request.
- **Scope:** Review and start replaces Analyze, the culling gate and "Process photos"; scope by folder, date range, selection; per capability: criteria versions, model ("Change for this run only"), readiness, reused vs new, estimate; repair in place or in AI helpers, returning to the same request; the draft survives leaving and restarting; last choices prefill it; Advanced holds workers, separate stages, visual-tag backfill.
- **Out of scope:** detection of new shoots (phase 6); run-level profile choice (phase 9).
- **Dependencies:** dry-run plan endpoint; folder scope; stored drafts and last choices.
- **Acceptance:**
  - Given the photographer chooses a folder of 412 photos, when Review and start opens, then it shows 412 photos, how many are already described or scored, what will be new, the models per capability and an estimate.
  - Given the describe model is not answering, when the photographer opens Review and start, then that line says so, and after fixing it in AI helpers they return to the same screen with every choice intact.
  - Given the photographer leaves Review and start without starting and quits Fixer, when they come back, then the request is as they left it.

### Phase 6. A new shoot is offered when found on sync

- **Goal:** culling a new shoot starts from Fixer noticing it.
- **Scope:** sync on its own (on open and periodically), photos new since the last run recorded and grouped into a shoot; Home offers "412 new photos from Oct 24. Review them?"; Review and start prefilled with the last choices and this shoot.
- **Out of scope:** watching the folder live; Lightroom import hooks.
- **Dependencies:** phase 5; sync without a photo job; new-since-last-run record.
- **Acceptance:**
  - Given 412 photos were added to the archive since the last run, when the photographer opens Home, then it offers "412 new photos from Oct 24. Review them?".
  - Given the photographer accepts, when Review and start opens, then the scope is those 412 photos and the capabilities, criteria and models are those of the last run, each changeable.

### Phase 7. AI helpers, and runs that pause instead of failing

- **Goal:** the photographer sees who answers each task, can test and repair it, and a run survives an AI failure.
- **Scope:** **AI helpers** page (each capability, its model, last test, Test again, failing layer) replacing Providers, which moves to its advanced part; test with one of the photographer's photos, saved only if it answers; consent per online provider, visible and withdrawable; runs pause on an AI failure naming the layer with Retry, Retry when the limit resets, Switch model for this run; rate-limit waits shown with time left and continued on their own.
- **Out of scope:** the onboarding AI step (phase 10, which reuses this).
- **Dependencies:** phase 3; paused and waiting run states; photo test; consent store.
- **Acceptance:**
  - Given an online describe model, when the photographer chooses Test again, then Fixer sends one of their photos and shows the answer, or names what failed (address, key, billing, model).
  - Given a run whose provider stops answering, when it fails, then the run pauses with "Paused, the AI isn't answering", keeps done and pending photos, and Switch model for this run continues it.
  - Given an online service hits its limit, when the run waits, then Activity shows "Waiting for OpenRouter's limit to reset, about 4 min" and it continues on its own.

### Phase 8. One Criteria page with versions and the effect of a change

- **Goal:** the photographer edits what counts, sees what a change does before saving, and decides whether to apply it.
- **Scope:** **Criteria** page with Culling profiles, Forecast and Perspectives, all saving the same way and applying from the next run; every save a version with full text, date and what changed (rubrics and rules gain history); going back and Restore Fixer's version create new versions; live no-AI count for rules and thresholds; photos and time for text changes; "Apply to photos already checked…" through Review and start (reused vs new); unsaved edits warn before being lost; older results marked "made under Default culling profile v3; current is v4" with Re-decide (no AI) and Run again with v4. Processing is gone after this phase.
- **Out of scope:** several profiles per run; Forecast linked to rubrics (phase 9).
- **Dependencies:** phases 4 and 5; rubric and rule versions; dry-run counts; result history.
- **Acceptance:**
  - Given Street 4 was culled, when the photographer lowers a rule threshold, then before saving they see "in Street 4, 38 set aside would be kept and 5 kept would be set aside", with no AI used.
  - Given the photographer edits a culling question, when they save, then photos already checked keep their decision and show the earlier version, and "Apply to photos already checked…" shows the photos and time new answers need.
  - Given a result made under an earlier version, when the photographer opens it, then it says which version made it and which is current, and Re-decide (no AI) opens Review and start; nothing is written until they choose to.
  - Given an edited rubric, when the photographer goes back to version 1, then a new version is created and the history keeps both.

### Phase 9. Several culling profiles per run, and a Forecast that follows perspectives

- **Goal:** the photographer keeps different profiles for different work and keeps the Forecast in step with their perspectives.
- **Scope:** new profile from a duplicate or blank; several active, combined in words ("any" or "all"); Review and start chooses which profiles a run uses; Fixer ships forecast questions from its perspectives; a rubric edit offers to update its forecast question, showing before and after; hand-written questions unlink.
- **Out of scope:** drafting culling questions with AI (#598 follow-up).
- **Dependencies:** phase 8; run-level profile choice; linked forecast questions; shipped questions.
- **Acceptance:**
  - Given two active profiles, when the photographer opens Criteria, then it reads "Set aside if any active profile says so", changeable to "only if all say so", with the count of photos that change.
  - Given the photographer starts a run, when they choose only "Weddings" in Review and start, then the run uses that profile and its results page names it.
  - Given the photographer edits the Street rubric, when they save, then Fixer shows the Street forecast question before and after and asks whether to update it.

### Phase 10. First use, end to end

- **Goal:** a new photographer reaches a first useful result and can state the product sentence.
- **Scope:** the onboarding steps on Home: archive, capabilities with fixed examples (replaced by real answers once a model answers), AI per capability (reusing phase 7), laya-base offered with size, source and licence and prepared in the background, criteria in full with the starting-criteria line, a starting scope, Review and start, results page that fills in while preparation runs; culling waits for laya-base photo by photo; quitting keeps the step; reopening setup later from Home or AI helpers skips the archive and marks changes on Review and start; "no culling model Fixer can offer yet" path; after the first result, Home shows the rest of the archive with an estimate.
- **Out of scope:** a permissively licensed culling model (#608).
- **Dependencies:** phases 1, 3, 5, 7, 8; **IP Legal approval for laya-base**; packaged conversion; prepare-the-run's-photos-first; the Forecast on with laya-base, its quality unmeasured (risk 1).
- **Acceptance:**
  - Given a new install and a folder of 20,000 photos, when the photographer chooses Set aside frames and Describe, connects a model that answers its test, chooses "last week" and starts, then a results page fills in while the rest is prepared and says how many photos are prepared and checked.
  - Given the photographer chooses Set aside frames, when the AI step opens, then it shows laya-base's size, its source and its licence before anything is downloaded.
  - Given laya-base cannot be offered, when the photographer chooses Set aside frames, then onboarding says there is no culling model Fixer can offer yet and offers adding their own.
  - Given the photographer quits during the criteria step, when they reopen Fixer, then they land on the criteria step with their choices, and preparation has continued.

### Phase 11. Rediscover

- **Goal:** the photographer finds strong overlooked work and their recurring strengths in words, and opens them as photos.
- **Scope:** Identity becomes **Rediscover**: Worth showing with reasons in words ("top 5% of your Street photos"), Your style without token chips, Mark as posted (not tied to Instagram), every list opening in Photos; Home's Worth showing and Your style cards.
- **Out of scope:** learning taste; new ranking methods.
- **Dependencies:** phase 2 (Photos); percentile-to-words phrasing.
- **Acceptance:**
  - Given scored photos, when the photographer opens Worth showing, then each reason reads in words and no raw percentile appears.
  - Given a Worth showing list, when the photographer chooses Open in Photos, then the grid shows those photos, and Mark as posted removes one from the list.

Phase 11 can move earlier at any point: it depends only on phase 2.

---

## 7. Open risks and decisions left

1. **Forecast on a new install (decided).** The Forecast starts on with laya-base for new photographers, although its quality on another photographer's library is unmeasured. #608 holds the minimal measurement: 2,000 photos laya-new never trained on, and a second photographer's library.
2. **laya-base availability.** Pending IP Legal, and only while Fixer is non-commercial. Phase 10 must ship with the "not available yet" path working. Packaged conversion (`uv`, PyTorch, several GB) is unverified.
3. **Set aside by you.** #599 adds it; #595 defined only Keep. Decide whether it is protected from later re-decides, and whether it writes a reject.
4. **Writing without asking (decided).** Automatic writing goes, including the current automatic write after culling. #596 requires a preview every time.
5. **Estimates.** Review and start and onboarding promise time estimates that have no source today; they need measured per-model timings or must say "about" honestly.
6. **Bursts and near-duplicates as tasks** (G1, G2) were not prototyped; the 17,697-pair backlog remains.
7. **Naming (decided):** Home, Photos, Criteria, Rediscover, with Activity, AI helpers and Settings.
8. **Remote clients:** onboarding's archive step and sync are local-only (ADR-0019); copy for a remote client is not designed.

---

Created using Anthropic Claude. Keep it internal until a human has reviewed and verified the content.
