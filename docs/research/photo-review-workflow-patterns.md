# Documented photo review patterns applicable to Fixer

Research consulted on 5 November 2026. The question is which interactions could reduce effort when assessing, correcting and recovering photos in Fixer. It does not judge which app has better UX, nor does it propose equivalent capabilities where the domain differs.

## Method and limits

We consulted official documentation for Photo Mechanic, Narrative and Aftershoot. The pages were found with web search and read through Jina Reader, following the `agent-reach` web route. Exa via `mcporter` is not configured in this session; it returned `Unknown MCP server 'exa'`. No tools were installed and no settings were changed. We did not operate these products, run interviews or measure user times. A documented interaction is evidence that it exists; its usefulness for Fixer is a hypothesis that needs a task test.

The current guides include product descriptions and screenshots. Commercial speed claims are not used as evidence of improvement. Plan, pricing and operating system details are outside the analysis.

## Starting point to keep

The comparison must not present features Fixer already has as improvements. Its current editor expresses the rule as a sentence and shows the low/high bands over per-level buttons; moving it to numeric inputs would remove useful visual information. You can check this in [CullingProfileRuleFields.tsx](../../apps/visualizer/frontend/src/components/cull/CullingProfileRuleFields.tsx). Combined analysis, the modal detail view with navigation/keyboard and the Mirror/Advisor journeys are also part of the current baseline, not discoveries of the prototype.

The research opportunities are task continuity, photographic evidence of a rule's effect and the link between a job and its results. Exploring these improvements does not require replacing those components.

## Photo Mechanic

| Documented interaction | What it offers as a reference | Limit for Fixer |
|---|---|---|
| Ingest works in the background. By default it opens a contact sheet once files have been copied, while the operation continues. Opening it in the background is also an option. | Partial availability can have a concrete place to work; it does not depend only on a progress bar. | Ingest copies files. Fixer connects a catalog and prepares previews/indexes; it must not adopt by analogy a flow of copies, multiple imports or partial analysis permissions. [Official source: Ingesting Photos](https://docs.camerabits.com/support/solutions/articles/48000207409). |
| In 2-Up one photo stays as the reference and only the active pane changes when navigating. You can make the candidate the new reference. | Comparing does not require remembering the previous image or replacing both sides at once. | It does not show that 2-Up should be the main mode for the whole archive. It suits a stack or a deliberate comparison, not forcing a winner to be chosen every time. [Official source: Viewing 2-Up Previews](https://docs.camerabits.com/support/solutions/articles/48000340032). |
| Preview combines photo, strip, info and navigation; it lets you hide panels and change the strip's orientation. | The same place supports inspection and focus without leaving the set of photos. | The type of container does not prove an advantage over Fixer's current modal. Large photo and kept context are properties you can test in both. [Official source: The Preview Window](https://docs.camerabits.com/support/solutions/articles/48001144384-the-preview-window). |

**Hypothesis for Fixer:** keep the person in the working set, with previews available during preparation when the backend allows it; when comparing alternatives in a stack, pin a reference and step through candidates without losing it. The queue can stay accessible for diagnosis, but it should not be the only useful destination while waiting.

## Narrative

| Documented interaction | What it offers as a reference | Limit for Fixer |
|---|---|---|
| Scenes groups similar images. Its guide suggests reviewing the composition of the first candidate, checking focus/faces, comparing alternatives, marking the chosen ones and moving to the next scene. It lets you keep several, a lower-ranked one or none. | The unit of review is a moment with alternatives; a move-forward action can respect that unit. | Fixer's stacks and its similarity suggestions have their own contracts. Do not assume every similarity equals a single scene, or that a stack requires a single final photo. [Official source: Scenes and rank ordering](https://help.narrative.so/en/articles/8119179-use-scenes-and-rank-ordering-in-narrative). |
| First Pass shows category, position within the scene and a contextual explanation. A rank compares within that scene, not the whole project. Assessments do not reject or delete on their own; a choice is saved through ratings, colours or tags. | The machine's assessment and the photographer's decision can be told apart without removing the evidence from where the photo is viewed. | Fixer does have automatic culling and permanent manual send. We do not propose turning it into a fully manual picker. Its final score and its archive percentiles are not equivalent to Narrative's local rank either. [Official source: AI First Pass Image Assessments](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments). |
| First Pass strictness is set among three options. It changes the distribution of categories; it does not fix a percentage of kept photos. Filters have counts and only change what is visible. | The interface makes explicit what a preference affects and what it does not. | A generic strictness control does not replace the dimensions, questions, scales, rules and perspectives the user authors in Fixer. [Official source: AI First Pass Image Assessments](https://help.narrative.so/en/articles/7337372-ai-first-pass-image-assessments). |

**Hypothesis for Fixer:** show on the photo itself which signal triggered the filter and keep immediate access to alternatives and context. A review tray must say why it contains those photos: sent manually, filtered by a profile, flagged frames or decisions affected by a rule. Do not call it "AI uncertainty" if the backend does not provide that measure.

## Aftershoot

| Documented interaction | What it offers as a reference | Limit for Fixer |
|---|---|---|
| Loupe centres a candidate and keeps its duplicates in a carousel. It lets you step through them and change the chosen one; a shortcut swaps the ratings and colours of the selected one and the alternative. | Correcting a selection happens while seeing its alternatives, without first opening a grouping manager. | Swapping ratings and colours does not match Fixer's contract: changing the representative, sending manually and writing stars to Lightroom are different actions. [Official source: Grid, Loupe and Survey Mode](https://support.aftershoot.com/en/articles/9189985-using-grid-loupe-and-survey-mode-views). |
| Review exposes automatic selection and review categories, plus duplicates, unrated and manual selections. The same article places them next to the photos and their relevant faces. | Results can be presented as working sets with a reason, not as a table of technical operations. | The sources describe categories that vary by mode. Do not transfer names like Maybes, and do not treat Fixer feedback as if it automatically changed a verdict. [Official source: Grid, Loupe and Survey Mode](https://support.aftershoot.com/en/articles/9189985-using-grid-loupe-and-survey-mode-views). |
| It distinguishes automated culling, with an initial selection to review, from assisted culling, where it groups duplicates and the photographer chooses. Automated preferences include technical categories and let you change settings and repeat the cull. | It lets you clearly separate who makes the initial selection and what help the machine provides. | It does not follow that Fixer needs two new modes. Its rules can redecide saved answers without inference; copying a general Restart is not advisable if the change only needs that operation. [Official source: Automated Culling preferences](https://support.aftershoot.com/en/articles/6508163-setting-your-ai-automated-culling-preferences-in-aftershoot). |

**Hypothesis for Fixer:** corrections to a photo or representative can end in the same context, with the result and the related job visible. Avoid making the person translate a photographic intent into several setup or maintenance operations.

## What these references do not solve

- No source reviewed shows how to design Fixer's full authorship of perspectives. Editing questions, levels, rubrics and rules needs its own research and tests. A collection of sliders is not a valid replacement.
- Within this scope we found no evidence of a feature equivalent to the photographic signature and rediscovering the archive by perspective. Do not justify that journey by copying a single-session culling screen.
- We found no evidence to claim that removing the modal will improve the UX. The criterion must be keeping selection, filters, position, alternatives and access to decisions while the photo fills the main surface.
- Nor can we conclude that showing partial progress allows analysing before the cache is complete. The interface must respect Fixer's real backend requirements.
- The sources do not prove training from every click. Feedback, preference settings, rankings and training are different mechanisms.

## Design questions worth testing

These are evaluation proposals for Fixer, not results already shown:

| Task | Improvement hypothesis | Evidence the test must produce |
|---|---|---|
| Find a better alternative within a stack and change the representative. | A large candidate, accessible alternatives and a fixed reference reduce memory load and context jumps. | Complete the action and undo it without leaving the set; check that stars or manual send are not changed by accident. |
| Understand a filtered photo and decide whether to send it for description and scoring. | Profile/forecast evidence and an action with an explicit effect next to the photo reduce the need to check setup. | The person can explain why it was filtered and tell agreement apart from manual send; they return to the same review position. |
| Adjust a rule in a profile. | Showing the photos whose decision would change, with before/after and saved readouts, makes the rule's effect visible. | Review affected cases and confirm scope without inference; the new text of a question is told apart from a rule change. |
| Prepare the catalog while other photos are available. | The wait has a place to keep working and a clear action when it finishes. | Continue a valid task, find the right job and open its results without rebuilding filters or selection. Do not invent an ETA. |

The improvement must be tested against the current app with the same photos, rules and tasks. Record misreadings, lost context and repeated decisions. Clicks and time can accompany those observations; on their own they do not show a better photographic decision.
