# Signal Model Delivery and Install (Fixer Desktop)

## Scope

This document covers the small ONNX "local signal" models used for photo-culling (face detection, pose, eye-state, emotion, aesthetics). They are separate from the LLM/VLM "System One" models, which are installed through the conversion job that runs `scripts/app-models/export_onnx.py` with `uv` and writes into the git-ignored `models/` directory. Signal models do not use `uv`, `export_onnx.py`, or `appModelsDir`, and no weights are committed to the public repo.

## Decided

### Directory layout and config

- Add a sibling directory `signal_models/` at the resolved data root; resolve it in `apps/visualizer/backend/src/config.ts` as `resolveDataPath('signal_models', 'signal_models')`, so `LT_DATA_DIR` redirects it like `appModelsDir`.
- Set `CONFIG_DEFAULTS.signalModelsDir = 'signal_models'`.
- Add `/signal_models/` to `.gitignore`; keep the existing `/models/` rule unchanged.
- Proposed layout:

```text
signal_models/
  NOTICE.md
  yunet/face_detection_yunet_2023mar.onnx
  face_landmarker/face_landmarker_Nx3x256x256.onnx
  face_attrib_net/face_attrib_net.onnx
  emotiefflib/enet_b0_8_best_afew.onnx
  nima/<owner-pinned-filename>.onnx
```

- The backend opens ONNX sessions only from `signalModelsDir`. Missing files are reported as "signal models not installed"; the backend does not download at runtime.

| Model | Local file | Source URL | Licence | Size | Caveat |
|---|---|---|---|---|---|
| YuNet face detection | `yunet/face_detection_yunet_2023mar.onnx` | https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx | MIT (OpenCV Zoo) | 0.23 MB | Fixed 640x640 input |
| MediaPipe Face Landmarker 478 | `face_landmarker/face_landmarker_Nx3x256x256.onnx` | https://github.com/yakhyo/mediapipe-face-mesh-onnx/releases/download/weights/face_landmarker_Nx3x256x256.onnx | Apache-2.0 | 4.86 MB | Third-party ONNX re-export of Google TFLite weights; not an official Google release |
| FaceAttribNet | `face_attrib_net/face_attrib_net.onnx` | https://github.com/yakhyo/face-attribute/releases/download/weights/face_attrib_net.onnx | BSD-3-Clause (Qualcomm/yakhyo face-attribute) | 43.3 MB | Preserve upstream copyright/attribution |
| EmotiEffLib emotion | `emotiefflib/enet_b0_8_best_afew.onnx` | https://raw.githubusercontent.com/sb-ai-lab/EmotiEffLib/main/models/affectnet_emotions/onnx/enet_b0_8_best_afew.onnx | Apache-2.0 | 16 MB | AffectNet training provenance; dataset terms need review |
| LAION aesthetics head | `aesthetics/aesthetics_predictor.onnx` | https://huggingface.co/vargr/aesthetics-onnx/resolve/main/output.onnx | Apache-2.0 | 3.7 MB | `AestheticsPredictorV2Linear` (768→1024→128→64→16→1) over CLIP ViT-L/14 embeddings; the vision tower (`Xenova/clip-vit-large-patch14`) loads through transformers.js, not this file |

### Install mechanism

- Add a dependency-free Node script at `scripts/signal-models/download.mjs` using built-in `fetch`, `crypto` SHA-256, and filesystem APIs. No Python, `uv`, or ONNX runtime is required for installation.
- Add `scripts/signal-models/manifest.json` as the single source of truth for each model: `id`, `url`, `sha256`, `dest` (relative to `signal_models/`), `size`, `licence`, `optional`, and attribution text. SHA-256 values are pinned during implementation by downloading the reviewed artifact once and recording the digest; values are not guessed in this document.
- Commit licence texts under `scripts/signal-models/licenses/` so NOTICE generation is offline and reproducible.
- Script flow per model: download to `<dest>.part`, verify SHA-256 and expected size, then atomically rename to `<dest>`. If the destination already exists, verify its checksum and skip; on mismatch, fail without overwriting.
- After successful install/check, generate `signal_models/NOTICE.md` from the manifest and committed licence texts. `--check` verifies existing files and NOTICE without downloading; `--only <id>` installs a single model.
- Invocation from the repo root: `node scripts/signal-models/download.mjs` (optionally exposed as a root package script, e.g. `signal-models:download`). Fresh machine: clone, then run once before starting the backend. No model network access is needed at application runtime.
- The script and NOTICE are small. The full weight set is not "a few MB": listed weights total about 64 MB before NIMA. If a few-MB download budget is required, default to YuNet plus Face Landmarker (~5.1 MB total) and mark FaceAttribNet, EmotiEffLib, and NIMA optional. This requires an owner decision below.

### NOTICE content

`signal_models/NOTICE.md` must contain, per installed model, the model name, source URL, local filename, SHA-256, licence identifier, attribution, and the full licence text. Include these model-specific notes:

- **YuNet**: OpenCV Zoo face detection model; MIT licence text; attribution to OpenCV Zoo; note fixed 640x640 input.
- **MediaPipe Face Landmarker 478**: `yakhyo/mediapipe-face-mesh-onnx`; Apache-2.0 licence text; attribution to the re-export project; explicit caveat that it is a third-party ONNX re-export of Google TFLite weights and not an official Google release.
- **FaceAttribNet**: Qualcomm/yakhyo face-attribute; BSD-3-Clause licence text including upstream copyright notice and disclaimer; attribution to the upstream project.
- **EmotiEffLib enet_b0_8 emotion**: `sb-ai-lab/EmotiEffLib`; Apache-2.0 licence text; attribution; caveat that the model has AffectNet provenance and AffectNet terms should be reviewed for downstream use.
- **LAION aesthetics head**: Apache-2.0 licence text and attribution; the head is a community re-export whose architecture matches the canonical `improved-aesthetic-predictor` (`AestheticsPredictorV2Linear`), verified against the upstream config.

## Needs Owner Decision

- **Model set and size budget**: include all five models (~64 MB+ before NIMA) by default, or adopt a small default (YuNet + Face Landmarker, ~5.1 MB) with the larger models optional.
- **NIMA source**: supply the canonical NIMA ONNX URL, expected size, filename, SHA-256, and attribution text. (Resolved: aesthetics uses the LAION head + CLIP ViT-L/14 tower instead of NIMA.)
- **MediaPipe re-export and AffectNet caveats**: confirm acceptance of the third-party re-export and AffectNet provenance risks for redistribution/commercial use, or replace these models with cleaner sources.
- **Pose and eye-state coverage**: the brief names pose and eye-state capabilities but provides no separate pose/eye ONNX URL or checksum; confirm whether they map to the listed models or require additional artifacts.
- **Invocation in setup/packaging**: decide whether `download.mjs` is manual developer setup only, part of CI/setup scripts, or a first-run/installer download for packaged desktop builds. The recommendation here is an explicit pre-run install step, not runtime fetching.
- **Source durability**: decide whether to rely on the listed Hugging Face/GitHub URLs or mirror reviewed artifacts internally; pinned checksums protect integrity but not URL availability.
