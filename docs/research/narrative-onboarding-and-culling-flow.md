# Narrative Select: from first launch to an AI-assisted cull

Research consulted on 1 December 2026. The question is how Narrative Select takes a photographer from opening the app for the first time to a finished AI-assisted cull handed to Lightroom: what it shows at the start, how it introduces and configures the AI, what the person can do while the shoot is processing, how it explains an assessment, and how it keeps advanced controls visible without overwhelming. This complements [photo-review-workflow-patterns.md](photo-review-workflow-patterns.md), which already covers Scenes and First Pass; the focus here is onboarding and the end-to-end flow.

## Method and limits

Only Narrative's official help center (help.narrative.so) was used, specifically the [Culling with Narrative](https://help.narrative.so/en/collections/3963764-culling-with-narrative) collection. 31 articles were read with WebFetch. No reviews, third-party videos or forums were used. The app was not installed or operated, so nothing here describes observed screens: only what the documentation states. The dates shown on the articles are from October 2026; several only say "Updated this week" with no exact date.

Limits to keep in mind:

- The help center **mentions** an in-app onboarding checklist, but no article describes its steps. No sample project is documented either.
- Many articles are silent on what the person can do **while** the project is processing. Where there is no explicit text, it is flagged as a gap and not filled in.
- The Quickstart video was not reviewed; only its written version.
- Plan restrictions (Lite versus Standard/Premium/Ultra) and operating system restrictions are cited only where they shape the flow.

## 1. First launch and onboarding

| Moment | What Narrative documents | Source |
|---|---|---|
| Before opening | Requirements (macOS 12+ or Windows 11), download and sign-in. Trial length varies; it is shown in the account. | [Getting Started with Narrative](https://help.narrative.so/en/articles/7337363-getting-started-with-narrative) |
| First open | Needs internet the first time to download the AI models; afterwards it works offline for up to 30 days from the last sign-in. | [Can I use Narrative Offline?](https://help.narrative.so/en/articles/7337406-can-i-use-narrative-offline) |
| Initial guidance | "When you're new to Narrative, an onboarding checklist in the app walks you through it." New users get the checklist on their first project. The checklist's contents are not documented. | [Getting Started](https://help.narrative.so/en/articles/7337363-getting-started-with-narrative), [Create a new Narrative project](https://help.narrative.so/en/articles/7337384-create-a-new-narrative-project) |
| Guidance progress | Checklist progress and onboarding preferences are the only parts of Preferences that sync between computers; they are tied to the account. | [Can Narrative sync across multiple devices?](https://help.narrative.so/en/articles/7337376-can-narrative-sync-across-multiple-devices), [Customise Narrative with Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences) |
| Tutorials | A Quickstart video "walks you through culling your first shoot, from creating a project to shipping", plus a step-by-step written version. | [Getting Started](https://help.narrative.so/en/articles/7337363-getting-started-with-narrative), [Narrative Quickstart Tutorial](https://help.narrative.so/en/articles/11069214-narrative-quickstart-tutorial) |
| What's new | Help → What's New lists changes; it warns that some features depend on plan or operating system. No in-app tips or announcements are documented. | [Update Narrative and see what's new](https://help.narrative.so/en/articles/7337415-update-narrative-and-see-what-s-new) |
| Sample project | Not documented. | (absent from all sources above) |

### Creating a project

| Path | Documented steps | Source |
|---|---|---|
| From a folder | Projects screen → **Choose Folder** or drag the folder in → name (defaults to the folder name) → **Next**. The naming step can be skipped from then on (Preferences → Import). "Creating a project from a folder doesn't make a copy or backup of your photos." | [Create a new Narrative project](https://help.narrative.so/en/articles/7337384-create-a-new-narrative-project) |
| From a card | Inserting a card opens **Quick Ingest**, which groups photos into sessions; you pick sessions, project folder, renaming and up to three backups. The button shows the count ("Copy 120 photos + create project"). Videos are not copied. | [Import (Ingest) from a Memory Card](https://help.narrative.so/en/articles/7337385-import-ingest-your-images-directly-from-a-memory-card) |
| Extending a project | File → Ingest More from Memory Card, or **Add** at the bottom left. Nothing is said about Scenes or assessments for the new photos. | [Add more images to an existing project](https://help.narrative.so/en/articles/7337382-add-more-images-to-an-existing-narrative-project) |

What is **not** asked at creation: there is no choice of shoot type, AI level or criteria. Shoot type is detected after analysis (see section 2). The only import-time configuration lives in Preferences → Import: project name, default sort, card detection, high-resolution previews for RAWs with a small embedded preview, and duplicate stacking ([Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences), [Stack near-identical duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative)).

## 2. How AI features are introduced and configured

Narrative always frames the AI with the same sentence: it does the heavy lifting and the person decides. "The AI does the heavy lifting, like grouping similar photos into Scenes… You always make the final call" ([Getting Started](https://help.narrative.so/en/articles/7337363-getting-started-with-narrative)); "you stay in creative control the whole way" ([Does Narrative automate photo culling?](https://help.narrative.so/en/articles/17659541-does-narrative-automate-photo-culling)).

| Feature | How it is introduced | Where it is configured | Source |
|---|---|---|---|
| Scenes | Groups similar photos "so you can compare them side by side and pick the best of each moment". Opened with **S** once processing finishes. Editing, splitting or merging scenes is not documented. | Default sort (Scene rank) in Preferences → Import; shortcuts in Preferences → Keyboard Shortcuts. | [Use Scenes and rank ordering](https://help.narrative.so/en/articles/8119179-use-scenes-and-rank-ordering-in-narrative) |
| First Pass | Five categories with a coloured hexagon (Best in scene, Above average, Average, Below average, Undesirable), relative to the scene. "First Pass assessments aren't ratings." | Strictness in Preferences → Assessments → AI First Pass settings: Ruthless, Balanced (default), Cautious. "This changes how critical First Pass is, not how many photos it keeps." | [AI First Pass Image Assessments](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments), [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences) |
| Eyes/expression and focus | Two indicators under each face: an ellipse (eyes and expression) and a curved line (focus). Green, yellow, orange/red. Compared to dashboard warning lights: "They point out possible issues, but they don't make the call for you." | Preferences → Assessments: what shows on the main photo (eyes, focus, both or none), in Close-ups (Eye and Focus Detailed), icons when zoomed, and colours. No numeric thresholds documented. | [Face and Focus Assessments](https://help.narrative.so/en/articles/7337369-face-and-focus-assessments), [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences) |
| Focus score | 1 to 10 per photo; combines sharpness of each face, importance of the person, and context. "A focus score is a guide." Photos without faces have no score; on macOS 14+ they are ranked by sharpness relative to the scene. | Focus filter in the filter bar. | [Filter by Focus Score](https://help.narrative.so/en/articles/7337374-filter-by-focus-score), [Photos without faces or with creative blur](https://help.narrative.so/en/articles/17659545-how-does-narrative-assess-photos-without-faces-or-with-creative-blur) |
| Shoot type | Detected when analysis finishes (10 detectable types, 16 selectable). Decides whether Key People Highlighting starts on (Wedding, Event). Rejecting the suggestion sets it to Other. Apple Silicon with macOS 14+ only. | Shot Info panel (**I**) → Shoot Type. | [Shoot Type Detection](https://help.narrative.so/en/articles/15453836-shoot-type-detection) |
| Key people | Marks whoever is "most likely to matter", like the couple at a wedding; it "doesn't confirm who someone is". | People filter → ⋮ menu next to Key people → "Highlight key people in Close-ups", with an info dot explaining the option. | [Key People Highlighting](https://help.narrative.so/en/articles/15454134-key-people-highlighting) |
| Near-identical duplicates | Detected when the project is created. Stacking is opt-in: the first time you reach a duplicate, Narrative asks whether to stack and remembers the answer for future projects. | Per group, per project, or by default in Preferences → Import → Duplicate stacks. | [Stack near-identical duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative) |
| Auto-rate | Optional and explicit: turns First Pass categories into stars, colours, tag or reject. "Narrative can apply ratings for you with Auto-rate, but only when you choose to run it." | Photo → Auto-rate via First Pass…; see section 3. | [Auto-rate your photos with AI First Pass](https://help.narrative.so/en/articles/17671976-auto-rate-your-photos-with-ai-first-pass), [Does Narrative automate photo culling?](https://help.narrative.so/en/articles/17659541-does-narrative-automate-photo-culling) |

Introduction pattern: the AI is not configured before it is used. Everything starts with defaults (Balanced, Scene rank, Key people by detected type, stacking off) and the settings live in Preferences or on the control itself (filter, info panel). The only question put to the user appears at the moment it matters, the first time a duplicate is reached.

Analysis runs on the computer itself: "Processed on your computer. Nothing is uploaded." Content is uploaded only if "Help improve Narrative" is turned on or when training a Personal AI Preset ([How does Narrative use your photos?](https://help.narrative.so/en/articles/7337412-how-does-narrative-use-your-photos)).

## 3. The full flow: from cull to ratings, colours and tags, and on to Lightroom

| Step | What the person does | Source |
|---|---|---|
| 1. Wait for analysis | "Wait for it to finish before you rely on Scenes or assessments." | [Quickstart Tutorial](https://help.narrative.so/en/articles/11069214-narrative-quickstart-tutorial) |
| 2. Walk through scenes | Sort by Scene rank, look at the top candidate, check faces and focus or Close-ups, compare, rate the keepers and move to the next scene (←/→ between scenes, ↑/↓ between photos). You can keep several, a lower-ranked one, or none. | [Use Scenes and rank ordering](https://help.narrative.so/en/articles/8119179-use-scenes-and-rank-ordering-in-narrative), [Quickstart Tutorial](https://help.narrative.so/en/articles/11069214-narrative-quickstart-tutorial) |
| 3. Inspect | Loupe (**E**, the default view) with a filmstrip showing category and rank in the scene. **Space** zooms to the main face; ←/→ between faces; ↑/↓ changes photo at the same zoom. **/** opens Close-ups with face crops. | [Using Loupe View](https://help.narrative.so/en/articles/13136064-using-loupe-view-in-narrative), [Zoom and Close-ups](https://help.narrative.so/en/articles/7337371-zoom-and-close-ups-in-narrative) |
| 4. Compare | Survey Mode (**N**): up to 12 photos, or faces from up to 6. With a single photo selected it opens its whole scene. Removing a photo from Survey neither rates nor deletes it. | [Survey Mode](https://help.narrative.so/en/articles/7337370-compare-photos-side-by-side-with-survey-mode) |
| 5. Decide | 1–5 stars, 0 clears; 6/7/8/9/P colours; **T** tag; **X** reject; **U** clears tag or reject. Rejecting does not delete. Optional auto-advance (Preferences → General or Caps Lock). | [Use Ratings to Select your Images](https://help.narrative.so/en/articles/7337367-use-ratings-to-select-your-images), [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences) |
| 5b. Decide in bulk (optional) | Photo → Auto-rate via First Pass…: for each category, stars, colour, tag/reject, keep, or clear. Defaults to "Keep current rating"; at least one must change to enable **Apply Ratings**. It can be opened while First Pass is still assessing, but not applied. It remembers the last settings. It can overwrite existing ratings; undoing after applying is not documented. | [Auto-rate your photos with AI First Pass](https://help.narrative.so/en/articles/17671976-auto-rate-your-photos-with-ai-first-pass) |
| 6. Filter and count | Filter by the chosen ratings; each value shows its count. "Filtering only changes what you see." **Clear** restores everything. | [Using filters](https://help.narrative.so/en/articles/7337373-using-filters-in-narrative), [AI First Pass](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments) |
| 7. Saving | Automatic. RAW → XMP sidecar; JPEG → inside the file. Scenes, scores, assessments and faces stay in the local database, not in XMP. "Narrative's automatic saving isn't a backup." | [How does Narrative save my progress?](https://help.narrative.so/en/articles/7337375-how-does-narrative-save-my-progress) |
| 8. Ship + Edit | **⌘E**: confirm selection and count, choose Lightroom Classic or CC, choose a catalogue (recent, existing or new) and optionally an AI Preset. Lightroom opens its import window with the photos selected; most people use **Add**. Photos already in the catalogue are skipped with a notice. | [Send images to Lightroom on Mac](https://help.narrative.so/en/articles/7337386-send-images-from-narrative-to-lightroom-on-mac) |
| 9. What reaches Lightroom | Lightroom Classic and CC read stars, colours, tags and rejects. Capture One ignores tags and rejects. Narrative does not export final JPEGs. | [Use Ratings](https://help.narrative.so/en/articles/7337367-use-ratings-to-select-your-images), [Tags or reject labels not visible](https://help.narrative.so/en/articles/7337393-my-editing-program-can-t-see-the-tags-or-reject-labels-i-apply-in-narrative), [Getting Started](https://help.narrative.so/en/articles/7337363-getting-started-with-narrative) |
| 10. Round trip | Read Metadata from File / Save Metadata to File in Lightroom Classic overwrite in one direction or the other. "Either one can overwrite newer work." Re-shipping photos already in the catalogue does not update them. | [Sync metadata safely between Lightroom Classic and Narrative](https://help.narrative.so/en/articles/7337388-sync-metadata-safely-between-lightroom-classic-and-narrative) |

Duplicate stacks affect delivery: only the visible photo in each stack is shipped, also with filters on; to ship all of them you must unstack or select them ([Stack near-identical duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative)).

## 4. Background processing

| Aspect | What is documented | Source |
|---|---|---|
| Indicator | The project tab shows a spinner and a thin bar; on hover, "Project processing (45% complete)". The percentage covers the whole scan (photo details, faces, people, duplicates). When done: "Project processing complete". | [Create a new Narrative project](https://help.narrative.so/en/articles/7337384-create-a-new-narrative-project) |
| Duplicates | Icon in the status bar during their scan. | [Stack near-identical duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative) |
| Thumbnails | "Thumbnails appear as each photo is ready." Grey crossed-out means not found, still processing, or unsupported format. | [Images are not loading or show gray thumbnails](https://help.narrative.so/en/articles/7337391-images-are-not-loading-or-show-gray-thumbnails) |
| What you can do meanwhile | You can start culling "straight away": review, rate and ship. But Scenes and assessments are not reliable until it finishes. Auto-rate can be opened and configured, not applied. Exactly which actions remain available is not documented. | [Create a new Narrative project](https://help.narrative.so/en/articles/7337384-create-a-new-narrative-project), [Quickstart Tutorial](https://help.narrative.so/en/articles/11069214-narrative-quickstart-tutorial), [Auto-rate](https://help.narrative.so/en/articles/17671976-auto-rate-your-photos-with-ai-first-pass) |
| Wait or not | "If Narrative is still responding, let it keep going before deciding it's stuck." Recommends closing Lightroom, Photoshop and browsers; working from a card or an old drive slows it down. | [Narrative is running slowly](https://help.narrative.so/en/articles/7337397-narrative-is-running-slowly-or-is-unresponsive-what-can-i-do) |
| Persistence | Assessments are kept after the first run: you can close the project and come back without rerunning it. On another computer, Scenes, assessments and People are recalculated; ratings, colours, tags and rejects travel with the file. | [How does Narrative save my progress?](https://help.narrative.so/en/articles/7337375-how-does-narrative-save-my-progress), [Sync across devices](https://help.narrative.so/en/articles/7337376-can-narrative-sync-across-multiple-devices) |
| Several projects | Not documented. | (absent from the sources above) |
| ETA | Not documented; percentage only. | [Create a new Narrative project](https://help.narrative.so/en/articles/7337384-create-a-new-narrative-project) |

## 5. How it explains why a photo got an assessment

| Mechanism | What it shows | Source |
|---|---|---|
| First Pass tooltip | Hovering over the hexagon or scene bar: category, position in the scene ("1 of 4 in scene") and a short explanation. "Hover over an assessment to see why the photo got it." The content of that explanation is not detailed. | [AI First Pass](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments), [Using Loupe View](https://help.narrative.so/en/articles/13136064-using-loupe-view-in-narrative) |
| Per-face indicators | Separates two signals (eyes/expression and focus) for each face; tooltip with a short explanation and a focus score out of 10. Stresses that these are different measurements: "a face can be in focus while its eyes are closed". | [Face and Focus Assessments](https://help.narrative.so/en/articles/7337369-face-and-focus-assessments) |
| What was not assessed | Background faces deliberately get no indicator (black frame on hover). "A face without an indicator hasn't been checked, so it isn't necessarily sharp or eyes-open." In Close-ups: "A face that isn't in Close-ups hasn't been checked." | [Face and Focus Assessments](https://help.narrative.so/en/articles/7337369-face-and-focus-assessments), [Zoom and Close-ups](https://help.narrative.so/en/articles/7337371-zoom-and-close-ups-in-narrative) |
| Signal limits | Focus is measured on the embedded preview, not the full RAW; a small preview can inflate the score. Shooting RAW+JPEG helps. | [Why does an out-of-focus image have a high focus score?](https://help.narrative.so/en/articles/7337398-why-does-an-out-of-focus-image-have-a-high-focus-assessment-score) |
| Creative intent | "Sharp isn't always the goal." "No First Pass assessment decides whether a photo is artistically good." Recommends reviewing alternatives in each scene, clearing filters periodically, and including photos without a score. | [Photos without faces or with creative blur](https://help.narrative.so/en/articles/17659545-how-does-narrative-assess-photos-without-faces-or-with-creative-blur), [AI First Pass](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments) |
| Disagreement | No in-app correction is documented; you are asked to write to support with an example and the expected result. | [Face and Focus Assessments](https://help.narrative.so/en/articles/7337369-face-and-focus-assessments) |

What is missing: no source documents which concrete features lead to a First Pass category, nor a view that lists the reasons in a structured way.

## 6. Advanced controls that stay visible but approachable

| Technique | Documented example | Source |
|---|---|---|
| Sensible defaults, adjust later | Balanced, Scene rank, Key people by detected type; no questions when creating the project. | [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences), [Shoot Type Detection](https://help.narrative.so/en/articles/15453836-shoot-type-detection) |
| State the setting's scope next to the setting | Strictness "changes how critical First Pass is, not how many photos it keeps"; filtering "only changes what you see"; changing the view "doesn't change your ratings". | [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences), [AI First Pass](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments), [Using Loupe View](https://help.narrative.so/en/articles/13136064-using-loupe-view-in-narrative) |
| Filters that appear when they make sense | By default only First Pass and Focus (and People on Mac); stars, colours and tags appear once used. Camera, date or lens are greyed out when every photo matches. **Manage filters** for the rest. | [Using filters](https://help.narrative.so/en/articles/7337373-using-filters-in-narrative) |
| Counts on every filter | Each category and rating shows how many photos match the current view. | [Using filters](https://help.narrative.so/en/articles/7337373-using-filters-in-narrative), [AI First Pass](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments) |
| Adjustable density | Full, minimal or hidden assessments on thumbnails; which indicators on the main photo and in Close-ups; via right-click in Loupe. | [Preferences](https://help.narrative.so/en/articles/7337366-customise-narrative-with-preferences), [Using Loupe View](https://help.narrative.so/en/articles/13136064-using-loupe-view-in-narrative) |
| Settings on the control they affect | Key people in the People filter's ⋮ menu, with an info dot; shoot type in Shot Info; stacking on the stack itself. | [Key People Highlighting](https://help.narrative.so/en/articles/15454134-key-people-highlighting), [Shoot Type Detection](https://help.narrative.so/en/articles/15453836-shoot-type-detection), [Stack duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative) |
| Ask at the right moment | Stacking is offered on reaching the first duplicate and the answer is remembered. | [Stack duplicates](https://help.narrative.so/en/articles/18538232-stack-near-identical-duplicates-in-narrative) |
| Automation as an explicit action | Auto-rate starts at "Keep current rating", requires a change to enable, and warns about overwriting. | [Auto-rate](https://help.narrative.so/en/articles/17671976-auto-rate-your-photos-with-ai-first-pass) |
| Warnings next to the risk | "Don't erase or format the card if any destination is incomplete"; "Keep the XMP files with your photos". | [Ingest from a Memory Card](https://help.narrative.so/en/articles/7337385-import-ingest-your-images-directly-from-a-memory-card), [Quickstart Tutorial](https://help.narrative.so/en/articles/11069214-narrative-quickstart-tutorial) |
| Plan visible on the control | On Lite, the Close-ups button shows "upgrade required" instead of being hidden. | [Zoom and Close-ups](https://help.narrative.so/en/articles/7337371-zoom-and-close-ups-in-narrative) |

## Gaps in the documentation

- Contents and steps of the onboarding checklist.
- Whether a sample project exists (it appears in no source).
- Which concrete actions are blocked or degraded while the project processes, and what happens to Scenes and assessments when photos are added.
- Processing several projects at once, and time estimates.
- The text of First Pass explanations and the features that determine a category.
- How to undo an applied Auto-rate.
- Manual scene editing.

## What transfers to Fixer and what doesn't

Statements about Fixer rest on [photo-review-workflow-patterns.md](photo-review-workflow-patterns.md). What follows are hypotheses to test, not conclusions.

**Transfers:**

- **Start without configuring.** Narrative asks nothing before the first cull; everything starts with defaults and is adjusted where it is used. In Fixer, the person could see photos and a first result with a starter perspective before writing their own criteria, as long as it is clear that this perspective is a starting point and not their criteria.
- **Say what each setting does not do.** Sentences like "changes how critical it is, not how many photos it keeps" or "filtering only changes what you see" can be adopted as-is for Fixer's controls: rule, threshold, filter, manual send.
- **Progress where the work is.** The percentage lives on the project tab, thumbnails appear as they are ready, and there is a completion message. This fits the hypothesis already recorded that the queue should not be the only useful place during the wait, without inventing an ETA.
- **Prepare now, apply when done.** Auto-rate can be configured during analysis but applied only at the end. It is a model for letting the person write or adjust a profile while the cache completes, if Fixer's backend respects that order.
- **Separate signals and explicit "not assessed".** Eyes and focus are distinct indicators, and a face without an indicator is declared "not checked", not fine. In Fixer, each dimension or question of a perspective should show its own result, and a filtered or unscored photo must be distinguishable from an approved one.
- **Bulk automation as an explicit action.** Auto-rate starts at "keep current", requires a change, and warns that it overwrites. This applies to any bulk star write to Lightroom from Fixer.
- **Filters with counts that appear when they help.** Useful for the review tray and per-perspective results.
- **Ask at the right moment.** A decision that only matters at a certain point (like stacking) is asked there and remembered.

**Does not transfer:**

- **A generic strictness control.** Ruthless/Balanced/Cautious works because Narrative has a single criterion of its own. Fixer evaluates against criteria the photographer writes; a single slider does not replace dimensions, questions, scales and rules.
- **Opaque explanations.** Narrative offers only a short tooltip and points to support on disagreement. Fixer has descriptions and per-question answers; it should show that evidence, not reduce it to a coloured category.
- **Local scene rank as the main result.** Already ruled out in the earlier document: Fixer's score and its percentiles are not equivalent to a local rank.
- **Card ingest and backups.** Fixer connects an existing catalogue; it does not copy files.
- **Ship + Edit as the delivery step.** Narrative sits before Lightroom and hands it photos to import. Fixer works on an existing catalogue and writes stars into it; its risk is overwriting in the catalogue, not importing. What does transfer is the warning that syncing in either direction can clobber newer work.
- **Onboarding checklist as a proven pattern.** Its existence is documented, not its contents or its effect. On its own it does not justify a checklist in Fixer.

---

Created using Anthropic Claude. Keep this on internal versions until a person has reviewed and verified the content against the linked sources.
