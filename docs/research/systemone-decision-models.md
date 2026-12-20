# Local System One decision models for Fixer's culling stages

Date: 2026-12-20. Desk research resolving [#631](https://github.com/ccanalesb/fixer/issues/631), part of map [#592](https://github.com/ccanalesb/fixer/issues/592). Read-only: no model downloads, no production changes, and every database query below ran with `PRAGMA query_only=ON`. Licence, benchmark and capability facts come from primary sources — the arXiv papers, the Hugging Face model and dataset cards, the GitHub repos, and the merged llama.cpp pull request.

## Working conclusion

The open ecosystem already speaks Fixer's dialect. Fixer's culling stages reach models only through `POST /v1/systemone` with `{model, state, images, questions}` ([ADR-0021](../adr/0021-system-one-decision-model-contract.md)), and three open options answer that shape: llama.cpp's merged `/v1/systemone` endpoint (request shape identical to TypeSafe's; "existing clients only need a new base URL"), JEV-27B-VL behind a thin adapter, and the Jeff serving stack (text-state only, so not enough for photo questions on its own).

The binding constraints are licence and data, not contract. Every Jeff model is CC BY-NC 4.0 (non-commercial) and OpenJev is CC-BY-NC-4.0; the commercially clean options are JEV-27B-VL (Apache-2.0), the llama.cpp-served laya/lev/kev/julia-1 models (Apache-2.0), and this-that-model-1.0 (MIT, text-only). And the fine-tune path the ticket hopes for is closed today: Fixer has recorded zero rows of human disagreement feedback — 2 `set_aside_by_hand` actions across both databases — while the 150k+ stored stage answers are model outputs, usable only as teacher labels that would reproduce laya, not replace it with human judgment.

OmniDecisionBench's discrete-vs-ordinal split does not map cleanly onto Fixer's questions: both stages emit ordinal level probabilities (7/10-level sets; 10-level score questions) plus binary `noul` excusals, and no published benchmark covers aesthetic photo grading. The quality question can only be answered by a newly curated held-out set of photos with human verdicts, compared against the laya baseline.

## The contract Fixer already speaks

Culling reaches a model only through System One: one request per photo per stage, every question answered with its probabilities ([ADR-0021](../adr/0021-system-one-decision-model-contract.md)). The question types are `choice`, `score` and `noul` ([question.ts](../../apps/visualizer/backend/src/systemone/question.ts)); `state` is `""` for this app's endpoint and images go as data URLs or raw base64 ([client.ts](../../apps/visualizer/backend/src/systemone/client.ts)). The current models are `thaitea/laya-vision@8b318c99…` for both culling-profile stage versions and `laya-new@sha256:d79530ab…` for Score forecast (stage versions in both databases).

Stage question shapes, read from the databases and [forecast-questions.ts](../../apps/visualizer/backend/src/cull/forecast-questions.ts):

- **Culling profile**: level sets of 7 or 10 levels per dimension; the rule bands them into fail/strong (`level_sets` in the current pipeline setting, e.g. `{7: fails_at_most 3, strong_at_least 6}`).
- **Score forecast**: four 10-level questions — Framing, Compositional Cleanliness, Environmental Context Legibility, Interpretive & Human Charge (`score_forecast_question_versions`) — each with a `noul` excusal question. Thresholds in the current pipeline setting: filter threshold 0.111, `high_from_level` 8, `excused_at` 0.5, applied in [decide.ts](../../apps/visualizer/backend/src/cull/decide.ts).

Both stages are therefore ordinal level readouts feeding rule thresholds, not free-choice classification.

## Q1 — Contract fit: can these models answer Fixer's photo questions?

**Jeff 1.1** serves the TypeSafe "System One" request format through its own stack ([github.com/j-geuter/Jeff](https://github.com/j-geuter/Jeff), Docker, v1.3.0): one forward pass reads answer letters from last-token logits, calibrated probabilities over declared options, up to 256 options, 8,192-token inputs, no generated text ([arXiv 2610.17205](https://arxiv.org/abs/2610.17205)). The state is text. Fixer's stages send images, so Jeff cannot answer photo questions as-is — it would need either a text description of each photo or a vision model in front of it.

**JEV-27B-VL** ([huggingface.co/autotrust/JEV-27B-VL](https://huggingface.co/autotrust/JEV-27B-VL)) is the only verified multimodal open decision model: a Qwen3.8-27B base with a System 1 LoRA adapter, a `state` list mixing text and images as data URLs, and `POST /v1/decide` with `noul`, `score` (0–5) and `choice` (2–256 options) kinds. Its endpoint path and kinds differ from Fixer's `/v1/systemone` shape, so a thin adapter is needed — the question semantics map, the transport does not.

**llama.cpp** merged a native `/v1/systemone` API on 2 Oct 2026 ([PR #29818](https://github.com/ggml-org/llama.cpp/pull/29818)): request `{state, questions, images}`, question types `choice`/`noul`/`score`, vision input for models that support it (with `--mmproj`). The [ggml-org announcement](https://huggingface.co/blog/ggml-org/decision-models-in-llamacpp) states the API follows TypeSafe's System One format, so existing clients only need a new base URL. Pre-converted GGUFs ship for five models: `laya` (Apache-2.0 — the same model family Fixer already serves), `julia-1` (Apache-2.0, text), `lev` (Apache-2.0), `openjev` (CC-BY-NC-4.0, image-text-to-text, vision-capable) and `kev-4b` (Apache-2.0).

**Verdict: contract fit exists without code changes via llama.cpp; JEV-27B-VL needs a small adapter; Jeff is text-state only and cannot serve photo questions directly.**

## Q2 — Licence

| Item | Licence | Source |
|---|---|---|
| Jeff 1.0 and 1.1 weights (Large, Medium, Qwen-4B, Qwen-27B) | CC BY-NC 4.0 — non-commercial | [HF API tags](https://huggingface.co/api/models?author=jgeuter); [Jeff-1.1-Large card](https://huggingface.co/jgeuter/Jeff-1.1-Large) |
| Jeff serving code | Apache-2.0 | [github.com/j-geuter/Jeff](https://github.com/j-geuter/Jeff) |
| OpenDecisions dataset | CC-BY-SA-4.0 | [dataset card](https://huggingface.co/datasets/jgeuter/OpenDecisions) |
| DecisionBank dataset | "mixed" — each row carries its own `source_license` | [dataset card](https://huggingface.co/datasets/jgeuter/DecisionBank) |
| JEV-27B-VL | Apache-2.0 | [model card](https://huggingface.co/autotrust/JEV-27B-VL) |
| this-that-model-1.0 | MIT | [model card](https://huggingface.co/flock-io/this-that-model-1.0) |
| llama.cpp | MIT | [github.com/ggml-org/llama.cpp](https://github.com/ggml-org/llama.cpp) |
| laya / julia-1 / lev / kev GGUF | Apache-2.0 | [HF API](https://huggingface.co/api/models/ggml-org/Laya-GGUF) etc. |
| OpenJev-GGUF | CC-BY-NC-4.0 | [HF API](https://huggingface.co/api/models/ggml-org/OpenJev-GGUF) |

The Jeff weights' non-commercial terms are not an artefact of one card: all nine Jeff checkpoints on the author's account are tagged `cc-by-nc-4.0`, and the training data includes research-only sources. DecisionBank is the subtle one — its licence is explicitly "mixed", rebuilt from public datasets (the decider mixture over CLINC, MNLI, MMLU-aux and similar) with Qwen3.8-27B teacher labels and human-annotated parts; reusing it for Fixer training would require per-row licence checks.

**Verdict: for commercial distribution, the clean options are JEV-27B-VL, the llama.cpp-served laya/lev/kev/julia-1 models, and this-that-model-1.0 (text-only). Jeff and OpenJev are usable only for non-commercial work.** Related to #608 (laya/SmolVLM licence), which this ticket does not cover.

## Q3 — Fine-tuning from the recorded culling feedback

`cull_user_actions` records four actions: `sent_by_hand`, `set_aside_by_hand`, `agrees_with_filter`, `should_have_been_filtered` ([cull-user-actions.ts](../../apps/visualizer/backend/src/db/library/cull-user-actions.ts)). The two that constitute disagreement feedback — the latter two — have **zero rows in both databases**. The only human actions anywhere are 2 × `set_aside_by_hand` in the operator catalog database.

The stored stage answers are large but not human labels. The operator catalog holds 151,908 answers (50,636 photos × 3 stage versions), produced 137,379 by `cull-import` and 14,529 by `this_app` — all laya model outputs under a rule readout. The repo database holds 140,652 (46,884 × 3). DecisionBank's recipe mixes human annotations with teacher labels (its `human_soft` part is 67,646 rows of 50% human + 50% Qwen teacher targets); Fixer has no human half of that mixture today. What Fixer does have is a full teacher half: 150k+ photo-level answers that could train a distilled decision model — which would reproduce laya's judgment, not encode the operator's.

**Verdict: fine-tuning from human culling feedback is not feasible today — 0 usable human verdicts exist. Distillation on stored model answers is possible but only replicates the current model. The schema already records everything needed; the data simply has not accumulated.**

## Q4 — Per-stage model choice

[OmniDecisionBench](https://arxiv.org/abs/2611.28924) compares three System One models (hosted Jev 1.14, open-weight JEV-27B-VL, d3-27B) against two general VLMs (Qwen3.8-27B, Gemma 4 31B IT) over 45 datasets in a 5-family × 12-angle taxonomy. System One models lead discrete tasks with better calibration — Jev 1.14 reaches 80.14% macro accuracy and 4.50% ECE₁₅ — while general VLMs lead ordinal grading (Qwen3.8-27B 87.34%, Gemma 4 31B IT 82.94% vs Jev 1.14's 73.90%) and direct Box grounding.

Fixer's questions do not sit cleanly on that split. The culling profile emits level probabilities over 7/10-level sets per dimension, and Score forecast emits 10-level probabilities per question plus `noul` excusals — ordinal readouts, not free choice. Only the excusal questions are binary, where System One models are strongest (noul accuracy 89.65–90.61% across the three). The ordinal result argues against System One models for the level questions *on benchmark data* — but the benchmark contains no aesthetic photo grading, and JEV-27B-VL adapts ordinal grades through its Choice interface rather than a dedicated ordinal head.

**Verdict: the discrete→System One / ordinal→general-VLM split does not transfer as stated. Fixer's ordinal level questions need the held-out evaluation in Q6; only the binary excusal questions are clearly in System One territory.**

## Q5 — Serving and cost on operator machines

Today Fixer serves ONNX laya in-process through its own `/v1/systemone` endpoint, running the vision encoder once per photo and reusing its features for Score forecast ([ADR-0021](../adr/0021-system-one-decision-model-contract.md)). The open options differ in what is measured where:

- **Jeff**: 0.062 s/decision (31B) and 0.049 s (4B) on an H200 datacenter GPU ([arXiv 2610.17205](https://arxiv.org/abs/2610.17205)) — not representative of Apple Silicon or desktop GPUs, and text-only regardless.
- **this-that-model-1.0**: 30.9 ms/question on a laptop GPU, ~32 decisions/second with multiple questions per forward pass ([model card](https://huggingface.co/flock-io/this-that-model-1.0)) — the only published number close to operator hardware, but text-only and MIT.
- **JEV-27B-VL**: 27B parameters; no published latency or RAM figure for Apple Silicon or consumer GPUs. Unverified.
- **llama.cpp**: GGUF quantisation, pre-converted weights, vision via `--mmproj`; the laya GGUF is Apache-2.0 and the same model family already installed. No published full-catalog timing; a 66,869-photo pass at three stage versions is unmeasured here.

Confidence handling: Fixer filters on thresholds (0.111 filter, `excused_at` 0.5, `high_from_level` 8) and parks photos as pending on endpoint failure ([decide.ts](../../apps/visualizer/backend/src/cull/decide.ts), ADR-0021). The published calibration is promising but does not transfer blindly: OmniDecisionBench finds donor-tuned risk cutoffs exceed target risk across unseen datasets under leave-one-dataset-out evaluation, and JEV-27B-VL's own card notes its image decisions are zero-shot with calibration not systematically measured on image tasks (its 0.019 ECE is on a text-vision benchmark board).

**Verdict: llama.cpp with the laya/lev/kev GGUFs is the lowest-friction local serving path (contract-native, Apache-2.0, quantised). The 27B multimodal options are unverified on operator hardware; any threshold tuning must be re-measured on Fixer's own data, not borrowed from donor cutoffs.**

## Q6 — Quality bar against laya today

No published benchmark covers Fixer's questions: OpenDecisions is text-state decision tasks ([dataset card](https://huggingface.co/datasets/jgeuter/OpenDecisions)) and OmniDecisionBench's 45 datasets are perception, OCR, chart, counting and spatial tasks, not aesthetic photo grading ([arXiv 2611.28924](https://arxiv.org/abs/2611.28924)). The comparison the ticket asks for — candidate models vs laya-base on real culling questions — requires a held-out set of photos with human verdicts, and that set does not exist yet (Q3: zero human disagreement rows). The evaluation harness must be designed before any model is downloaded: a small curated photo set, human verdicts per stage question, and laya's stored answers as the baseline to beat on both accuracy and threshold behaviour.

**Verdict: unanswerable from published benchmarks. The first concrete step is the held-out evaluation set and harness, not a model choice.**

## Local database findings

Read-only queries, `PRAGMA query_only=ON`:

**Repo database** (`library.db`, development copy): 47,686 images; 0 `cull_user_actions` rows; verdicts 19,719 filtered / 27,165 passed / 742 pending; `filtered_by` score_forecast 19,635, culling_profile 84; 140,652 stage answers = 46,884 photos × 3 stage versions (culling_profile:default:7, culling_profile:default:10, score_forecast). Models: laya-vision@8b318c99… (profiles), laya-new@sha256:d79530ab… (forecast).

**Operator catalog database** (`~/Library/Application Support/com.ccanales.fixer/catalogs/FinalCatalog-v13-3-0017/library.db`): 66,869 images; 2 `cull_user_actions` rows, both `set_aside_by_hand`; verdicts 21,330 filtered / 29,306 passed / 1,004 pending; `filtered_by` score_forecast 21,243, culling_profile 85, none 30,312; 151,908 stage answers = 50,636 × 3, produced_by cull-import 137,379 / this_app 14,529. Same model ids. Current pipeline setting (version 7): profile filter `all_fail` on point-of-tension and connotation; Score forecast threshold 0.111, excused at 0.5, high from level 8.

## Unknowns

- JEV-27B-VL latency and RAM on Apple Silicon / desktop GPUs; image-task calibration quality (its card flags zero-shot image decisions).
- Full-catalog pass timing for any candidate on operator machines.
- DecisionBank per-row licence reuse for training.
- Whether the Jeff NC terms interact with Fixer's distribution plans (product decision, not research).
- julia-1's capabilities beyond text classification (its GGUF is tagged text-classification).

## Limits of this investigation

No model was downloaded or run; capability and latency numbers are as published by their authors on datacenter or benchmark hardware, not on Fixer's machines. The licence table reflects Hugging Face metadata and cards at research time. Database counts are exact but describe two snapshots of one operator library and one development copy. The ticket's own premise numbers (ECE₁₅ 4.5%, the OmniDecisionBench model list) were verified against the paper; nothing here measures Fixer's questions directly.
