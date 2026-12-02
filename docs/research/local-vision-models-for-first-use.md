# Small local vision models Fixer could offer at first use

Research consulted on 1 December 2026. The question is which small vision-language models a desktop photo app could download and run on a typical photographer's Mac (Apple Silicon, 16 GB RAM) to (a) describe a photo and (b) answer yes/no or graded questions about it, without the person installing or running a model server. For each candidate: parameter count, weight download size (and any official quantized, ONNX, GGUF or MLX build), licence and use restrictions, official runtimes, stated memory needs, and whether the model card claims captioning or visual question answering. It also covers what the licences mean for bundling weights inside the app versus downloading them from Hugging Face at runtime, and what Hugging Face documents about automated downloads.

Context on Fixer, from the repo rather than from outside sources: the backend already runs ONNX models in Node through `onnxruntime-node` and `@huggingface/transformers` (transformers.js) ([apps/visualizer/backend/package.json](../../apps/visualizer/backend/package.json), [clip-embed.ts](../../apps/visualizer/backend/src/imaging/clip-embed.ts)). So an ONNX build is the format that drops into what exists today; a GGUF build needs a llama.cpp binary alongside it, and an MLX build needs Python or Swift MLX.

## Method and limits

Only primary sources were used: model cards and file listings on huggingface.co, the Hugging Face Hub API (`https://huggingface.co/api/models/<repo>?blobs=true`) for parameter counts, file sizes, licence tags and gating, vendor licence pages, the llama.cpp repo, and Hugging Face's own docs. No blog benchmarks, leaderboards or marketing pages were used. Nothing was downloaded or run.

Limits to keep in mind:

- **Sizes** are the sum of the file sizes the Hub API reported on 1 December 2026, in decimal GB/MB. "Weights" means the main checkpoint (`*.safetensors`); a quantized "set" means the files one variant needs (e.g. decoder + embeddings + vision encoder for ONNX; model + `mmproj` vision projector for GGUF). Repos change; re-check before shipping.
- **Memory**: few cards state memory use, and the ones that do measure on a GPU, not on a Mac. Where a card is silent, it says "not stated". No figure here is a measurement on Apple Silicon.
- **Quality**: benchmark tables on model cards were not compared. Whether a model gives useful answers to a photographer's questions is untested.
- **"Official"** means published by the model's own organisation, or by the runtime's own organisation (`ggml-org` is the llama.cpp project; its [multimodal doc](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md) lists these repos). `onnx-community` and `mlx-community` repos are marked **community**: they are not from the model vendor.
- The Gemma 3 and PaliGemma 2 cards on Hugging Face are gated, so their content was read from Google's mirror on ai.google.dev.
- Nothing here is legal advice. The licence sections quote the texts and flag questions; they don't settle them.

## 1. Candidates at a glance

| Model | Params | Main weights | Licence | Gated on HF | Caption / VQA claimed | Sources |
|---|---|---|---|---|---|---|
| SmolVLM-256M-Instruct | 0.26B | 0.51 GB | Apache-2.0 | No | Yes, both | [card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct), [files](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct/tree/main) |
| SmolVLM-500M-Instruct | 0.51B | 1.02 GB | Apache-2.0 | No | Yes, both | [card](https://huggingface.co/HuggingFaceTB/SmolVLM-500M-Instruct) |
| SmolVLM-Instruct (2.2B) | 2.25B | 4.49 GB | Apache-2.0 | No | Yes, both | [card](https://huggingface.co/HuggingFaceTB/SmolVLM-Instruct) |
| SmolVLM2-256M / 500M-Video-Instruct | 0.26B / 0.51B | 1.03 / 2.03 GB | Apache-2.0 | No | Yes, both (plus video) | [256M](https://huggingface.co/HuggingFaceTB/SmolVLM2-256M-Video-Instruct), [500M](https://huggingface.co/HuggingFaceTB/SmolVLM2-500M-Video-Instruct) |
| SmolVLM2-2.2B-Instruct | 2.25B | 8.99 GB | Apache-2.0 | No | Yes, both (plus video) | [card](https://huggingface.co/HuggingFaceTB/SmolVLM2-2.2B-Instruct) |
| Moondream 2 (2025-06-21) | 1.93B | 3.85 GB | Apache-2.0 | No | Yes: `caption()` and `query()` | [card](https://huggingface.co/vikhyatk/moondream2) |
| Moondream 3.1 (9B-A2B) | 9.27B total, 2B active | 10.51 GB | Moondream Model License 1.0 | No | Yes: `caption`, `query` | [card](https://huggingface.co/moondream/moondream3.1-9B-A2B), [licence](https://moondream.ai/licenses/model/1.0) |
| Qwen2.5-VL-3B-Instruct | 3.75B | 7.51 GB | **Qwen Research License** | No | Not checked (licence rules it out, see section 3) | [card](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct), [LICENSE](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct/blob/main/LICENSE) |
| Qwen3-VL-2B-Instruct | 2.13B | 4.26 GB | Apache-2.0 | No | Recognition, OCR, spatial; no "caption" wording | [card](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct) |
| Qwen3-VL-4B-Instruct | 4.44B | 8.88 GB | Apache-2.0 | No | As above | [card](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct) |
| Qwen3.5-0.8B | 0.87B | 1.75 GB | Apache-2.0 | No | Image input shown; "vision language" benchmarks | [card](https://huggingface.co/Qwen/Qwen3.5-0.8B) |
| Qwen3.5-2B | 2.27B | 4.55 GB | Apache-2.0 | No | As above | [card](https://huggingface.co/Qwen/Qwen3.5-2B) |
| Gemma 4 E2B-it | 2.3B effective (5.1B with embeddings) | 10.25 GB | **Apache-2.0** | No | Image understanding; "lower budgets for … captioning" | [card](https://huggingface.co/google/gemma-4-E2B-it), [licence page](https://ai.google.dev/gemma/docs/gemma_4_license) |
| Gemma 4 E4B-it | 4.5B effective (8B with embeddings) | 15.99 GB | Apache-2.0 | No | As above | [card](https://huggingface.co/google/gemma-4-E4B-it) |
| Gemma 3 4B-it | 4.30B | 8.60 GB | Gemma Terms of Use | **Yes (manual)** | "Image Data Extraction" | [repo](https://huggingface.co/google/gemma-3-4b-it), [card mirror](https://ai.google.dev/gemma/docs/core/model_card_3) |
| PaliGemma 2 3B (mix-224) | 3.03B | 6.06 GB | Gemma Terms of Use | **Yes (manual)** | Yes, caption and VQA; "designed for … fine-tune performance" | [repo](https://huggingface.co/google/paligemma2-3b-mix-224), [card mirror](https://ai.google.dev/gemma/docs/paligemma/model-card-2) |
| LFM3-VL-2B | 1.92B | 3.84 GB | LFM Open License v1.0 | No | "Describe this image." example; questions | [card](https://huggingface.co/LiquidAI/LFM3-VL-2B), [LICENSE](https://huggingface.co/LiquidAI/LFM3-VL-2B/blob/main/LICENSE) |
| LFM2.5-VL-450M | 0.45B | 0.90 GB | LFM Open License v1.0 | No | Recommended for "captioning and object detection" | [card](https://huggingface.co/LiquidAI/LFM2.5-VL-450M) |
| Florence-2-base / -large | 0.23B / 0.78B | 0.46 / 1.55 GB | MIT | No | Captioning yes; **no question prompt** | [base](https://huggingface.co/microsoft/Florence-2-base), [large](https://huggingface.co/microsoft/Florence-2-large) |
| Phi-3.5-vision-instruct | 4.15B | 8.29 GB | MIT | No | "General image understanding" | [card](https://huggingface.co/microsoft/Phi-3.5-vision-instruct) |
| Phi-4-multimodal-instruct | 5.57B | 12.81 GB | MIT | No | "General image understanding" | [card](https://huggingface.co/microsoft/Phi-4-multimodal-instruct) |
| LLaVA-OneVision-Qwen2-0.5B (llava-hf port) | 0.89B | 1.79 GB | Apache-2.0 | No | VQA example ("Answer the question.") | [card](https://huggingface.co/llava-hf/llava-onevision-qwen2-0.5b-ov-hf), [original](https://huggingface.co/lmms-lab/llava-onevision-qwen2-0.5b-ov) |

Parameter counts, sizes, licence tags and gating come from the Hub API for each repo (e.g. [`/api/models/HuggingFaceTB/SmolVLM-256M-Instruct`](https://huggingface.co/api/models/HuggingFaceTB/SmolVLM-256M-Instruct?blobs=true)); Gemma 4 and LFM3 parameter counts are as the cards state them. SmolVLM2-256M/500M and SmolVLM2-2.2B checkpoints are about twice the size of the SmolVLM ones with the same parameter count, which suggests full-precision storage; the cards don't say.

## 2. Builds and runtimes

Only builds that suit a Mac app are listed. "Set" sizes add up the files one variant needs.

| Model | Official ONNX (ONNX Runtime / transformers.js) | Official GGUF (llama.cpp) | MLX | Memory stated | Sources |
|---|---|---|---|---|---|
| SmolVLM-256M | Yes, in the model repo; card shows ONNX Runtime usage. q4f16 set ≈ 189 MB, int8 ≈ 259 MB, fp16 ≈ 514 MB | `ggml-org`: Q8_0 175 MB + mmproj Q8_0 104 MB | Community only (`mlx-community`) | "under 1GB of GPU RAM" for one image | [card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct), [onnx files](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct/tree/main/onnx), [GGUF](https://huggingface.co/ggml-org/SmolVLM-256M-Instruct-GGUF), [mlx-community](https://huggingface.co/mlx-community/SmolVLM-256M-Instruct-bf16) |
| SmolVLM-500M | Yes, in repo. q4f16 set ≈ 358 MB, int8 ≈ 511 MB | `ggml-org`: Q8_0 437 MB + mmproj Q8_0 109 MB | Community only | Not stated | [onnx files](https://huggingface.co/HuggingFaceTB/SmolVLM-500M-Instruct/tree/main/onnx), [GGUF](https://huggingface.co/ggml-org/SmolVLM-500M-Instruct-GGUF) |
| SmolVLM-Instruct 2.2B | Yes, in repo. q4f16 set ≈ 1.41 GB | `ggml-org` (listed in llama.cpp doc) | — | "Min GPU RAM required" 5.02 GB (card's own table) | [card](https://huggingface.co/HuggingFaceTB/SmolVLM-Instruct), [llama.cpp doc](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md) |
| SmolVLM2-256M / 500M | Yes, in repo; same file sizes as SmolVLM | `ggml-org` (listed in llama.cpp doc) | — | Not stated | [256M files](https://huggingface.co/HuggingFaceTB/SmolVLM2-256M-Video-Instruct/tree/main/onnx), [llama.cpp doc](https://github.com/ggml-org/llama.cpp/blob/master/docs/multimodal.md) |
| SmolVLM2-2.2B | No | `ggml-org`: Q4_K_M 1.11 GB + mmproj Q8_0 0.59 GB | — | Not stated | [GGUF](https://huggingface.co/ggml-org/SmolVLM2-2.2B-Instruct-GGUF) |
| Moondream 2 | No (transformers.js lists only "Moondream1") | `ggml-org` 2025-04-14: f16 2.84 GB + mmproj 0.91 GB | — | 4-bit QAT build (2.03 GB): "2,450 MB of VRAM" on an RTX 3090. The card's Python example uses `trust_remote_code` and `'mps'` on Apple Silicon | [card](https://huggingface.co/vikhyatk/moondream2), [4-bit](https://huggingface.co/moondream/moondream-2b-2025-04-14-4bit), [GGUF](https://huggingface.co/ggml-org/moondream2-20250414-GGUF), [transformers.js models](https://huggingface.co/docs/transformers.js/index) |
| Moondream 3.1 | No | No | Vendor engine "Photon" runs on "Apple Silicon Macs", via `pip install moondream`; weights download from HF on first use | Not stated | [card](https://huggingface.co/moondream/moondream3.1-9B-A2B) |
| Qwen3-VL-2B | No | **Qwen official**: Q4_K_M 1.11 GB + mmproj Q8_0 0.45 GB; card says it works with llama.cpp, Ollama and Apple Silicon (Metal) | — | Not stated | [GGUF card](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct-GGUF) |
| Qwen3-VL-4B | No | Qwen official: Q4_K_M 2.50 GB + mmproj Q8_0 0.45 GB | — | Not stated | [GGUF](https://huggingface.co/Qwen/Qwen3-VL-4B-Instruct-GGUF) |
| Qwen3.5-0.8B | Community: `onnx-community` q4f16 set ≈ 0.65 GB | `ggml-org`: Q4_0 563 MB + mmproj Q8_0 116 MB | Community: 4-bit 0.63 GB | Not stated | [ONNX](https://huggingface.co/onnx-community/Qwen3.5-0.8B-ONNX), [GGUF](https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF), [MLX](https://huggingface.co/mlx-community/Qwen3.5-0.8B-4bit) |
| Gemma 4 E2B | Community: `onnx-community` q4f16 set ≈ 3.4 GB (embeddings file alone ≈ 1.6 GB) | **Google official** QAT Q4_0: 3.35 GB + mmproj 0.99 GB; `ggml-org` Q4_0 2.84 GB + mmproj Q8_0 0.56 GB | — | Not stated in GB; card speaks of "low memory footprint" | [QAT GGUF](https://huggingface.co/google/gemma-4-E2B-it-qat-q4_0-gguf), [ggml-org](https://huggingface.co/ggml-org/gemma-4-E2B-it-GGUF), [ONNX](https://huggingface.co/onnx-community/gemma-4-E2B-it-ONNX) |
| Gemma 4 E4B | — | Google official QAT Q4_0: 5.16 GB + mmproj 0.99 GB | — | Not stated | [QAT GGUF](https://huggingface.co/google/gemma-4-E4B-it-qat-q4_0-gguf) |
| Gemma 3 4B | — | Google official QAT Q4_0 3.16 GB + mmproj 0.85 GB (**gated**); `ggml-org` Q4_K_M 2.49 GB + mmproj 0.85 GB (not gated, still Gemma terms) | — | Not stated | [QAT GGUF](https://huggingface.co/google/gemma-3-4b-it-qat-q4_0-gguf), [ggml-org](https://huggingface.co/ggml-org/gemma-3-4b-it-GGUF) |
| LFM3-VL-2B | **Liquid official**, ONNX Runtime: decoder q4f16 1.31 GB + vision encoder q8 0.20 GB | Liquid official: Q4_K_M 1.10 GB + mmproj Q8_0 0.20 GB | **Liquid official** MLX 4-bit 1.59 GB (via mlx-vlm) | Not stated | [card deployment table](https://huggingface.co/LiquidAI/LFM3-VL-2B), [ONNX](https://huggingface.co/LiquidAI/LFM3-VL-2B-ONNX), [GGUF](https://huggingface.co/LiquidAI/LFM3-VL-2B-GGUF), [MLX](https://huggingface.co/LiquidAI/LFM3-VL-2B-MLX-4bit) |
| LFM2.5-VL-450M | Liquid official ONNX: q4 set ≈ 0.81 GB, q8 ≈ 1.01 GB | Liquid official: Q4_0 219 MB + mmproj Q8_0 103 MB | Liquid official 8-bit and 4-bit | Not stated; WebGPU in-browser demo exists | [card](https://huggingface.co/LiquidAI/LFM2.5-VL-450M), [ONNX](https://huggingface.co/LiquidAI/LFM2.5-VL-450M-ONNX), [GGUF](https://huggingface.co/LiquidAI/LFM2.5-VL-450M-GGUF) |
| Florence-2-base(-ft) | Community: `onnx-community` int8 set ≈ 275 MB, fp16 ≈ 545 MB, tagged transformers.js | No | — | Not stated | [ONNX](https://huggingface.co/onnx-community/Florence-2-base-ft) |
| Phi-3.5-vision | **Microsoft official** ONNX: CPU int4 folder 3.22 GB | No | — | Card: for "memory/compute constrained environments", no figure | [ONNX repo](https://huggingface.co/microsoft/Phi-3.5-vision-instruct-onnx), [card](https://huggingface.co/microsoft/Phi-3.5-vision-instruct) |
| Phi-4-multimodal | Microsoft official ONNX: GPU int4 folder 5.14 GB | No | — | Not stated | [ONNX repo](https://huggingface.co/microsoft/Phi-4-multimodal-instruct-onnx) |
| LLaVA-OneVision 0.5B | Yes, in the llava-hf repo; q4f16 set ≈ 0.79 GB; card shows transformers.js usage | No | — | Not stated | [card](https://huggingface.co/llava-hf/llava-onevision-qwen2-0.5b-ov-hf) |

Transformers.js's own model list includes the architectures Idefics3/SmolVLM, Florence2, Gemma3n, Gemma4, Qwen2-VL, Qwen3-VL, Qwen3.5, LFM2-VL, LFM3, LLaVA-OneVision, PaliGemma and Phi3V ([transformers.js docs](https://huggingface.co/docs/transformers.js/index)). Being on that list does not mean an ONNX export exists for a given checkpoint; the table above only counts exports that were found.

### Notes from the cards that matter for describe and score

| Model | What the card says | Source |
|---|---|---|
| SmolVLM (all) | "can answer questions about images, describe visual content, or transcribe text"; training emphasised "document understanding (25%) and image captioning (18%)"; image resolution is set by `longest_edge` = N×512, and lowering N "can save GPU memory" | [256M card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct), [500M card](https://huggingface.co/HuggingFaceTB/SmolVLM-500M-Instruct) |
| Moondream 2 | Has dedicated `caption(length="short"/"normal")` and `query()` skills; "updated frequently, so we recommend specifying a revision … in a production application" | [card](https://huggingface.co/vikhyatk/moondream2) |
| Qwen3.5-0.8B / 2B | "In light of its parameter scale, the intended use cases are prototyping, task-specific fine-tuning, and other research or development purposes." 0.8B runs in non-thinking mode by default; in thinking mode it "is more prone to entering thinking loops" | [0.8B card](https://huggingface.co/Qwen/Qwen3.5-0.8B), [2B card](https://huggingface.co/Qwen/Qwen3.5-2B) |
| Gemma 4 E2B/E4B | A configurable visual token budget; "Use lower budgets for classification, captioning, or video understanding"; targets "mobile and edge devices (E2B, E4B)"; intended usage includes "Image Data Extraction" | [card](https://huggingface.co/google/gemma-4-E2B-it) |
| LFM3-VL-2B | "designed for on-device visual tasks … It is not recommended for coding, multi-turn conversations, or complex reasoning." Recommends llama.cpp for "most on-device use cases" | [card](https://huggingface.co/LiquidAI/LFM3-VL-2B) |
| LFM2.5-VL-450M | "We recommend using it for general vision-language workloads, captioning and object detection. It's not well-suited for knowledge-intensive tasks or fine-grained OCR." | [card](https://huggingface.co/LiquidAI/LFM2.5-VL-450M) |
| Florence-2 | Task prompts are `<CAPTION>`, `<DETAILED_CAPTION>`, `<MORE_DETAILED_CAPTION>`, OCR, detection and grounding; the card lists no free-form question prompt, so it covers (a) but not (b) | [card](https://huggingface.co/microsoft/Florence-2-base) |
| PaliGemma 2 | "designed for class-leading fine-tune performance"; the mix variant is trained on "a mixture of the transfer tasks" | [card mirror](https://ai.google.dev/gemma/docs/paligemma/model-card-2) |

## 3. Licences and use restrictions

| Licence | Models | What it allows / requires | Source |
|---|---|---|---|
| Apache-2.0 | SmolVLM, SmolVLM2, Moondream 2, Qwen3-VL, Qwen3.5, **Gemma 4**, LLaVA-OneVision | Use, modify, redistribute, including commercially. Redistribution must include a copy of the licence, mark modified files, keep notices, and carry any NOTICE file's attributions (section 4) | [Apache-2.0 text](https://www.apache.org/licenses/LICENSE-2.0.txt); Gemma 4 on Apache-2.0: [Gemma 4 licence page](https://ai.google.dev/gemma/docs/gemma_4_license) |
| MIT | Florence-2, Phi-3.5-vision, Phi-4-multimodal | Keep "the above copyright notice and this permission notice" in all copies | [Florence-2 LICENSE](https://huggingface.co/microsoft/Florence-2-base/blob/main/LICENSE), [Phi-3.5 card](https://huggingface.co/microsoft/Phi-3.5-vision-instruct) |
| Gemma Terms of Use | Gemma 3, Gemma 3n, PaliGemma 2 (listed in the Appendix; Gemma 4 is explicitly excluded) | Redistribution must (1) include the use restrictions "as an enforceable provision in any agreement … governing the use and/or distribution", (2) pass the terms on, (3) ship a "Notice" file with the stated sentence. Use is bound by the Prohibited Use Policy, and "Google reserves the right to restrict (remotely or otherwise) usage". Google "claims no rights in Outputs" | [Gemma Terms](https://ai.google.dev/gemma/terms) |
| Qwen Research License | Qwen2.5-VL-3B | Licence granted "FOR NON-COMMERCIAL PURPOSES ONLY"; "Non-Commercial" means "for research or evaluation purposes only"; "If you are commercially using the Materials, you shall request a license from us." | [LICENSE](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct/blob/main/LICENSE) |
| LFM Open License v1.0 | LFM3-VL-2B, LFM2.5-VL-450M, LFM2-VL | Apache-style grant and redistribution terms, but commercial use is licensed only if the user's legal entity is under the "Threshold" of US$10 million annual revenue; above it, commercial use "is not licensed" | [LICENSE](https://huggingface.co/LiquidAI/LFM3-VL-2B/blob/main/LICENSE) |
| Moondream Model License 1.0 | Moondream 3 / 3.1 | Commercial use, redistribution and "Edge or on-device deployment" allowed; a separate commercial licence is needed only to offer Moondream "as a hosted or managed service" with general-purpose inference or fine-tuning | [Moondream licence](https://moondream.ai/licenses/model/1.0) |

Other things that look like restrictions but aren't licence terms:

- The Qwen3.5 small cards' "intended use cases are prototyping, … research or development" is guidance on a model whose licence is Apache-2.0 ([Qwen3.5-0.8B card](https://huggingface.co/Qwen/Qwen3.5-0.8B)).
- The Phi cards say "Nothing contained in this Model Card should be interpreted as … a restriction or modification to the license" ([Phi-3.5 card](https://huggingface.co/microsoft/Phi-3.5-vision-instruct)).
- The runtime's licence is separate from the model's: llama.cpp is MIT ([LICENSE](https://github.com/ggml-org/llama.cpp/blob/master/LICENSE)).

## 4. Bundling weights versus downloading at runtime

| Question | What the sources say | Source |
|---|---|---|
| Does the licence travel with a Hub download? | Hugging Face's terms: when content carries "a reasonable and customary license", it "is intended to remain under the terms of such license when further accessed, distributed, or used", and downloaded content is "subject to" the applicable licences | [HF Terms of Service](https://huggingface.co/terms-of-service) |
| Bundling Apache/MIT weights in the installer | Allowed; the app must carry the licence text and notices (Apache §4, MIT notice). Fixer already builds a third-party notices file for ONNX Runtime ([third-party-notices-lib.mjs](../../apps/desktop/scripts/third-party-notices-lib.mjs)) | [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0.txt) |
| Bundling Gemma 3 / PaliGemma 2 weights | Counts as "Distribution"; Fixer's own terms would have to include Gemma's use restrictions as an enforceable provision and ship the Notice file | [Gemma Terms §3.1](https://ai.google.dev/gemma/terms) |
| Downloading Gemma 3 / PaliGemma 2 from Google's repos at runtime | The repos are gated. Requesting access "can only be done from your browser" while logged in to a Hugging Face account; scripted downloads need "a user token". So an app can't fetch them silently: each person would need an HF account, an acceptance, and a token | [Gated models doc](https://huggingface.co/docs/hub/models-gated), [google/gemma-3-4b-it](https://huggingface.co/google/gemma-3-4b-it) |
| Ungated mirrors of Gemma 3 | `ggml-org/gemma-3-4b-it-GGUF` is not gated but is still tagged `license:gemma` | [repo](https://huggingface.co/ggml-org/gemma-3-4b-it-GGUF) |
| Whether a runtime download makes Fixer the "distributor" | Not answered by any source consulted. It matters for Gemma 3 and LFM; for Apache/MIT models it changes little | — |

## 5. Hugging Face terms for automated downloads

| Topic | What is documented | Source |
|---|---|---|
| Which bucket app downloads fall in | "Resolvers": URLs with `/resolve/`, "constructed by open source libraries (transformers, … llama.cpp, …) or AI applications (LM Studio, Jan, ollama, …) to download model/dataset files"; these have "the highest" limits | [Hub rate limits](https://huggingface.co/docs/hub/rate-limits) |
| Limits without an account | Anonymous users, per IP: 3,000 resolver requests per 5-minute window (as of September 2025); free users 5,000 | [Hub rate limits](https://huggingface.co/docs/hub/rate-limits) |
| What happens on excess | `429 Too Many Requests` with standard RateLimit headers; `huggingface_hub` ≥ 1.2.0 waits and retries automatically, and HF "strongly recommend[s]" it for programmatic access | [Hub rate limits](https://huggingface.co/docs/hub/rate-limits) |
| Terms specific to apps downloading for end users | None found in the Terms of Service beyond the licence clause above | [HF Terms of Service](https://huggingface.co/terms-of-service) |

A model download is a handful of resolver requests (one per file), so the per-IP limit is far above what one person's first-use download needs. Fixer's backend downloads through transformers.js, not `huggingface_hub`, so the automatic retry described there doesn't apply as-is.

## Gaps

- **No measured memory or speed on Apple Silicon** for any candidate; only SmolVLM-256M (<1 GB), SmolVLM 2.2B (5.02 GB) and Moondream 2 4-bit (2,450 MB on an NVIDIA GPU) state figures.
- **Quality on photographers' questions** (yes/no, graded) is unknown for every model; no card reports a task like it.
- **Gemma 4 E2B in ONNX Runtime**: only a community export was found; its token-embedding file alone is ~1.6 GB at q4f16 (larger than the decoder), so its real memory use is unclear.
- **Qwen3-VL and Qwen3.5 in ONNX**: no vendor export; Qwen3.5 has a community one; Qwen3-VL had none found.
- **Moondream** has no ONNX path in transformers.js and its newest version needs the vendor's Python engine.
- Whether a runtime download counts as distribution under the Gemma and LFM terms is a legal question no source answers.
- The LFM revenue threshold applies to the "Legal Entity" using the model; whether that means Fixer's publisher, each user, or both is not spelled out.

## What this means for Fixer's first use

These are options and their trade-offs, not a decision. They rest only on the tables above.

**Option A: stay in the SmolVLM family, ONNX, through the existing pipeline.** SmolVLM-256M or 500M Instruct (Apache-2.0, vendor ONNX in the repo, 0.2–0.5 GB quantized) is the same architecture the culling model already uses, so the Node/ONNX worker path needs the least new code. The cards claim both captioning and VQA. Trade-off: the smallest models; the cards' own emphasis is documents and captions, and how well they answer graded questions about a photo is unknown. SmolVLM 2.2B (q4f16 ≈ 1.4 GB, 5.02 GB stated minimum GPU RAM) is the step up in the same format.

**Option B: a newer vendor-supported on-device model with ONNX, GGUF and MLX builds.** LFM2.5-VL-450M (≈0.3 GB GGUF, ≈0.8 GB ONNX) and LFM3-VL-2B (≈1.3 GB GGUF, ≈1.5 GB ONNX, 1.6 GB MLX) are the only candidates whose vendor publishes all three formats and positions them for on-device use and captioning. Trade-off: the LFM Open License is not Apache. Commercial use is capped at US$10 M annual revenue, and LFM3-VL-2B's card advises against "complex reasoning".

**Option C: bundle a llama.cpp server binary and use GGUF.** This opens Qwen3-VL-2B (Qwen-official GGUF, Apache-2.0, ≈1.6 GB), Qwen3.5-0.8B (≈0.7 GB), Gemma 4 E2B (Google-official QAT GGUF, Apache-2.0, ≈4.3 GB) and Moondream 2, and llama.cpp's server speaks the OpenAI-compatible protocol Fixer's describe/score providers already use. Trade-off: a second native runtime to ship and keep updated (llama.cpp is MIT), and the person never sees a server, but Fixer runs one. Gemma 4 E2B is the largest download in this group.

**Option D: Gemma 3 / PaliGemma 2.** Possible, but gated downloads need each person's HF account and token, and bundling them brings the Gemma Terms' pass-through and Notice duties. Gemma 4 now covers the same family under Apache-2.0 without gating, so these look dominated by Option C.

**Ruled out by licence or size, on the evidence here:** Qwen2.5-VL-3B (non-commercial research licence); Moondream 3.1 (10.5 GB, Python engine); Phi-4-multimodal (5.1 GB int4, GPU build only). Phi-3.5-vision (MIT, 3.2 GB CPU int4 ONNX) is possible but large for what it offers here. Florence-2 can describe photos but can't answer questions, so it could serve only (a).

**Delivery, whichever model:** downloading at first use from ungated Hugging Face repos fits the per-IP limits with room to spare and matches how CLIP already arrives. Bundling Apache/MIT weights in the installer is allowed with the notices Fixer already generates for ONNX Runtime, at the cost of installer size. Pinning a repo revision (as the Moondream card recommends) avoids a silent change to the model under the person's scores.

---

Created using Anthropic Claude. Keep this on internal versions until a person has reviewed and checked the content against the linked sources; licence readings here are not legal advice.
