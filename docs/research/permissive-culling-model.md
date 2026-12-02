# A culling model under a licence Fixer controls

Research for Fixer issue [#608](https://github.com/ccanalesb/fixer/issues/608), consulted 2 December 2026. Question: can Fixer offer a culling model whose licence it controls, so that setting aside frames works for a new photographer whatever happens to the licence of the `thaitea/laya-vision*` checkpoints?

Context from the repo: decision in [#605](https://github.com/ccanalesb/fixer/issues/605) (laya-base as an optional download, non-commercial, pending IP Legal), [ADR-0020](../adr/0020-laya-in-node-through-onnx.md) (Laya in Node through ONNX), [ADR-0021](../adr/0021-system-one-decision-model-contract.md) (stages reach models through System One), `apps/visualizer/CONTEXT.md` (culling profile, Score forecast, stage), `apps/visualizer/backend/src/cull/` and `scripts/app-models/export_onnx.py`. Earlier survey of small models: `docs/research/local-vision-models-for-first-use.md` on branch `research/fixer-onboarding-references`.

**Nothing here is legal advice.** Licence readings are facts from the texts plus questions; their interpretation needs **IP Legal** (third-party model and dataset licences). Nothing was downloaded, trained or run.

## Short answer

- **Yes, very likely, and without a new architecture.** The non-commercial part of laya-base is its **training data**, not its base model or its code. The base (SmolVLM-256M-Instruct) is Apache-2.0 with official ONNX, and the Laya training code is Apache-2.0. Retraining the same recipe on data whose licence allows commercial use gives a checkpoint of the same shape. Fixer's existing conversion script and TypeScript port would run it unchanged.
- **The hard part is the labels, not the model.** No public aesthetic dataset with human labels was found that is clearly licensed for commercial model training. The workable route is to have a permissively licensed teacher model answer Fixer's own culling questions about permissively licensed photos.
- **Whether laya-base can be the Score forecast for a new photographer is unmeasured.** Its own card says rubrics outside its training work "through the text, not through training". Its one photo-aesthetics result is barely above a predict-the-average baseline. The 58.8 % sent / 92.1 % kept result in [#336](https://github.com/ccanalesb/fixer/issues/336) came from **Laya new**, which was fine-tuned on this library's kimi scores. There is no result for laya-base. A small evaluation, run with the app's own jobs, would settle it (section 4).

## 1. How laya models are built, and what makes them non-commercial

| Part | What it is | Licence | Source |
|---|---|---|---|
| Base model | `HuggingFaceTB/SmolVLM-256M-Instruct`: SigLIP image encoder and SmolLM2 text decoder | Apache-2.0 | [laya-vision card](https://huggingface.co/thaitea/laya-vision), [SmolVLM-256M card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct) |
| Architecture and code | Laya Vision, an independent fork of [Laya](https://github.com/NandhaKishorM/laya) (Apache-2.0). It replaces ModernBERT with SmolVLM and keeps `predict(state, questions)`, the typed `choice` / `noul` / `score` answers, the RLCD objective (soft cross-entropy plus a proper scoring rule) and per-type temperature calibration. The answer options attend to each other bidirectionally and are read by a decision head, with no text generation. | Apache-2.0 ([repo](https://github.com/r33drichards/laya-vision)) | [laya-vision-smolvlm-256m-score card](https://huggingface.co/thaitea/laya-vision-smolvlm-256m-score) |
| Current checkpoint | `thaitea/laya-vision@8b318c9` (the revision Fixer pins; Hub commit "Upload autoresearch/full/long-sep24-b64/best checkpoint", 24 Sep 2026). 201M parameters: the previous 237M checkpoint cut to 20 of its 30 language layers, with the vision tower (12 layers) frozen. Trained 120 min on one H100, 28,414 steps at batch 64. | CC BY-NC-SA 4.0 | [card](https://huggingface.co/thaitea/laya-vision), [commits](https://huggingface.co/api/models/thaitea/laya-vision/commits/main) |
| Training data | 19 closed-answer subsets of The Cauldron (270k questions), 4 rubric-scored sets (VLFeedback, AVA, RichHF-18K, CrisisMMD), and game frames (45 % of draws) | Mixed, see below | [card](https://huggingface.co/thaitea/laya-vision), [score-data doc](https://github.com/r33drichards/laya-vision/blob/main/site-docs/concepts/score-data.md) |

**Why the weights are NC.** The author says so directly: "The weights are released under CC BY-NC-SA 4.0, because the training data includes ScienceQA and CrisisMMD, which carry that license. The base model, SmolVLM, is Apache 2.0. The code is Apache 2.0." ([card](https://huggingface.co/thaitea/laya-vision)). The SmolVLM2 sibling trained only on Cauldron subsets is CC BY-NC 4.0, "a conservative choice", because the Cauldron's sources each keep their own licences ([split1024 card](https://huggingface.co/thaitea/laya-vision-smolvlm2-256m-split1024)). All six `thaitea` checkpoints are NC ([Hub API](https://huggingface.co/api/models?author=thaitea)).

Data licences, from the primary sources:

| Dataset in laya-base | Licence / terms found | Source |
|---|---|---|
| ScienceQA | CC BY-NC-SA 4.0 for the dataset (the code repo is MIT). The HF mirror `derek-thomas/ScienceQA` is tagged `cc-by-sa-4.0`, which disagrees with upstream | [lupantech/ScienceQA README](https://github.com/lupantech/ScienceQA#warning-licenses), [mirror](https://huggingface.co/datasets/derek-thomas/ScienceQA) |
| CrisisMMD | CC BY-NC-SA 4.0 | [QCRI/CrisisMMD](https://huggingface.co/datasets/QCRI/CrisisMMD) |
| The Cauldron (other 18 subsets) | "Each of the publicly available sub-datasets … are governed by specific licensing conditions"; its prompts are CC BY 4.0 | [the_cauldron card](https://huggingface.co/datasets/HuggingFaceM4/the_cauldron) |
| AVA (via `trojblue/AVA-aesthetics-10pct-min50-10bins`) | Mirror: "Please refer to the license of the original AVA dataset". No upstream licence was found. The photos come from DPChallenge, whose footer says "All digital photo copyrights belong to the photographers and may not be used without permission." | [mirror](https://huggingface.co/datasets/trojblue/AVA-aesthetics-10pct-min50-10bins), [dpchallenge.com](https://www.dpchallenge.com/) |
| VLFeedback | No licence tag. Labels are "annotated by GPT-4V" | [VLFeedback card](https://huggingface.co/datasets/MMInstruction/VLFeedback) |
| RichHF-18K | Labels only, no licence file in the repo; images are Pick-a-Pic v1 generations | [richhf-18k repo](https://github.com/google-research-datasets/richhf-18k) |

So removing ScienceQA and CrisisMMD alone would **not** give a clean checkpoint. AVA has no licence and copyrighted photos, VLFeedback's labels come from GPT-4V, and RichHF has no licence file. A permissive culling model needs its own data, not a trimmed laya mix.

**A question for the base model too.** SmolVLM itself was trained on The Cauldron and Docmatix ([card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct)), the same Cauldron whose subsets include ScienceQA. Yet Hugging Face released SmolVLM under Apache-2.0. The Laya author treated the data licence as passing to the weights, and Hugging Face did not. Whether it does, and whether Fixer can rely on SmolVLM's Apache-2.0 grant, is the **first IP Legal question**. Every SmolVLM-based option depends on it.

## 2. Permissive bases for a culling model on a Mac

A culling model here means a System One model: given a photo and question text with levels, it returns calibrated probabilities per level in one forward pass. Fixer's port supports only Idefics3/SmolVLM backbones (`SUPPORTED_MODEL_TYPES` in `scripts/app-models/export_onnx.py`). Sizes and builds are mostly from the earlier survey and were re-checked where noted.

| Base | Licence | Size | ONNX | Fits the existing Laya port | Speed estimate on M4 (CPU EP) | Notes |
|---|---|---|---|---|---|---|
| **SmolVLM-256M-Instruct** | Apache-2.0 | 0.26B; 0.51 GB weights | Official, in repo | **Yes**: same backbone as laya-base | Same as laya-base: about 0.5 s/photo for the culling profile's questions (measured for laya-base on 50 photos: 0.48 s; Laya new 0.70 s, [#336 comment](https://github.com/ccanalesb/fixer/issues/336)). fp32 files about 808 MB, 1.7–2 GB RSS ([ADR-0020](../adr/0020-laya-in-node-through-onnx.md)) | Cutting to 20 layers, as laya did, makes it smaller and faster |
| SmolVLM-500M-Instruct | Apache-2.0 | 0.51B; 1.02 GB | Official | Very likely (same family); untested | Roughly 2× the 256M, an estimate from parameter count | Step up if 256M lacks capacity |
| SmolVLM2-256M/500M | Apache-2.0 | as above | Official | Not today: the `smolvlm` model type is listed in the script, but the vision graph and image splitting would need checking | laya's split-1024 bench: +35 % latency for +1.1 ± 0.9 points ([card](https://huggingface.co/thaitea/laya-vision-smolvlm2-256m-split1024)) | |
| Qwen3-VL-2B-Instruct | Apache-2.0 ([card](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct)) | 2.13B | **Community** export now exists: `onnx-community/Qwen3-VL-2B-Instruct-ONNX`, q4f16 set ≈ 1.37 GB ([files](https://huggingface.co/onnx-community/Qwen3-VL-2B-Instruct-ONNX/tree/main/onnx)) | No: a new port (rows, image prep, head) | Not measured; several times the 256M | Better used as a **teacher** (section 3) than as the on-device model |
| Gemma 4 E2B/E4B | Apache-2.0 ([licence page](https://ai.google.dev/gemma/docs/gemma_4_license)) | 5.1B / 8B with embeddings | Community only, E2B ≈ 3.4 GB | No | Not measured | Teacher candidate |
| Florence-2 | MIT | 0.23B / 0.78B | Community | No | — | No free-form question prompt; it can't answer culling questions |
| SigLIP 2 / CLIP embedding and a small head | SigLIP 2 Apache-2.0 ([siglip2-base](https://huggingface.co/google/siglip2-base-patch16-224)); Fixer's CLIP is `Xenova/clip-vit-base-patch32` | ~0.35 GB, already downloaded for CLIP | Official / community, already in use | No: a different contract | Milliseconds per photo on the stored CLIP vectors | It answers only the questions it was trained on, not arbitrary question text. It fits as a cheap fixed-question baseline or fallback, but not as a System One model for edited profiles |

**Conclusion for the base:** SmolVLM-256M-Instruct is the only candidate that needs no runtime work: same tokenizer, image prep, graphs and worker. A model trained on it installs through Processing → Providers → This app from a Hugging Face id, like laya-base today ([#365](https://github.com/ccanalesb/fixer/issues/365)). Fixer could also convert it ahead of time and publish the ONNX itself, since the licence would allow it, removing the uv/PyTorch step from first use.

## 3. Training data whose licence allows a commercially usable model

### What labels are needed

A culling model must answer, for one photo:

- the culling profile's dimensions (factory: immediate impact, visual structure, point of tension, connotation) on 7 and 10 levels (`apps/visualizer/backend/src/app-models/factory-questions.json`);
- Score forecast questions on 10 levels, read as P(level ≥ 8) (`cull/decide.ts`, `pAtLeast`);
- optional "applies?" yes/no questions (`noul`).

It must also keep answering **question text it never saw**, because users edit profiles and questions. That ability comes from the closed-form VQA mix: laya trains on many phrasings and rubrics. So the data has two parts: (a) generic closed-form VQA, so it reads arbitrary questions, and (b) rubric-scored photos, so the `score` head is calibrated on photographic judgement. Laya's targets are soft distributions over levels, so a teacher's per-level probabilities are better labels than single answers.

### Public datasets with human aesthetic labels

| Dataset | Labels | Terms found | Usable for a commercial model? | Source |
|---|---|---|---|---|
| AVA | 1–10 vote histograms, 255k photos | No licence; DPChallenge photos are photographers' copyright | No evidence it is | [dpchallenge.com](https://www.dpchallenge.com/) |
| PPR10K | Expert retouching of portraits | "available for non-commercial research purposes only … not … exploit for any commercial purposes, any portion of the images and any portion of derived data" | No | [README](https://github.com/csjliang/PPR10K) |
| KonIQ-10k | Technical quality MOS | "freely available to the research community"; no licence stated | Unclear; research framing | [database page](https://database.mmsp-kn.de/koniq-10k-database.html) |
| Q-Instruct | Quality Q&A | "commercial use should be pre-permitted by our team" | Only with permission | [README](https://github.com/Q-Future/Q-Instruct#license) |
| EVA | Aesthetic votes | Repo licence CC0-1.0; the README did not load, so image terms were not checked | Possibly; check images | [repo](https://github.com/kang-gnak/eva-dataset) |
| TAD66K | Theme-aware aesthetics | Code Apache-2.0; no dataset terms found | Unclear | [repo](https://github.com/woshidandan/TANet-image-aesthetics-and-quality-assessment) |
| LAION-Aesthetics / Re-LAION | Predicted (not human) aesthetic scores on URLs | Metadata Apache-2.0, gated; "strongly advise AGAINST using the datasets in industrial settings"; LAION "has never distributed image content" | Not as a clean source; images are third-party web content | [Re-LAION-5B post](https://laion.ai/blog/relaion-5b/) |
| SPAQ | Smartphone quality | No licence in repo | Unclear | [repo](https://github.com/h4nwei/SPAQ) |

These scores also measure the wrong thing. AVA and KonIQ measure general aesthetics or technical quality. Fixer's questions are narrative (point of tension, connotation) and personal to a perspective.

### Permissively licensed photos

| Source | Terms | Source |
|---|---|---|
| Open Images V7 | Annotations CC BY 4.0. Images "are listed as having a CC BY 2.0 license", with no warranty: "you should verify the license for each image yourself" | [facts & figures](https://storage.googleapis.com/openimages/web/factsfigures_v7.html) |
| DataComp | Metadata CC BY 4.0; images are web links | [mlfoundations/datacomp_1b](https://huggingface.co/datasets/mlfoundations/datacomp_1b) |
| Unsplash Lite (25k photos) | May "internally use the Commercial Licensed Data to train machine learning models … for your internal business purposes"; no redistribution. The Full dataset is non-commercial only | [TERMS.md](https://github.com/unsplash/datasets/blob/master/TERMS.md) |
| VQAv2 (for closed-form VQA) | HF copy tagged CC BY 4.0; images are COCO (Flickr), each under its own licence | [lmms-lab-encoder/VQAv2](https://huggingface.co/datasets/lmms-lab-encoder/VQAv2) |
| Docmatix (SmolVLM's own data) | MIT | [HuggingFaceM4/Docmatix](https://huggingface.co/datasets/HuggingFaceM4/Docmatix) |
| The photographer's own library | The user's own photos, trained on their own machine | — |

Open Images (CC BY 2.0, a few million photos) is the most permissive large pool of real photographs found. It is everyday photos, not curated photography, which suits a model that must recognise empty or accidental frames.

### Labels from a teacher model

The scalable route: run a large teacher locally on rented GPUs. It answers Fixer's culling and Score forecast questions about each photo, keeping its level probabilities (from the logits of the level tokens) as soft targets. Fixer then trains the 256M student with laya's objective on those labels, plus closed-form VQA from permissive sets.

| Teacher | Licence | Terms on outputs / training other models | Source |
|---|---|---|---|
| Qwen3-VL (2B to 32B, Apache-2.0 sizes) | Apache-2.0 | None on the card | [Qwen3-VL-2B card](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct) |
| Gemma 4 | Apache-2.0 | Gemma 4 is outside the Gemma Terms | [licence page](https://ai.google.dev/gemma/docs/gemma_4_license) |
| Gemma 3 / PaliGemma 2 | Gemma Terms | **Avoid as teacher:** "Model Derivatives" include any model trained from Gemma's "Output … including distillation methods or methods based on the generation of synthetic data Outputs by Gemma for training that model". Such a student would carry the Gemma Terms | [Gemma Terms §1.1(e)](https://gemma.ai/resources/terms/) |
| kimi-k2.6 (Fixer's AI score today, via Ollama cloud `kimi-k2.6:cloud`) | Modified MIT (attribution above 100M MAU or US$20M monthly revenue) | Ollama: "We claim no ownership over your inputs or outputs", but its terms forbid using its services to "develop competing products" and defer to model providers' terms | [Kimi-K2.6 LICENSE](https://huggingface.co/moonshotai/Kimi-K2.6/blob/main/LICENSE), [Ollama terms](https://ollama.com/terms) |
| GPT-4V/Claude-class APIs | Proprietary | Usage policies restrict training competing models; not checked here | — |

Risks:

- **Teacher quality caps the student.** A teacher's judgement of "point of tension" is not a photographer's. The student learns the teacher's taste, the same way Laya new learned kimi's.
- **Image licence still matters.** Using CC BY 2.0 photos to train a model, and the attribution duties that might follow, is an IP Legal question. Fixer would not redistribute the photos.
- **Copyrighted photos sneak in** via mirrors whose labels are permissive but whose images are not (Open Images itself warns about this).
- **Personal data:** Open Images and COCO contain people. The model doesn't store identities, but the dataset handling falls under privacy review (flag for Privacy Legal if photos of people are kept).

## 4. Can laya-base answer Score forecast questions on a new photographer's library?

**Technically yes, but its quality is unknown.** The System One contract accepts any question text, and laya-base answers 10-level `score` questions (`forecast-questions.ts` builds exactly that). Evidence on quality:

- The 237M predecessor's card says rubrics are "in-distribution for response grading, image quality and damage severity. Other rubrics work through the text, not through training … the levels are not calibrated for it" ([card](https://huggingface.co/thaitea/laya-vision-smolvlm-256m-score)).
- Its photo-aesthetics result on AVA is barely above predicting the average: levels off 0.25 against 0.29 for prior-only, cross-entropy 1.212 against 1.233 (floor 1.098) ([same card](https://huggingface.co/thaitea/laya-vision-smolvlm-256m-score)). The current card adds that on vote-spread sets it "beats a predict-the-average baseline on only 3 of 9", and advises "Calibrate on your own labelled data … before acting on probability thresholds in another domain" ([card](https://huggingface.co/thaitea/laya-vision)).
- Fixer's measured result (sends 58.8 %, keeps 92.1 % of kimi ≥ 8) used **Laya new** for the Score forecast: laya-base fine-tuned on 50,708 examples (kimi's scores of 11,504 photos of this library plus a masters set), about 32 h on MPS ([#369](https://github.com/ccanalesb/fixer/issues/369), [#336](https://github.com/ccanalesb/fixer/issues/336)). No result was found for laya-base as the Score forecast.
- The 0.111 threshold was tuned on Laya new's probabilities. It has no meaning for laya-base's.

### A minimal evaluation, with the app as it is

It needs no new code: point the Score forecast stage at `laya-base` (Processing → Providers → Who answers each task). That is a new stage version, so Laya new's answers are kept.

1. **Sample:** 2,000 photos that already have kimi scores and are **not** among Laya new's 11,504 training photos, stratified so that a few hundred have kimi ≥ 8. Run `batch_cull_photos_before_scoring` on them. About 0.5–0.7 s/photo, so roughly 20–25 minutes.
2. **Measure** the highest P(≥ 8) against kimi ≥ 8: AUROC, plus the share sent when the threshold is set to keep 92 % of kimi ≥ 8. Compare with three baselines on the same photos: Laya new, random, and a CLIP-embedding aesthetic baseline (e.g. the MIT [LAION aesthetic predictor](https://github.com/LAION-AI/aesthetic-predictor) on the stored CLIP vectors). Give 95 % bootstrap intervals.
3. **New-photographer check:** repeat on a second photographer's 500–1,000 photos scored by the same describe/score model. This library's taste shaped the factory questions, so this library alone is not a new photographer.
4. **Decision rule** (proposed): laya-base is worth offering as a Score forecast only if, at 92 % kept, it sends clearly less than 100 % with intervals that don't overlap random. Otherwise the Score forecast stays "needs your own model" at first use, and only the culling profile is offered.

The same harness scores any candidate trained in section 5, against laya-base and Laya new.

## 5. Recommended path

**Retrain Laya's recipe on SmolVLM-256M-Instruct with permissive data and teacher labels; ship it under a licence Fixer chooses; keep laya-base as the stopgap from #605.**

| Step | What | Rough effort / cost (estimates) |
|---|---|---|
| 0 | Run the section 4 evaluation of laya-base, which also builds the harness | 1 day |
| 1 | IP Legal answers the questions below; nothing else depends on spending money before this | — |
| 2 | Photo pool: 50–100k Open Images photos (CC BY 2.0 as listed), keeping their licence and author metadata | 2–3 days |
| 3 | Teacher labels: Qwen3-VL (Apache-2.0, e.g. 8B) on a rented GPU with vLLM answers the culling profile (7 and 10 levels) and factory Score forecast questions with several phrasings, storing level probabilities. Order of 1M question answers | A few hundred US$ of GPU time; 1 week including spot checks on a few hundred photos against the photographer's own judgement |
| 4 | Closed-form VQA mix from sets cleared in step 1 (e.g. VQAv2 CC BY 4.0 annotations, Docmatix MIT), keeping the student able to read new question text | 2–3 days |
| 5 | Train with laya-vision's Apache-2.0 code: about 2 h on one H100 per run, as laya did; a few runs | Tens of US$; 3–5 days |
| 6 | Convert with `export_onnx.py` (same architecture), publish the ONNX and licence on Hugging Face, and install through #365 | 2 days |
| 7 | Evaluate with the section 4 harness against laya-base and Laya new | 1 day |

**Size and speed:** the same as laya-base: about 800 MB fp32 (smaller with 20 layers or quantization), about 0.5 s/photo for the culling profile on an M4, 1.7–2 GB RAM. **Quality:** unknown until step 7. On the evidence in section 4, it may not beat laya-base, which is itself unmeasured as a Score forecast. It is bounded by the teacher's taste. Total: about 3–4 engineer-weeks and well under US$1,000 of compute.

**Later, for the Score forecast specifically:** the measured gain came from fitting the model to one photographer's own scores (Laya new). The durable answer for a new photographer is the [#369](https://github.com/ccanalesb/fixer/issues/369) option of training on their own AI scores. Fixer's own permissive base would make that legally clean too. 32 h on MPS is too slow for an app job today, so a lighter fit is a separate question: calibration only, or a head on stored features.

**Cheaper fallback, if steps 2–5 are not worth it:** a fixed-question head on stored CLIP or SigLIP 2 embeddings, trained on the same teacher labels. It costs milliseconds per photo and needs no new download, but it can't answer edited questions, so it doesn't satisfy the System One contract for user profiles.

### Open IP Legal questions

1. Does the licence of a model's training data bind the weights? Laya's author says it does (that is the only reason laya is NC); Hugging Face released SmolVLM, trained on the same Cauldron, as Apache-2.0. Can Fixer rely on SmolVLM's Apache-2.0 grant?
2. Can a model trained on Open Images photos "listed as" CC BY 2.0 be distributed commercially, and what attribution, if any, does it owe?
3. Are labels generated by an Apache-2.0 teacher (Qwen3-VL, Gemma 4) free of conditions for training and distributing a student?
4. Do Ollama's "develop competing products" clause or Moonshot's terms bear on using kimi's scores to train a model Fixer distributes? This already applies to Laya new.
5. Which licence should Fixer publish its own checkpoint under (Apache-2.0 keeps it compatible with the base), and does publishing it on Hugging Face make Fixer a distributor with notice duties?
6. Separately (Privacy Legal): handling a training pool that contains photos of identifiable people.

---

Created using Anthropic Claude. Keep it internal until a human has reviewed and verified the content.
