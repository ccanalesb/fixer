# Fixer UX investigation: effort, continuity and photographic decisions

Date: 2026-11-05. Desk research on the product and journey tracing in code. It complements the visual review in Brave recorded in [the inventory](../prototypes/new-user-ux-review/capability-map.html). It is not a user study or a comparative speed measurement.

## Working conclusion

The next proposal should keep what already makes reviewing photos easy and reduce the work of coordinating setup, runs and results. The earlier inventory identifies capabilities; it does not show a UX improvement. A different navigation or more screens do not solve that work on their own.

What sets Fixer apart is that the photographer decides the culling criteria, uses other perspectives to describe and score, and finds strengths and forgotten work in their archive. Other products' technical selection patterns do not replace that authorship.

## What to keep

- Combined analysis already exists. Do not present running stages in sequence as a new feature. [AnalyzeTab](../../apps/visualizer/frontend/src/components/processing/AnalyzeTab.tsx).
- The modal already brings together the photo and its Culling, AI, Lightroom, File and Stack tabs. A replacement must show an advantage in tasks, not just look different. [ImageDetailModal](../../apps/visualizer/frontend/src/components/image-view/ImageDetailModal.tsx).
- The current rules already show visual bands per level for fail/strong. The prototype replaced that view with numeric fields and lost a visual aid that must be kept. [CullingProfileRuleFields](../../apps/visualizer/frontend/src/components/cull/CullingProfileRuleFields.tsx).
- Saving a definition without a run and saving it with culling are already separate actions; rules have their own redecide. [CullingProfileEditor](../../apps/visualizer/frontend/src/components/cull/CullingProfileEditor.tsx).
- Mirror and Advisor already separate signature and recommendations. Advisor already includes reasons, date, load more and navigation within the set. [AdvisorPanel](../../apps/visualizer/frontend/src/components/identity/AdvisorPanel.tsx).

## Verified external patterns

Lightroom keeps selection and filters across views and lets you compare a reference with candidates; its Smart Collections gather images by rules. Background activity has a monitor with cancellation. These mechanisms keep the working set while the tool changes. They are documented behaviours, not evidence that they are always easier. Sources: [compare and filters](https://helpx.adobe.com/lightroom-classic/desktop/viewing-photos/browse-compare-photos.html), [collections](https://helpx.adobe.com/lightroom-classic/desktop/organize-photos-in-lightroom-classic/photo-collections.html), [activity](https://helpx.adobe.com/lightroom-classic/desktop/workspace/workspace-basics.html).

Assisted Culling lets you adjust focus thresholds and review picks, rejects or all photos within a folder or collection. The useful transfer to Fixer is exploring the effect of a condition next to the images. Its technical criteria do not represent the aesthetic questions the Fixer user defines. [Official documentation](https://helpx.adobe.com/lightroom-classic/desktop/organize-photos-in-lightroom-classic/assisted-culling.html).

Photo Mechanic, Narrative and Aftershoot are researched in [photo review patterns](photo-review-workflow-patterns.md), with official sources and transfer limits. Their patterns contribute review during preparation, a fixed reference, separation between assessment and choice, and alternatives from the same group next to the main image. They do not justify copying their imports or turning Fixer into mandatory manual selection.

## Concrete friction in Fixer

### Fixing a block interrupts the intent

`useCullingGate` temporarily holds the enqueue and lets you continue when a parked endpoint is reactivated. However, `StageFixLink` calls `onCancel` when the user navigates to fix questions or providers. The attempt is not kept pending to resume it. Also, dates, minimum rating and selected perspectives live in AnalyzeTab's local state; Tabs mounts only the active content. Switching tabs unmounts that form.

Sources: [gate](../../apps/visualizer/frontend/src/components/cull/useCullingGate.tsx), [fix](../../apps/visualizer/frontend/src/components/cull/CullingStageDialog.tsx), [form](../../apps/visualizer/frontend/src/components/processing/AnalyzeTab.tsx), [Tabs](../../apps/visualizer/frontend/src/components/ui/Tabs/Tabs.tsx).

**Hypothesis:** keeping a draft of the request and offering to return to it after fixing the block avoids rebuilding the scope. Resuming must show the scope and require the start action; never run inference silently because a provider was saved.

### A rule's effects are translated into photos outside its editor

The editor offers rules, bands and saving with redecide. The confirmation returns pipeline information and a link to the queue. That information offers no visual review of the set whose decision would change.

Sources: [editor](../../apps/visualizer/frontend/src/components/cull/CullingProfileEditor.tsx), [save note](../../apps/visualizer/frontend/src/components/cull/PipelineSavedNote.tsx).

**Hypothesis:** keeping the visual bands and showing a gallery of affected photos lets you calibrate a rule by its consequences. Each photo appears once with its saved decision and proposed decision, and the relevant dimension and level; filters for those that would pass and those that would stop passing. The preview must state which readouts and versions it uses. A question edit requires inference and cannot produce that same valid preview from answers to the previous text.

### Creating a job leaves no direct path to its result

Analyze shows a temporary confirmation with a job identifier. The pipeline change note links to the general queue, even though it receives a jobId. This tells you a job exists, but it shifts to the user the task of finding it and relating it to the photos.

Sources: [AnalyzeTab](../../apps/visualizer/frontend/src/components/processing/AnalyzeTab.tsx), [PipelineSavedNote](../../apps/visualizer/frontend/src/components/cull/PipelineSavedNote.tsx).

**Hypothesis:** a status tied to the set and to the specific job, with access to its results, reduces administrative searching. The full queue is still needed for logs, failures, cancellation and retry. Do not present a partial result as final or introduce a pause/resume that does not exist.

### Missing live state can look like no changes

The Lightroom query catches errors by returning null. The view then falls back to catalog data and can show no rating without making clear that the live query failed.

Source: [LightroomTab](../../apps/visualizer/frontend/src/components/image-view/tabs/LightroomTab.tsx).

**Hypothesis:** separating known values, last read and query unavailable helps decide whether to trust a mark or retry its query. Writing still protects manual changes; this proposal does not authorise overwriting them.

## Researching the whole product without designing another menu

| Journey | Question the design must answer | Evidence of improvement to collect |
|---|---|---|
| Connect and prepare the archive | What useful work can they do with the available previews while preparation continues? | They recognise what is ready and what is waiting; they are not held captive in import. The full-catalog analysis preflight is still a current constraint. |
| Define criteria | Can they anticipate a rule's effect and tell it apart from changing questions or rubrics? | They correctly identify the type of change, the affected photos and whether there will be inference. |
| Run and fix | Can they fix a dependency without redoing the request? | They keep exactly the scope, lenses and options; no unexpected or duplicate jobs. |
| Review and correct | Can they explain a reject, compare it with its group and send it forward without confusing feedback with verdict? | Correct decision, context kept, and an undo or protection action where it applies. |
| Signature and rediscovery | Can they find relevant older work and understand which perspective makes it stand out? | They locate relevant candidates and explain why, without treating scores from different lenses as equivalent. |
| Lightroom and recovery | Do they know what was written, what could not be queried and what they can undo? | They correctly predict the effect of write/retry/undo and keep their manual changes. |

## What to prototype and how to compare it

1. **Continuity of a request.** Choose dates and lenses, hit an unavailable model, fix the assignment and return to the same draft. Compare the current app with a fix that keeps the intent. It is a cross-cutting improvement that does not require another navigation architecture.
2. **Visual calibration of a rule.** Use saved readouts from a sample and explore fail/strong, conditions and scales. Show only the images affected by the difference between the saved rule and the draft. Keep current data and verdicts intact until applying.
3. **Photo review.** Compare the current modal and a modal-free alternative using the same images, groups and tasks. Measure context retention, ease of comparing and access to reasons. Preferring a layout is not enough to declare it the winner.

For each comparison record: correct completion, lost scope, repeated decisions, returns to setup, interpretation of status, unexpected jobs and task time. There are no baseline values or measured reductions yet. The main criterion is completing the task and understanding its consequences; counting clicks is secondary.

Full authorship of profiles, scales, forecast and perspectives stays available. Complexity is revealed when it serves a decision, without replacing it with a recipe picker or adding a mandatory manual approval step for each photo.

## Limits of this investigation

The code friction above is behaviour tracing, not production reproductions of inference or Lightroom writes. The four blocked screens recorded in the visual review need a working session before full comparisons. The competing apps were not installed or tested directly. The sources show existing patterns; their benefit in Fixer remains a hypothesis to test.

Exa is not configured in mcporter. Jina Reader returned an access error for Adobe; the lookup was completed with web search and reading of official documentation. No tools were installed and no providers were changed.
