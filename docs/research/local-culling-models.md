# Open-source, offline-runnable models and licences for local culling signals

Research finding for Wayfinder ticket #634 (map #633).

Question: which open-source, offline-runnable models can supply each local visual-quality
signal a culling pass needs, and what architecture, ONNX/Node path, size, CPU/RAM cost,
input/output semantics, maintenance and licence do they carry?

Scope: face detection and landmarks/pose; eye state and gaze; expression, emotion and
kiss; image sharpness and per-face sharpness/quality; scene/aesthetic quality; face and
scene embeddings for duplicate grouping; object/QR detection where a signal needs it.

Method: primary sources only — official repositories, licence files, releases, model
cards and benchmark documentation, retrieved 2026-12-20; GitHub metadata via the GitHub
REST API and model files/metadata via the Hugging Face API and raw licence/README files.
Where a number is measured locally it says **measured** and gives the machine and method.
Licence conclusions below are a reading of the primary texts for commercial shipping in
an ISC-licensed desktop app at up to roughly US$1M annual revenue; they are not legal
advice. No revenue-capped licence was found among the viable candidates: the permissive
licences apply at any revenue, and the blocking ones are non-commercial at any revenue or
require a bespoke commercial licence (Ultralytics Enterprise, InsightFace, OpenFace,
LibreFace, AffectNet commercial) with no published ≤US$1M exemption in the documents
reviewed.

Local benchmark method (**measured**): Apple M4 (arm64), macOS 27.0.1, Node v22.22.3
(the host shell; the repo targets Node ≥24 in `apps/visualizer/backend/package.json`),
`onnxruntime-node` 1.24.3, CPU execution provider, `graphOptimizationLevel: 'all'`. Each
model ran in a fresh process, with a synthetic zero-valued single-image tensor at the
model's declared input shape (dynamic batch/height/width set to 1, except DINOv2-S at
224×224), 2 warm-ups then 15 timed `session.run` calls (10 for the three large models);
median reported; peak RSS is the process peak during load + inference (Node baseline is
about 60 MB). This measures raw inference only — no decode, resize, alignment or
post-processing — and is a lower bound on per-photo cost.

---

## Verdicts

| # | Signal | Primary | Fallback | Shipping licence |
|---|---|---|---|---|
| 1 | Face detection | **YuNet** (OpenCV Zoo, MIT) | MediaPipe BlazeFace ONNX export (Apache-2.0) | MIT / Apache-2.0 |
| 2 | Face landmarks + head pose | **MediaPipe Face Landmarker 478 ONNX export** (Apache-2.0) + PnP / transformation matrix | **PIPNet** 68/98 ONNX (MIT) or **yakhyo head-pose MobileNetV2 ONNX** (MIT) | Apache-2.0 / MIT |
| 3 | Eye state (open/closed) | **FaceAttribNet ONNX** (Qualcomm, BSD-3-Clause) | MediaPipe blendshapes `eyeBlinkLeft/Right` (Apache-2.0, TFLite) or EAR from 68 landmarks | BSD-3-Clause / Apache-2.0 |
| 4 | Gaze / looking away | **MediaPipe Face Landmarker iris landmarks + `eyeLook*` blendshapes** (Apache-2.0) | MobileGaze / L2CS-Net ONNX — **flag:** trained only on Gaze360 (non-commercial research terms) | Apache-2.0; fallback flagged |
| 5 | Expression / emotion | **EmotiEffLib `enet_b0_8` ONNX** (Apache-2.0; AffectNet provenance caveat) | OpenCV Zoo Progressive Teacher (Apache-2.0 per README) or FER+ ONNX (MIT) | Apache-2.0 / MIT |
| 6 | Kiss | **CLIP zero-shot** (OpenAI CLIP, MIT; already in app) | **SmolVLM-256M-Instruct** prompt (Apache-2.0, ONNX available) | MIT / Apache-2.0 |
| 7 | Image sharpness | **Classical variance-of-Laplacian / Tenengrad** on luma (no model) | NIMA technical head (Apache-2.0) or MUSIQ (Apache-2.0) | none / Apache-2.0 |
| 8 | Per-face sharpness + quality | **Aligned face-crop Laplacian variance + eDifFIQA-T** (CC-BY-4.0) | Classical crop sharpness + pose/eye-open heuristics | CC-BY-4.0 |
| 9 | Scene / aesthetic quality | **NIMA MobileNet aesthetic + technical** (idealo, Apache-2.0; convert to ONNX) | LAION improved-aesthetic-predictor (Apache-2.0; needs CLIP ViT-L/14) or MUSIQ (Apache-2.0) | Apache-2.0 |
| 10 | Face embeddings | **AuraFace-v1** (fal, Apache-2.0; commercial training data) | **SFace** (OpenCV Zoo, Apache-2.0; research-dataset provenance caveat) | Apache-2.0 |
| 11 | Scene embeddings | **CLIP ViT-B/32** (MIT; already in app) | SigLIP2 base ONNX (Apache-2.0) or DINOv2-base (Apache-2.0) | MIT / Apache-2.0 |
| 12 | Object detection | **YOLOX_s** (OpenCV Zoo, Apache-2.0) | **NanoDet-Plus** (OpenCV Zoo, Apache-2.0) | Apache-2.0 |
| 13 | QR detection / decode | **zxing-wasm** (MIT, Node-supported WASM) | **jsQR** (Apache-2.0, pure JS) or quirc (ISC) | MIT / Apache-2.0 / ISC |

Licences that **block shipping** without a separate commercial agreement or a
relicensing decision: InsightFace models (SCRFD, ArcFace, 106-landmark, gender/age),
OpenFace, LibreFace, MobileCLIP, IQA-PyTorch, Ultralytics YOLO (AGPL-3.0 or Enterprise),
and the Gaze360-only gaze checkpoints on training-data terms. EdgeFace has conflicting
terms (BSD-3-Clause on GitHub, CC BY-NC-SA 4.0 on Hugging Face). Details in
[Licence blockers and provenance flags](#licence-blockers-and-provenance-flags).

---

## 1. Face detection

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **YuNet** (`face_detection_yunet_2023mar` / `2026may`) | Tiny anchor-free CNN (millisecond-level detector) | Native ONNX from OpenCV Zoo; run with `onnxruntime-node` or OpenCV `FaceDetectorYN` | fp32 **0.23 MB**, int8 **0.10 MB**, int8bq **0.12 MB** | **Measured** 8.2 ms at fixed 640×640, load 14 ms, peak RSS 152 MB. OpenCV benchmark 0.69 ms at 160×120 on Intel 12700K | Tensor `[1,3,640,640]` (2023mar fixed) or dynamic H/W (2026may); output per face is 15 values: bbox x,y,w,h; right eye; left eye; nose tip; right mouth corner; left mouth corner; score | opencv_zoo last push 2026-10-20; model source `libfacedetection.train`; WIDER Face AP 0.834/0.824/0.708 | **MIT** (`models/face_detection_yunet/LICENSE`) |
| MediaPipe BlazeFace (short-range / full-range) | Single-shot mobile detector; 6 keypoints | Official `.tflite` via MediaPipe Face Detector (`@mediapipe/tasks-vision` is web/WASM; Node not supported); ONNX export by yakhyo/mediapipe-face-mesh-onnx | short-range **230 KB** fp16; full-range **1.08 MB**; ONNX **0.47 MB** | **Measured** ONNX 1.0 ms at 128×128, peak RSS 80 MB | Short-range: face bbox + 6 keypoints (eyes, nose tip, mouth, tragions) | Model card 2026-11; mediapipe repo active | **Apache-2.0** (HF model card; export repo) |
| CenterFace | Anchor-free face detector + 5 landmarks | ONNX files in repo (`models/onnx/centerface.onnx`, `centerface_bnmerged.onnx`) | 7.3 MB | Not measured | Face boxes + 5 landmarks | Last push 2021-11-12 — stale | MIT (repo) |

Notes:

- YuNet's 2023mar ONNX has a fixed input shape; the 2026may re-export has symbolic height
  and width so the same graph runs at any resolution
  ([opencv_zoo YuNet README](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet)).
  The 15-value output layout is documented in
  [`face.hpp`](https://github.com/opencv/opencv/blob/4.x/modules/objdetect/include/opencv2/objdetect/face.hpp).
  Files and exact sizes are in the
  [Hugging Face mirror](https://huggingface.co/opencv/face_detection_yunet/tree/main).
- BlazeFace's six keypoints are documented on the
  [MediaPipe Face Detector page](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector);
  file sizes and Apache-2.0 metadata are on the
  [litert-community model card](https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range)
  and the full-range model is 1.08 MB. The ONNX export is from
  [yakhyo/mediapipe-face-mesh-onnx](https://github.com/yakhyo/mediapipe-face-mesh-onnx)
  (Apache-2.0), built from the TFLite weights.
- **Do not ship InsightFace SCRFD.** InsightFace's README says its code is MIT but "the
  training data containing the annotation (and the models trained with these data) are
  available for non-commercial research purposes only", and its model zoo states "**ALL
  models are available for non-commercial research purposes only**"
  ([README](https://github.com/deepinsight/insightface#license),
  [model zoo](https://github.com/deepinsight/insightface/tree/master/model_zoo)).
  Commercial licensing is directed to `recognition-oss-pack@insightface.ai`. DeepFace's
  README likewise warns that wrapped models inherit their upstream licences and training
  dataset terms ([DeepFace licence section](https://github.com/serengil/deepface#licence)).
- `YOLOv5-Face` (deepcam-cn/yolov5-face) is GPL-3.0 and `YOLOv8-Face` is Ultralytics
  AGPL-3.0 in the UniFace attribution register
  ([UniFace attribution](https://github.com/yakhyo/uniface/blob/main/docs/license-attribution.md));
  both are copyleft and not suitable for the app without a commercial licence.

Recommendation: **YuNet primary** (tiny, fast, MIT, first-party OpenCV Zoo ONNX with
5-landmark output that also feeds SFace's alignCrop and the 112×112 face-crop models);
**BlazeFace ONNX export fallback** (Apache-2.0, even smaller, 6 keypoints).

---

## 2. Face landmarks and pose

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **MediaPipe Face Landmarker** (478 landmarks) | BlazeFace detector + FaceMesh V2 landmark model (FP16 TFLite `.task`); ONNX re-export | Official `face_landmarker.task` needs MediaPipe Tasks runtime (TFLite; Node not supported). Node path: **yakhyo/mediapipe-face-mesh-onnx** ONNX export `face_landmarker_Nx3x256x256.onnx` + BlazeFace ONNX | `.task` **3.76 MB**; ONNX landmarker **4.86 MB** (4,864,717 B), BlazeFace ONNX **0.47 MB** | **Measured** landmarker 3.8 ms, load 22.5 ms, peak RSS 96 MB; BlazeFace 1.0 ms / 80 MB (both batch 1) | ONNX input `[batch,3,256,256]` → `landmarks [batch,478,3]` (x,y,z; 468 mesh + 10 iris points) + score. Official task adds 52 blendshape scores and 4×4 facial transformation matrix | Google repo active; ONNX export repo pushed 2026-10-20 (single maintainer) | **Apache-2.0** for Google model/weights; ONNX export repo Apache-2.0 |
| **PIPNet** (68 or 98 landmarks) | ResNet-18 backbone, heat-map + offset heads | `yakhyo/pipnet-onnx` releases: `pipnet_r18_wflw_98.onnx`, `pipnet_r18_300w_celeba_68.onnx` | 98-pt **49.3 MB** (47 MiB), 68-pt **47.9 MB** | **Measured** 17.7 ms, load 28.5 ms, peak RSS 231 MB at 256×256 | `input [1,3,256,256]` → 5 tensors (`cls_map [1,98,8,8]`, `offset_x`, `offset_y`, `nb_x`, `nb_y`); decode to `(98,2)` points | Original repo last push 2023-02-14; ONNX export repo pushed 2026-10-20 | **MIT** (original + export repo) |
| yakhyo head-pose (6DRepNet-style) | MobileNetV2 / V3 / ResNet backbone, 6D rotation head | ONNX releases: `mobilenetv2.onnx`, `mobilenetv3_small.onnx`, ResNet variants | MobileNetV2 **8.9 MB**, MobileNetV3 small **6.1 MB**, ResNet-18 **44.7 MB** | Not measured | Face crop → yaw/pitch/roll; trained on 300W-LP, evaluated on AFLW2000 | Pushed 2026-10-20 | **MIT** (repo) |
| yinguobing head-pose | 68-landmark CNN + PnP | ONNX assets in repo/release: `face_detector.onnx` 3.29 MB, `face_landmarks.onnx` 29.4 MB | 32.7 MB total | Not measured | Face image → 68 landmarks → PnP pose | Last push 2024-09-02 | MIT (repo) |
| 6DRepNet (original) | RepVGG-B1g2 + 6D rotation head | PyTorch; checkpoint not in repo; LiteRT port 157 MB exists | — | — | Face crop 224×224 → 6D rotation | Pushed 2024-07-02 | MIT (repo) |

Notes:

- The official MediaPipe Face Landmarker outputs **478 3D landmarks, 52 blendshape
  scores and 4×4 transformation matrices**
  ([Face Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)).
  Its published model `face_landmarker.task` is 3.76 MB with Apache-2.0 metadata
  ([HF card](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker)).
  The maintainer answered a Node.js usage report with "Node is not a supported runtime for
  these libraries (yet)" ([mediapipe issue #5237](https://github.com/google-ai-edge/mediapipe/issues/5237)),
  which is why the ONNX re-export is the Node path.
- The ONNX export repo documents that it rebuilds the graphs from Google's TFLite weights
  (including the 478-point landmarker from `face_landmarker.task`) and emits pure-ONNX
  float32 graphs; release assets are 4,864,717 B (landmarker), 2,466,068 B (Face Mesh
  468), 470,549 B (BlazeFace) ([README](https://github.com/yakhyo/mediapipe-face-mesh-onnx),
  [Apache-2.0 LICENSE](https://github.com/yakhyo/mediapipe-face-mesh-onnx/blob/main/LICENSE)).
  These are third-party re-exports, not Google-signed binaries; keep the upstream
  `.task` hash and regenerate if the conversion is ever suspect. The ONNX landmarker
  graph returns landmarks and score only — not blendshapes.
- Head pose can be computed geometrically from the 478 landmarks or the official 4×4
  transformation matrix without another model; use the 6DRepNet-style MobileNetV2 ONNX
  (MIT, 8.9 MB) when an explicit yaw/pitch/roll network is wanted
  ([yakhyo/head-pose-estimation](https://github.com/yakhyo/head-pose-estimation)). It is
  trained on 300W-LP and evaluated on AFLW2000 as stated in its README.
- PIPNet's original repo is MIT ([LICENSE](https://github.com/jhb86253817/PIPNet/blob/master/LICENSE));
  the ONNX exports and sizes are from
  [yakhyo/pipnet-onnx](https://github.com/yakhyo/pipnet-onnx). It is trained on
  WFLW and 300W+CelebA according to the original README
  ([PIPNet README](https://github.com/jhb86253817/PIPNet)). The upstream Google MediaPipe
  model is the cleaner licence provenance (Apache-2.0 weights), at the cost of relying on
  a converter repository.

Recommendation: **MediaPipe Face Landmarker 478 ONNX export primary**; **PIPNet ONNX
fallback** when an independent landmark implementation is needed; derive pose via PnP or
use the MobileNetV2 head-pose ONNX if a dedicated regressor is preferred.

---

## 3. Eye state (open / closed, blink)

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **FaceAttribNet** (Qualcomm AI Hub) | 10.84 M-param lightweight CNN | `yakhyo/face-attribute` release `face_attrib_net.onnx` (opset 17, dynamic batch) | **43.3 MB** (43,296,036 B) | **Measured** 14.7 ms, load 19.1 ms, peak RSS 214 MB at 128×128 | `image [batch,3,128,128]` → `probability [batch,5]`, five independent binary heads: `left_eye_open`, `right_eye_open`, `eyeglasses`, `mask`, `sunglasses` | Qualcomm `ai-hub-models` active (pushed 2026-12-20); export repo 2026-10-20 | **BSD-3-Clause** (Qualcomm + yakhyo) |
| MediaPipe blendshapes (`eyeBlinkLeft`, `eyeBlinkRight`, `eyeSquint*`, `eyeWide*`, `eyeLook*`) | Face Landmarker blendshape head | Official `.task` via MediaPipe Tasks (TFLite; Node unsupported); not in the 478-landmark ONNX export | 3.76 MB `.task` bundle | Same landmarker pipeline | 52 ARKit-style coefficients per face, including 16 eye coefficients | Google repo active | **Apache-2.0** |
| Geometric EAR | Eye-contour landmarks from PIPNet 68/98 or MediaPipe mesh | Pure JS on landmark output | 0 extra bytes | negligible | Eye aspect ratio → open/closed threshold calibrated per dataset | — | No new model (upstream landmark licences apply) |

Notes:

- FaceAttribNet is described by Qualcomm as architecture developed and trained by
  Qualcomm on a proprietary dataset of faces
  ([model README](https://github.com/qualcomm/ai-hub-models/tree/main/src/qai_hub_models/models/face_attrib_net));
  the repo and the ONNX export are BSD-3-Clause
  ([LICENSE](https://github.com/qualcomm/ai-hub-models/blob/main/LICENSE),
  [yakhyo/face-attribute](https://github.com/yakhyo/face-attribute)). Its README stresses
  the five outputs are independent probabilities, not a softmax: threshold each one
  separately. Because it also predicts `eyeglasses`/`sunglasses`, those can be carried as
  their own culling signals or ignored.
- MediaPipe's 52 blendshape names are defined in
  [`face_blendshapes_graph.cc`](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/cc/vision/face_landmarker/face_blendshapes_graph.cc):
  `eyeBlinkLeft`, `eyeBlinkRight`, `eyeLookDownLeft/Right`, `eyeLookInLeft/Right`,
  `eyeLookOutLeft/Right`, `eyeLookUpLeft/Right`, `eyeSquintLeft/Right`,
  `eyeWideLeft/Right`, alongside brow, jaw, mouth and nose coefficients. The docs note the
  `*Left`/`*Right` names refer to the subject, so mirrored input swaps them
  ([Face Landmarker docs](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker)).
  Getting these in Node means running the TFLite bundle through a conversion or a
  JS/WASM runtime, since Google does not support Node for tasks-vision.
- **Blocked:** OpenFace's licence is titled "ACADEMIC OR NON-PROFIT ORGANIZATION
  NONCOMMERCIAL RESEARCH USE ONLY" and grants use "for noncommercial research purposes,
  without the right to sublicense"
  ([OpenFace licence](https://github.com/TadasBaltrusaitis/OpenFace/blob/master/OpenFace-license.txt)).

Recommendation: **FaceAttribNet ONNX primary** for per-face eye openness (BSD-3-Clause,
pure ONNX, 14.7 ms measured); **MediaPipe `eyeBlink*` blendshapes** as the fallback when
the official MediaPipe runtime/conversion is available, with geometric EAR as a
zero-model last resort.

---

## 4. Gaze / looking away

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **MediaPipe Face Landmarker** iris + `eyeLook*` | 478 landmarks (10 iris points) + blendshape head | 478 landmark ONNX via yakhyo export; `eyeLook*` coefficients only in official `.task` | 4.86 MB ONNX / 3.76 MB `.task` | **Measured** 3.8 ms (landmarks only) | Iris-centre offset within eye contour is computable from landmarks; blendshapes give per-eye `eyeLookIn/Out/Up/Down` strengths | Active | **Apache-2.0** |
| MobileGaze (yakhyo/gaze-estimation) | L2CS-Net architecture with ResNet-18/34/50, MobileNetV2, MobileOne-S0 backbones | ONNX releases: `mobileone_s0_gaze.onnx`, `mobilenetv2_gaze.onnx`, `resnet18_gaze.onnx`, etc. | MobileOne-S0 **4.97 MB**, MobileNetV2 **9.79 MB**, ResNet-18 **45.1 MB**, ResNet-34 **85.5 MB**, ResNet-50 **95.4 MB** | Not measured; MobileOne-S0/MobileNetV2 are sub-10 MB | Face crop → gaze yaw/pitch angles. README MAE on Gaze360 test: 11.33° (ResNet-34) to 13.07° (MobileNetV2) | Pushed 2026-12-04 | **MIT** code/checkpoints, **but all models trained only on Gaze360** — flag below |
| L2CS-Net (original) | ResNet-50, L2CS loss | PyTorch; `L2CSNet_gaze360.pkl` from linked Drive folder | ~95 MB (ResNet-50) | Not measured | Eye/face crop → yaw/pitch | Last push 2024-02-02 | **MIT** code; Gaze360 training data |
| Gaze-LLE (`fkryan/gazelle`) | Frozen DINOv2 encoder + lightweight gaze-target decoder | PyTorch; not ONNX; predicts where in the scene a person looks, not eye direction | DINOv2-scale | Heavy | Full image + head box → gaze heatmap/target | Pushed 2026-03-18 | MIT code; DINOv2 weights Apache-2.0 |

Notes:

- **Gaze360 is a blocker for the learned gaze-direction checkpoints unless clarified.**
  The Gaze360 repository states: "The usage of the dataset and the code is for
  non-commercial research use only", and the repo is archived
  ([Gaze360 README](https://github.com/erkil1452/gaze360)). L2CS-Net is MIT-licensed code
  ([LICENSE](https://github.com/Ahmednull/L2CS-Net/blob/main/LICENSE)), but its released
  weights were trained on Gaze360 (`L2CSNet_gaze360.pkl` in the
  [README](https://github.com/Ahmednull/L2CS-Net)); MobileGaze states plainly "All models
  are trained only on **Gaze360** dataset" ([README](https://github.com/yakhyo/gaze-estimation)).
  The weights have no separate licence text, so their commercial status rests on the
  dataset's non-commercial terms. Treat them as **non-commercial until the dataset
  authors clarify or grant permission**; the MIT code licence does not override the
  training-data terms.
- The Apache-2.0 path is MediaPipe's iris landmarks (points 468–477 of the 478-point
  mesh) and the eye-look blendshapes. These are relative eye-movement signals, not
  calibrated degrees of gaze; pair with a per-face calibration or use them as a
  "looking away / eyes averted" score rather than absolute gaze.
- Gaze-LLE is a different task (gaze target in the scene) and depends on a DINOv2 encoder
  ([repo](https://github.com/fkryan/gazelle)); it is MIT code and DINOv2 is Apache-2.0
  ([DINOv2 licence](https://github.com/facebookresearch/dinov2#license)), but it is not a
  small Node/ONNX signal.

Recommendation: **MediaPipe iris landmarks + eye-look blendshapes (Apache-2.0) primary**;
**MobileGaze/L2CS-Net ONNX fallback only after the Gaze360 terms are resolved** (flagged
blocking in the meantime).

---

## 5. Expression, emotion and kiss

### 5.1 Facial expression / emotion

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **EmotiEffLib** `enet_b0_8_best_afew` / `enet_b2_8` | EfficientNet-B0 / B2 fine-tuned on AffectNet; also MobileViT / MBF variants | ONNX files committed in repo (`models/affectnet_emotions/onnx/`) + Python package | enet_b0 **16.0 MB**, enet_b2 **30.8 MB**, mobilevit_va_mtl **39.4 MB**, mbf_va_mtl **8.25 MB** | **Measured** enet_b0_8: 8.9 ms, load 31.7 ms, peak RSS 144 MB. README: 59 ms (b0) / 191 ms (b2) on Snapdragon 888 | `input [batch,3,224,224]` → `output [batch,8]` logits; classes Anger, Contempt, Disgust, Fear, Happiness, Neutral, Sadness, Surprise (7-class variant drops Contempt). README AffectNet accuracy: 8-class 60.95–63.03%, 7-class 64.63–66.51% | Pushed 2026-11-26 | **Apache-2.0**; README says "no limitation for both academic and commercial usage". Training data AffectNet — see caveat |
| **OpenCV Zoo Progressive Teacher** | MobileFaceNet backbone | Native ONNX from OpenCV Zoo; input aligned with 5 landmarks, 112×112 | fp32 **4.79 MB**, int8 **1.36 MB**, int8bq **1.38 MB** | **Measured** 2.8 ms, load 14 ms, peak RSS 97 MB; OpenCV benchmark 1.79 ms at 112×112 on Intel 12700K | `data [1,3,112,112]` RGB, mean/std 0.5 → `label [1,7]` logits: angry, disgust, fearful, happy, neutral, sad, surprised | opencv_zoo pushed 2026-10-20; model from 2022 | README: "All files in this directory are licensed under Apache 2.0 License" (note: the directory did not contain a `LICENSE` file at retrieval) |
| **FER+** (`emotion-ferplus-8`) | CNTK CNN | ONNX Model Zoo; direct `onnxruntime-node` | fp32 **34 MB**, int8 **19 MB** | **Measured** fp32 5.5 ms, load 28.2 ms, peak RSS 194 MB | `Input3 [1,1,64,64]` grayscale → 8 scores: neutral, happiness, surprise, sadness, anger, disgust, fear, contempt; apply softmax | ONNX Model Zoo pushed 2026-12-01; model from 2016 paper | **MIT** (`SPDX-License-Identifier: MIT` in model README) |
| trpakov/vit-face-expression | ViT-base-patch16-224 | ONNX in HF repo (`onnx/model.onnx`) and `onnx-community/vit-face-emotion-recognition-ONNX` | **343 MB** fp32, **87 MB** int8 | Not measured; ViT-scale | 224×224 RGB → 7 FER2013 classes; card reports test accuracy 0.7116 | Card last modified 2025-02 | Apache-2.0 (model card) |
| LibreFace | AU/expression toolkit | PyTorch/ONNX? no ONNX distributed; uses MediaPipe detector | — | — | Facial action units / expression | Pushed 2026-06-19 | **Non-commercial**: educational, research and non-profit use only; commercial use by agreement with USC Stevens |

Notes:

- EmotiEffLib's licence text and README are explicit that code is Apache-2.0 with no
  academic/commercial limitation, and the ONNX models are in the repository
  ([EmotiEffLib](https://github.com/sb-ai-lab/EmotiEffLib),
  [ONNX model directory](https://github.com/sb-ai-lab/EmotiEffLib/tree/main/models/affectnet_emotions/onnx)).
  **Provenance caveat:** the models were trained on AffectNet, whose agreement limits use
  to "non-commercial research and educational purposes" and requires a commercial licence
  from the University of Denver for for-profit use; its site says the database is
  "released for research purposes only"
  ([AffectNet agreement](http://mohammadmahoor.com/wp-content/uploads/2024/06/AffectNet-Agreement-v2.1-10May2024.pdf),
  [AffectNet page](https://www.mohammadmahoor.com/pages/databases/affectnetplus/)).
  The model authors' Apache-2.0 grant covers their release, but a downstream commercial
  shipper should record this provenance risk and take advice before shipping if
  strictness matters.
- OpenCV Zoo Progressive Teacher README states the model classifies seven basic
  expressions, uses MobileFaceNet, and evaluates on RAF-DB at 88.27%; README input
  preprocessing is 112×112 RGB with 0.5/0.5 mean/std after 5-point alignment, and output is
  a 7-way argmax over the listed order
  ([README](https://github.com/opencv/opencv_zoo/tree/main/models/facial_expression_recognition),
  [`facial_fer_model.py`](https://github.com/opencv/opencv_zoo/blob/main/models/facial_expression_recognition/facial_fer_model.py)).
  Its model was evaluated on RAF-DB (also a research expression dataset), and the
  directory lacks a standalone `LICENSE` file despite the README's Apache-2.0 statement —
  a small evidence gap worth resolving if chosen.
- FER+ is the clearest permissive model licence in this group (MIT in the ONNX Model
  Zoo README), with simple grayscale 64×64 input, 8 outputs and a 19 MB int8 option
  ([ONNX Model Zoo FER+](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/emotion_ferplus)).
  It is an older (2016) model; accuracy is not directly comparable to AffectNet-trained
  models.
- **Blocked:** OpenFace (non-commercial research only, see §3), LibreFace (non-commercial
  research/non-profit only; commercial enquiries to USC Stevens)
  ([LICENSE.rst](https://github.com/ihp-lab/LibreFace/blob/main/LICENSE.rst)), and
  PyIQA / IQA-PyTorch (PolyForm Noncommercial License 1.0.0)
  ([LICENSE](https://github.com/chaofengc/IQA-PyTorch/blob/main/LICENSE)) — so do not
  pull models through PyIQA.

Recommendation: **EmotiEffLib `enet_b0_8` ONNX primary** (Apache-2.0, ONNX in repo,
8-class with Contempt, 8.9 ms measured; record the AffectNet provenance caveat);
**OpenCV Zoo Progressive Teacher fallback** (Apache-2.0 per README, 4.8 MB, 2.8 ms) or
**FER+ ONNX as the low-risk licence fallback** (MIT, 19 MB int8).

### 5.2 Kiss

No dedicated, maintained, explicitly licensed kiss detector was found in the GitHub or
Hugging Face searches for "kiss"/"kissing" on 2026-12-20 (Hugging Face's image-classification
filter returned no results; GitHub results were unrelated — e.g. `Bartzi/kiss` is scene
text recognition, not kissing detection, and is GPL-3.0). Treat "kiss" as a zero-shot /
VLM prompt signal rather than a bespoke classifier:

| Approach | How | Model size / cost | Licence |
|---|---|---|---|
| **CLIP zero-shot** (primary) | Score "a photo of a couple kissing" vs "a photo of people not kissing" (or per face-pair crop) using CLIP text + image encoders. CLIP ViT-B/32 vision ONNX is already used by the app; only the text encoder ONNX is additional | Text encoder `text_model.onnx` **254 MB** fp32 / **64.5 MB** quantized; shared vision encoder already loaded (351.7 MB fp32 / 88.7 MB int8 from [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/main)) | **MIT** ([openai/CLIP](https://github.com/openai/CLIP), HF card `mit`) |
| **SmolVLM-256M-Instruct** (fallback) | Prompt "Are the people in this photo kissing? Answer yes or no" (VLM generation). The app already installs/converts SmolVLM (Idefics3-family) models in `models/` (`docs/adr/0020-laya-in-node-through-onnx.md`, `apps/visualizer/CONTEXT.md`) | ONNX files in model repo: `vision_encoder.onnx` **374 MB** fp32 / 94 MB q8, `decoder_model_merged.onnx` **541 MB** fp32 / 137 MB q8 | **Apache-2.0** ([model card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct)) |

Notes: CLIP zero-shot needs threshold calibration per library; a kiss is not a facial
expression in the standard 7/8-class FER label sets. The VLM path costs hundreds of ms per
photo (large decoder) and should be reserved for borderline frames if used at all.
Florence-2-base-ft is another MIT-licensed VLM option (0.46 GB weights,
[model card](https://huggingface.co/microsoft/Florence-2-base-ft)) but has no first-party
ONNX export listed.

Recommendation: **CLIP zero-shot primary** (no new architecture, MIT, already in app);
**SmolVLM-256M-Instruct prompt fallback** (Apache-2.0).

---

## 6. Image sharpness and per-face sharpness / quality

### 6.1 Whole-image sharpness

| Approach | Method | Size / cost | Licence |
|---|---|---|---|
| **Classical focus metrics** (primary) | Variance of Laplacian and Tenengrad over luma, optionally CPBD; computed on the preview bytes in JS | 0 model bytes; single pass over the preview (milliseconds); deterministic, no training data | None — your own code. Reference implementations: `WillBrennan/BlurDetection2` MIT | 
| **NIMA technical head** (fallback) | MobileNet regressor trained on TID2013 (see §7) | 13.2 MB hdf5 → ONNX; 224×224 | Apache-2.0 |
| **MUSIQ** (alternative learned fallback) | Multi-scale image quality transformer; checkpoints for AVA, KonIQ, PaQ2PiQ, SPAQ | Checkpoints from Google's `gresearch/musiq` bucket; no first-party ONNX — conversion required; transformer-scale cost | Apache-2.0 (google-research repo) |

Notes: the classical metrics need no licence review, run on already-decoded previews and
are the cheapest way to supply an "image sharpness" signal. `BlurDetection2` shows the
standard variance-of-Laplacian approach ([repo](https://github.com/WillBrennan/BlurDetection2),
MIT). MUSIQ is Apache-2.0 in the google-research repository and its checkpoints are listed
in its README ([MUSIQ README](https://github.com/google-research/google-research/tree/master/musiq));
the README calls it "not an official Google product". It is heavier than the classical
metrics and has no ready ONNX export.

### 6.2 Per-face sharpness and face quality

| Approach | Method | Size / cost | Licence |
|---|---|---|---|
| **Crop sharpness** (primary component) | Run variance-of-Laplacian / Tenengrad on the aligned 112×112 face crop (the same crop fed to SFace/eDifFIQA) | 0 model bytes | None |
| **eDifFIQA-T** (primary quality score) | MobileFaceNet backbone + quality regression head; aligned 112×112 RGB face crop, normalised to [-1,1]; outputs scalar quality score, higher = better | **7.27 MB** ONNX (`ediffiqa_tiny_jun2024.onnx`); **measured** 2.9 ms, load 16.9 ms, peak RSS 99 MB | **CC-BY-4.0** (OpenCV Zoo model directory `LICENSE`; attribution required) |
| eDifFIQA variants (S/M/L) | Larger IResNet backbones; T has 1.7 M params and 6.6 MB, S 24.6 M / 93.7 MB, M 44.1 M / 168.3 MB, L 65.7 M / 250.6 MB; score roughly [0,1] | Larger; ONNX releases in yakhyo/face-image-quality-assessment | MIT for that repo's exports; original code MIT; OpenCV Zoo model dir CC-BY-4.0 |
| `pterhoer/FaceImageQuality` (SER-FIQ), `fdbtrs/CR-FIQA`, `javier-hernandezo/FaceQnet` | Research face-quality models | — | **No licence file detected** on GitHub → all rights reserved; do not ship without written permission |
| `irvingmeng/MagFace` etc. | Face-recognition models with quality-related norms | — | Not needed; training-data caveats (MS1MV2) |

Notes: eDifFIQA's OpenCV Zoo README says it combines a pretrained MobileFaceNet backbone
with a quality regression head and predicts a quality score for aligned face samples,
higher being better; the README ends with "All files in this directory are licensed under
CC-BY-4.0" ([model README](https://github.com/opencv/opencv_zoo/tree/main/models/face_image_quality_assessment_ediffiqa),
[LICENSE](https://github.com/opencv/opencv_zoo/blob/main/models/face_image_quality_assessment_ediffiqa/LICENSE)).
The demo preprocesses with RGB resize to 112×112 and `(x/255 − 0.5)/0.5` normalisation
([`ediffiqa.py`](https://github.com/opencv/opencv_zoo/blob/main/models/face_image_quality_assessment_ediffiqa/ediffiqa.py)).
The original eDifFIQA repository is MIT-licensed
([LSIbabnikz/eDifFIQA](https://github.com/LSIbabnikz/eDifFIQA)); larger variants and their
param counts/sizes are listed in
[yakhyo/face-image-quality-assessment](https://github.com/yakhyo/face-image-quality-assessment)
(MIT). The paper reports state-of-the-art FIQA results
([IEEE 10468647](https://ieeexplore.ieee.org/document/10468647)).
SER-FIQ, CR-FIQA and FaceQnet returned no licence metadata via the GitHub API and have no
LICENSE file surfaced in their repositories
([FaceImageQuality](https://github.com/pterhoer/FaceImageQuality),
[CR-FIQA](https://github.com/fdbtrs/CR-FIQA),
[FaceQnet](https://github.com/javier-hernandezo/FaceQnet)) — treat as unlicensed.

Recommendation: **aligned-crop Laplacian variance + eDifFIQA-T (CC-BY-4.0) primary**;
**classical crop sharpness + pose / eye-open heuristics fallback** (no additional model and
no licence surface).

---

## 7. Scene / aesthetic quality

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **NIMA MobileNet (idealo)** | MobileNet base + dropout + 10-unit dense softmax; transfer-learned from ImageNet; separate aesthetic and technical models | Keras `.hdf5` weights committed in repo; no first-party ONNX — one-time conversion (e.g. `tf2onnx` via the repo's `uv` export pattern), then `onnxruntime-node` | aesthetic `weights_mobilenet_aesthetic_0.07.hdf5` **13.17 MB**; technical `weights_mobilenet_technical_0.11.hdf5` **13.17 MB** | Not measured as ONNX; MobileNet at 224×224 is comparable to the small CNN models above (expect single-digit to low-tens ms, <200 MB RSS). README reports EMD/LCC/SRCC: aesthetic AVA 0.071/0.626/0.609; technical TID2013 0.107/0.652/0.675 | RGB 224×224 (ImageNet preprocessing) → 10-bin score distribution; predicted score = Σ i·p_i for i=1..10 (`calc_mean_score`) | Repo **archived** (pushed 2024-07-12); weights still hosted in repo | **Apache-2.0** (repo LICENSE; weights in repo) |
| **LAION improved-aesthetic-predictor** | Frozen CLIP ViT-L/14 embedding → MLP (768→1024→128→64→16→1) trained on AVA ratings | `.pth` weights in repo; export MLP to ONNX, run with CLIP ViT-L/14 vision encoder ONNX | MLP **3.71 MB** each (`sac+logos+ava1-l14-linearMSE.pth`, `ava+logos-l14-linearMSE.pth`); CLIP ViT-L/14 vision ONNX **1,216 MB** fp32 / **609 MB** fp16 / **306 MB** int8 | Heavy due to ViT-L/14 (about 1.2 GB file; RAM budget ~1.5–2.5 GB fp32, estimated); MLP negligible | CLIP image embedding → scalar aesthetic rating (trained on AVA 1–10 scores) | Pushed 2024-07-01 | **Apache-2.0** (repo LICENSE; weight files in repo; CLIP OpenAI MIT) |
| MUSIQ | Multi-scale image quality transformer on native + 224 + 384 scales | TensorFlow checkpoints; conversion needed; no ONNX | Not stated in README (transformer scale; expect larger than MobileNet) | Slower than MobileNet; estimated | Image at multiple scales → MOS/quality score | google-research repo active, MUSIQ folder old | Apache-2.0 (google-research repo) |
| Q-Align (`q-future/one-align`) | Multimodal LLM for image-quality rating | HF weights only | **16.4 GB** (two PyTorch shards) | Not viable for a desktop sidecar | Image → quality rating | Card 2024-05 | MIT (HF card), but impractical here |
| **Do not use PyIQA wrappers** | — | `pip install pyiqa` | — | — | — | Active | **PolyForm Noncommercial 1.0.0** |

Notes:

- NIMA (Neural Image Assessment) predicts the distribution of human scores; idealo's repo
  provides aesthetic (AVA) and technical (TID2013) MobileNet models, configs and
  `calc_mean_score`, with model input shape `(224, 224, 3)` and a 10-class softmax
  ([README](https://github.com/idealo/image-quality-assessment),
  [config](https://github.com/idealo/image-quality-assessment/blob/master/models/MobileNet/config_aesthetic_cpu.json),
  [utils](https://github.com/idealo/image-quality-assessment/blob/master/src/utils/utils.py)).
  The repo is archived, so the weights must be mirrored into the app's model manifest with
  a hash and conversion script.
- LAION's predictor is CLIP+MLP: the README describes training/using a predictor on CLIP
  embeddings; the MLP architecture is in `simple_inference.py` / `train_predictor.py` and
  the `.pth` files are in the repo root; repo LICENSE is Apache-2.0
  ([repo](https://github.com/christophschuhmann/improved-aesthetic-predictor)). It is
  attractive as an aesthetic-only score but brings a ~300 MB–1.2 GB CLIP ViT-L/14 encoder,
  unlike the 13 MB NIMA MobileNet.
- AIM: NIMA and LAION are trained on AVA/aesthetic ratings and TID2013; those datasets
  bring their own provenance questions for a commercial product. The licence on the
  published weights is Apache-2.0.

Recommendation: **NIMA MobileNet aesthetic + technical primary** (Apache-2.0, 13.2 MB per
head, convert once to ONNX; gives both an aesthetic signal and a technical-quality
fallback for §6.1); **LAION improved-aesthetic-predictor fallback** if a stronger
modern aesthetic score justifies the CLIP ViT-L/14 encoder cost, or **MUSIQ** for learned
technical quality.

---

## 8. Embeddings for duplicate grouping

### 8.1 Face embeddings

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **AuraFace-v1** (fal) | ResNet-100 ArcFace (Additive Angular Margin) | Native ONNX in HF repo: `glintr100.onnx`; compatible with `onnxruntime-node` (also a PyTorch/ONNX port at yakhyo/auraface-onnx) | recognition graph **260.69 MB**; pack also has `scrfd_10g_bnkps.onnx` 16.92 MB (do not ship, SCRFD terms), `1k3d68.onnx` 143.6 MB, `2d106det.onnx` 5.03 MB, `genderage.onnx` 1.32 MB | **Measured** `glintr100.onnx`: 81.8 ms median, load 88.1 ms, peak RSS 618 MB at 1×3×112×112 | `data [batch,3,112,112]` aligned face → `[1,512]` embedding (unit-normalise; compare by cosine). Card LFW 0.9965, CFP-FP 0.95186, AgeDB 0.96100, CALFW 0.94700, CPLFW 0.90933 | Pushed 2024-08-26 (HF); export repo 2026-11-11 | **Apache-2.0** (`LICENSE.md` in repo; card states trained on commercially and publicly available data sources "to enable its usage in commercial setting") |
| **SFace** (OpenCV Zoo) | MobileFaceNet + SFace loss | Native ONNX in OpenCV Zoo / HF mirror; `onnxruntime-node` or OpenCV `FaceRecognizerSF` | fp32 **38.7 MB**, int8 **9.9 MB**, int8bq **10.67 MB** | **Measured** fp32: 6.7 ms, load 31.5 ms, peak RSS 171 MB at 112×112; OpenCV benchmark 5.09 ms at 150×150 on Intel 12700K | `data [1,3,112,112]` aligned crop → `[1,128]` feature vector; cosine threshold 0.363 (L2 1.128) in `sface.py` | opencv_zoo pushed 2026-10-20; model 2021 | **Apache-2.0** (model directory `LICENSE`). Paper says evaluated models trained on CASIA-WebFace, VGGFace2 and MS-Celeb-1M |
| ONNX Model Zoo ArcFace (LResNet100E-IR) | ResNet-100 ArcFace (MXNet) | ONNX in ONNX Model Zoo | fp32 **248.9 MB**, int8 **63 MB** | Not measured | 112×112 aligned face → 512-d embedding (README says normalise) | `onnx/models` pushed 2026-12-01 | README `SPDX-License-Identifier: Apache-2.0`; trained on refined MS-Celeb-1M |
| GhostFaceNets | MobileNet-style ghost modules | Keras h5 weights in GitHub releases (no ONNX) | — | — | Face crop → embedding | Pushed 2024-01-24 | MIT repo; weights trained on MS1MV2/MS1MV3 |
| EdgeFace (Idiap) | Efficient face recognition CNN | PyTorch; ONNX ports | XXS 4.9 MB … Base 70 MB (ONNX port) | — | 112×112 aligned face → embedding | Pushed 2026-10-29 | **Conflicting:** GitHub BSD-3-Clause ([LICENSE](https://github.com/otroshi/edgeface/blob/main/LICENSE)) vs Hugging Face `Idiap/EdgeFace-Base` **cc-by-nc-sa-4.0** |
| InsightFace ArcFace / buffalo_l | ResNet-50/100 ArcFace | ONNX in InsightFace packs | 326 MB buffalo_l; 159 MB buffalo_s | — | Face crop → 512-d embedding | Active | **Non-commercial research only** — models + training data policy; commercial enquiries to InsightFace |

Notes:

- AuraFace's card explicitly says it was "trained on commercially and publicly available
  data sources to enable its usage in commercial setting", and its repo carries Apache-2.0
  licence text ([card](https://huggingface.co/fal/AuraFace-v1),
  [LICENSE.md](https://huggingface.co/fal/AuraFace-v1/blob/main/LICENSE.md)). File sizes
  come from the HF API (`glintr100.onnx` 260,694,151 B) and the ONNX port confirms
  512-d output and LFW 99.65% ([yakhyo/auraface-onnx](https://github.com/yakhyo/auraface-onnx)).
  This is the cleanest commercial-provenance face embedding in the survey, at 260 MB /
  ~82 ms / ~618 MB peak RSS (measured).
- SFace is 38.7 MB and 6.7 ms (measured), with an explicit Apache-2.0 model-directory
  licence ([README](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface),
  [LICENSE](https://github.com/opencv/opencv_zoo/blob/main/models/face_recognition_sface/LICENSE)).
  Its paper abstract says models were trained on CASIA-WebFace, VGGFace2 and MS-Celeb-1M
  ([SFace README](https://github.com/zhongyy/SFace)); these datasets are research-oriented,
  so if legal diligence rejects research-dataset provenance for a shipped product, swap
  SFace to fallback and AuraFace to primary. OpenCV's `alignCrop` uses the 5-landmark
  detection box and warps to 112×112; `feature()` is the embedding; `match()` normalises
  and compares ([OpenCV `face.hpp`](https://github.com/opencv/opencv/blob/4.x/modules/objdetect/include/opencv2/objdetect/face.hpp)).
- EdgeFace's GitHub licence is BSD-3-Clause but its Hugging Face model card is
  CC BY-NC-SA 4.0 — treat as non-commercial/unclear until the authors clarify.
  GhostFaceNets is MIT code with weights trained on MS1MV2/MS1MV3
  ([repo](https://github.com/HamadYA/GhostFaceNets)); MS-Celeb-1M terms are the same
  research-only issue as InsightFace.
- ONNX Model Zoo ArcFace is Apache-2.0 per model README and has 248.9 MB fp32 / 63 MB
  int8 options ([README](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/arcface)),
  but its training set (refined MS-Celeb-1M) carries the same provenance caveat.

Recommendation: **AuraFace-v1 primary** (Apache-2.0, commercial training data, 512-d,
82 ms measured); **SFace fallback** (Apache-2.0, 38.7 MB / 6.7 ms measured; flag
CASIA/VGGFace2/MS1M provenance). If throughput dominates on a large catalog, SFace can be
the runtime default with AuraFace as the accuracy/provenance upgrade.

### 8.2 Scene embeddings

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **CLIP ViT-B/32** (already in app) | ViT-B/32 image + text tower | `@huggingface/transformers` / `onnxruntime-node`; `Xenova/clip-vit-base-patch32` ONNX (vision, text, full) | vision **351.69 MB** fp32 / **88.65 MB** int8 / **63.64 MB** q4; text **254.06 MB** fp32 / **64.5 MB** int8; full 605.8 MB | Existing app measures CLIP at ~90 ms blocking per call on the M4 (`docs/adr/0020-laya-in-node-through-onnx.md`) | 224×224 RGB → 512-d normalised embedding (vision graph; no text needed for duplicate grouping) | openai/CLIP repo pushed 2026-03-25; HF mirror 2026-10-28 | **MIT** (openai/CLIP; Xenova HF card `mit`) |
| **SigLIP2 base patch16-224** | ViT-B/16 sigmoid image-text encoder | `onnx-community/siglip2-base-patch16-224-ONNX` (transformers.js compatible) | vision **371.81 MB** fp32 / **94.55 MB** int8 / **63.27 MB** q4; text 1,129 MB fp32 / 283 MB int8 | **Measured** fp32 vision: 78.6 ms median, load 201.5 ms, peak RSS 500 MB at 1×3×224×224 | 224×224 RGB → `pooler_output [batch,768]` (or last_hidden_state) embedding | HF cards 2025-02; ONNX conversion 2026-12-07 | **Apache-2.0** (google/siglip2 card; ONNX community card) |
| **DINOv2-base** | ViT-B/14 self-supervised | `onnx-community/dinov2-base-ONNX` (and small) | base **346.61 MB** fp32 / **90.95 MB** int8 / **59.96 MB** q4; small **88.51 MB** fp32 / **24.43 MB** int8 | **Measured** DINOv2-small fp32: 30.2 ms, load 60.8 ms, peak RSS 225 MB at 224×224 | 224×224 RGB → `[batch,257,768]` last hidden state (CLS token = index 0) | facebookresearch/dinov2 pushed 2026-12-15; HF card 2024-01 | **Apache-2.0** — repo README: "DINOv2 code and model weights are released under the Apache License 2.0"; HF card `apache-2.0` |
| DINOv3 | ViT/ConvNeXt | Gated on HF (manual approval) | — | — | — | Repo 2026-11-02 | **Custom DINOv3 License**, gated, redistribution only under same agreement; not OSI-approved — avoid for now |
| MobileCLIP | Mobile image-text model | PyTorch/ONNX? weights on HF | — | — | — | Pushed 2026-09-11 | **Non-commercial:** code MIT; ML models under Apple ML Research Model TOU "exclusively for Research Purposes"; data CC-BY-NC-ND |

Notes:

- Why CLIP ViT-B/32 primary: it is already installed and measured in the app, MIT
  licensed, and produces 512-d scene embeddings for near-duplicate grouping
  ([Xenova model files](https://huggingface.co/Xenova/clip-vit-base-patch32/tree/main),
  [openai/CLIP](https://github.com/openai/CLIP)).
- SigLIP2 base is the natural Apache-2.0 upgrade path with transformers.js ONNX support;
  its ONNX metadata and sizes are from
  [onnx-community/siglip2-base-patch16-224-ONNX](https://huggingface.co/onnx-community/siglip2-base-patch16-224-ONNX)
  and the base model card is [google/siglip2-base-patch16-224](https://huggingface.co/google/siglip2-base-patch16-224)
  (Apache-2.0). DINOv2 is also Apache-2.0 (code and weights) and interesting for
  visual similarity where semantic text alignment is not needed
  ([dinov2 README](https://github.com/facebookresearch/dinov2#license),
  [HF card](https://huggingface.co/facebook/dinov2-base)).
- DINOv3's custom licence is gated and carries redistribution/termination conditions; the
  model card states "License: DINOv3 License" and the Hugging Face repo requires manual
  approval ([DINOv3 MODEL_CARD](https://github.com/facebookresearch/dinov3/blob/main/MODEL_CARD.md),
  [LICENSE.md](https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md),
  [HF card](https://huggingface.co/facebook/dinov3-vitb16-pretrain-lvd1689m)). MobileCLIP's
  models are explicitly non-commercial under Apple's ML Research Model TOU
  ([LICENSE_MODELS](https://github.com/apple/ml-mobileclip/blob/main/LICENSE_MODELS),
  [README](https://github.com/apple/ml-mobileclip)).

Recommendation: **CLIP ViT-B/32 primary** for scene embeddings (already running, MIT);
**SigLIP2 base ONNX fallback** (Apache-2.0, 768-d, 78.6 ms measured fp32); DINOv2-base is a
third Apache-2.0 option if a non-text embedding is wanted.

---

## 9. Object and QR detection

### 9.1 Objects (only where a signal needs them)

| Model | Architecture | ONNX / Node path | Size | CPU / RAM | Input → output | Maintenance | Licence |
|---|---|---|---|---|---|---|---|
| **YOLOX_s** (OpenCV Zoo) | Anchor-free YOLOX small | Native ONNX in OpenCV Zoo (`object_detection_yolox_2022nov.onnx`) | fp32 **35.86 MB**, int8 **9.08 MB**, int8bq **9.74 MB** | OpenCV benchmark 78.77 ms at 640×640 on Intel 12700K; not measured locally | 640×640 RGB (ImageNet mean/std) → 80 COCO classes with boxes/scores | opencv_zoo pushed 2026-10-20 | **Apache-2.0** (model dir LICENSE; upstream Megvii YOLOX Apache-2.0) |
| **NanoDet-Plus** (OpenCV Zoo) | FCOS-style anchor-free detector (`m-plus-1.5x_416`) | Native ONNX (`object_detection_nanodet_2022nov.onnx`) | fp32 **3.8 MB**, int8 **1.03 MB**, int8bq **1.12 MB** | OpenCV benchmark 41.02 ms at 416×416 on Intel 12700K | 416×416 → COCO object boxes/scores | opencv_zoo pushed 2026-10-20 | **Apache-2.0** (model dir LICENSE; upstream RangiLyu/nanodet Apache-2.0) |
| RT-DETR / D-FINE | Transformer detectors | PyTorch/ONNX? exportable; no first-party small ONNX in OpenCV Zoo | Larger | Heavier | Object boxes | Active | Apache-2.0 ([RT-DETR](https://github.com/lyuwenyu/RT-DETR), [D-FINE](https://github.com/Peterande/D-FINE)) |
| Ultralytics YOLO (v5/v8/YOLO11/YOLO26) | CNN detectors | PyTorch/ONNX export | small | fast | boxes/classes | Very active | **AGPL-3.0 or Ultralytics Enterprise License** — commercial use needs the Enterprise licence |

Notes:

- OpenCV Zoo ships YOLOX and NanoDet ONNX with Apache-2.0 licence files and measured
  timings in its benchmark README ([YOLOX model](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_yolox),
  [NanoDet model](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet),
  [benchmark](https://github.com/opencv/opencv_zoo/blob/main/benchmark/README.md)).
  YOLOX's preprocessing is 640×640 RGB with ImageNet mean/std per `yolox.py`.
- Ultralytics' README offers AGPL-3.0 or an Enterprise License "for development and
  production use … bypassing the open-source requirements of AGPL-3.0"; embedding it in
  an ISC app would make the combined work subject to AGPL-3.0 unless the Enterprise
  licence is bought ([Ultralytics README](https://github.com/ultralytics/ultralytics#license)).
  This is a blocking licence for the current shipping plan, not a revenue-capped one.

Recommendation: **YOLOX_s primary** (Apache-2.0, 36 MB / 9 MB int8, 80 COCO classes);
**NanoDet-Plus fallback** (Apache-2.0, 3.8 MB, fastest).

### 9.2 QR / barcode detection

| Library | Type | Node 24 path | Size / cost | Maintenance | Licence |
|---|---|---|---|---|---|
| **zxing-wasm** | ZXing-C++ compiled to WebAssembly, ES/CJS + types | README: works in "Web, Node.js, Bun, and Deno" | WASM + JS; no native addon; reads 1D and 2D formats including QR | Repo pushed 2026-12-20 | **MIT** (repo LICENSE) |
| **jsQR** | Pure JavaScript QR reader | README: "Can be used in a Node.js program"; takes raw RGBA pixel array | Tiny pure JS; `ImageData`-style input | Last push 2026-05-15, not archived | **Apache-2.0** |
| zxing-js/library | Pure TypeScript port of ZXing | Node/browser | Pure JS | Pushed 2026-10-17 | **Apache-2.0** |
| quirc | C QR decoder | Needs native/WASM binding (e.g. `node-quirc`) | Tiny C library | Pushed 2026-12-08 | **ISC** |
| WeChatQRCode | Caffe CNN detector + SR model, OpenCV contrib | Not ONNX; requires OpenCV's `wechat_qrcode` C++ module; no Node binding | detect model 0.97 MB + SR; benchmark 1.19 ms at 100×100 | opencv_zoo pinned model | **Apache-2.0** (model dir + opencv_contrib) — not directly usable in the Node sidecar |

Notes: zxing-wasm wraps ZXing-C++ as WASM and documents Node.js support
([README](https://github.com/Sec-ant/zxing-wasm), [MIT LICENSE](https://github.com/Sec-ant/zxing-wasm/blob/main/LICENSE));
jsQR is a pure-JS QR reader that takes raw image data in Node
([README](https://github.com/cozmo/jsQR), [Apache-2.0 LICENSE](https://github.com/cozmo/jsQR/blob/master/LICENSE));
zxing-js/library and quirc carry Apache-2.0 and ISC respectively
([zxing-js](https://github.com/zxing-js/library), [quirc LICENSE](https://github.com/dlbeer/quirc/blob/master/LICENSE)).
WeChatQRCode's README notes its APIs are designed for OpenCV's default backend/CPU only
and its models are Caffe, not ONNX
([opencv_zoo WeChatQRCode](https://github.com/opencv/opencv_zoo/tree/main/models/qrcode_wechatqrcode)).

Recommendation: **zxing-wasm primary** (MIT, maintained, Node-supported, handles more
than QR); **jsQR fallback** (Apache-2.0, pure JS, zero WASM) with quirc as a native
alternative.

---

## Licence blockers and provenance flags

### Hard blockers (do not ship without a separate commercial licence or removing the model)

| Model / package | Terms | Source |
|---|---|---|
| **InsightFace models** (SCRFD detectors, ArcFace/`buffalo_l`, 106-landmark, gender/age) | Code MIT, but training data and models "available for non-commercial research purposes only"; model zoo: "**ALL models are available for non-commercial research purposes only**". Commercial licensing: `recognition-oss-pack@insightface.ai` | [README](https://github.com/deepinsight/insightface#license), [model zoo](https://github.com/deepinsight/insightface/tree/master/model_zoo) |
| **OpenFace** | "ACADEMIC OR NON-PROFIT ORGANIZATION NONCOMMERCIAL RESEARCH USE ONLY"; no sublicensing | [OpenFace-license.txt](https://github.com/TadasBaltrusaitis/OpenFace/blob/master/OpenFace-license.txt) |
| **LibreFace** | Educational, research and non-profit use only; commercial use by written agreement with USC Stevens Center for Innovation | [LICENSE.rst](https://github.com/ihp-lab/LibreFace/blob/main/LICENSE.rst) |
| **MobileCLIP models** | Code MIT; ML models under Apple ML Research Model TOU limited to "Research Purposes" excluding "commercial exploitation, product development or use in any commercial product or service"; data CC-BY-NC-ND | [README](https://github.com/apple/ml-mobileclip), [LICENSE_MODELS](https://github.com/apple/ml-mobileclip/blob/main/LICENSE_MODELS) |
| **IQA-PyTorch / PyIQA** | PolyForm Noncommercial License 1.0.0 | [LICENSE](https://github.com/chaofengc/IQA-PyTorch/blob/main/LICENSE) |
| **Ultralytics YOLO (v5/v8/YOLO11/YOLO26)** | AGPL-3.0, or Ultralytics Enterprise License for commercial/production use without AGPL obligations | [README](https://github.com/ultralytics/ultralytics#license) |
| **Gaze360-derived gaze checkpoints** (L2CS-Net / MobileGaze) | Code MIT, but trained solely on Gaze360 whose repo states dataset and code are "for non-commercial research use only" and is archived | [Gaze360](https://github.com/erkil1452/gaze360), [L2CS-Net](https://github.com/Ahmednull/L2CS-Net), [MobileGaze](https://github.com/yakhyo/gaze-estimation) |
| **EdgeFace** | GitHub BSD-3-Clause conflicts with Hugging Face `Idiap/EdgeFace-Base` CC BY-NC-SA 4.0; treat as non-commercial until clarified | [repo](https://github.com/otroshi/edgeface), [HF card](https://huggingface.co/Idiap/EdgeFace-Base) |
| **SER-FIQ, CR-FIQA, FaceQnet** | No licence file; all rights reserved by default | [FaceImageQuality](https://github.com/pterhoer/FaceImageQuality), [CR-FIQA](https://github.com/fdbtrs/CR-FIQA), [FaceQnet](https://github.com/javier-hernandezo/FaceQnet) |
| **DINOv3** | Custom "DINOv3 License" (not OSI/CC), gated download, redistribution only under same terms; not a clean permissive licence | [LICENSE.md](https://github.com/facebookresearch/dinov3/blob/main/LICENSE.md), [model card](https://huggingface.co/facebook/dinov3-vitb16-pretrain-lvd1689m) |

### Provenance and evidence flags on otherwise permissively licensed models

These models carry permissive licences on code/weights but were trained on research-only
datasets, or have an incomplete licence record. They are not hard blockers on the stated
model licence, but a commercial shipper should record them and decide risk tolerance:

- **EmotiEffLib** — Apache-2.0 code/weights with an explicit commercial-use statement, but
  trained on **AffectNet**, which is released for non-commercial research/education and
  separately commercially licensed by the University of Denver
  ([model README](https://github.com/sb-ai-lab/EmotiEffLib#license),
  [AffectNet terms](http://mohammadmahoor.com/wp-content/uploads/2024/06/AffectNet-Agreement-v2.1-10May2024.pdf)).
- **OpenCV Zoo Progressive Teacher FER** — README says Apache-2.0 but no `LICENSE` file in
  the model directory at retrieval; evaluated on RAF-DB
  ([model README](https://github.com/opencv/opencv_zoo/tree/main/models/facial_expression_recognition)).
- **SFace** — Apache-2.0 model directory, but paper discusses training on CASIA-WebFace,
  VGGFace2 and MS-Celeb-1M ([SFace](https://github.com/zhongyy/SFace)); **GhostFaceNets**
  (MIT) trained on MS1MV2/3 ([repo](https://github.com/HamadYA/GhostFaceNets));
  **ONNX Model Zoo ArcFace** (Apache-2.0) trained on refined MS-Celeb-1M
  ([model README](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/arcface)).
- **NIMA (idealo)** and **LAION improved-aesthetic-predictor** — Apache-2.0 weights, trained
  on AVA and TID2013 ratings ([NIMA](https://github.com/idealo/image-quality-assessment),
  [LAION predictor](https://github.com/christophschuhmann/improved-aesthetic-predictor)).
- **FER+ ONNX** — model README carries SPDX MIT, trained on FER+ annotations for the FER2013
  dataset ([ONNX Model Zoo](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/emotion_ferplus)).
- **PIPNet / head-pose models** — MIT code/weights, trained on WFLW, 300W+CelebA, 300W-LP
  ([PIPNet](https://github.com/jhb86253817/PIPNet),
  [yakhyo/head-pose-estimation](https://github.com/yakhyo/head-pose-estimation)).
- **MediaPipe and its ONNX re-exports** — Apache-2.0 upstream; ONNX files are third-party
  re-exports, not Google releases ([yakhyo/mediapipe-face-mesh-onnx](https://github.com/yakhyo/mediapipe-face-mesh-onnx)).
  UniFace's own attribution page makes the same distinction: MIT code does not cover
  third-party weights, and it flags SCRFD, BiSeNet/SegFormer, AgeGender, Landmark106,
  EdgeFace and DDAMFN as non-commercial or unclear, with a training-data provenance warning
  ([UniFace attribution](https://github.com/yakhyo/uniface/blob/main/docs/license-attribution.md)).
- **AuraFace / ONNX Model Zoo FER+ / OpenCV Zoo models** — explicit permissive licences on
  the model files themselves; still record the training-data note where the model card
  gives one.

### Revenue-capped / commercial licences

No revenue-capped licence (e.g. free under a revenue threshold) appeared in any of the
model licences reviewed. The permissive licences (MIT, Apache-2.0, BSD-3-Clause,
CC-BY-4.0, ISC) apply regardless of revenue. The blocker list above either prohibits
commercial use at any revenue or requires negotiating a commercial licence (Ultralytics
Enterprise, InsightFace, OpenFace/CMU, LibreFace/USC, AffectNet/DU), with no published
US$1M-revenue carve-out on the primary pages reviewed.

---

## Packaging models in an ISC desktop app (Node 24 + ONNX)

The app's licences and runtime facts:

- The root package is **ISC** (`package.json` `"license": "ISC"`, root `LICENSE`), and the
  backend package is also ISC (`apps/visualizer/backend/package.json`).
- The backend runs **Node ≥24**, with `@huggingface/transformers` ^4.2.0,
  `onnxruntime-node` pinned to exactly **1.24.3** (matching transformers.js's pin so npm
  dedupes to one native binding), `sharp` ^0.34.5 and `libraw-wasm` ^1.6.0
  (`apps/visualizer/backend/package.json`). `onnxruntime-node` is MIT and
  `@huggingface/transformers` is Apache-2.0 (npm registry metadata).
- ADR-0020 keeps culling models in a git-ignored `models/` directory, one directory per
  installed model with a `model.json` recording source, revision, job and hashes; no model,
  tokenizer or converted graph is committed or published; inference runs in a persistent
  **worker thread** through ONNX (CPU execution provider), loaded on first request and
  closed after idle, so `session.run` does not block the job event loop
  (`docs/adr/0020-laya-in-node-through-onnx.md`).
- ADR-0022 packages the backend as a Tauri 2 sidecar on a stock **Node 24** binary with
  production `node_modules` beside the SPA; the same three native addons
  (`sharp`, `better-sqlite3` + `sqlite-vec`, `onnxruntime-node`) load on macOS arm64,
  Windows x64 and Linux x64 (`docs/adr/0022-desktop-app-is-tauri-with-a-node-sidecar.md`).
- transformers.js supports the tasks needed here (`image-classification`,
  `zero-shot-image-classification`, `feature-extraction`, `image-feature-extraction`) and
  can be pinned offline with `env.localModelPath` and `env.allowRemoteModels = false`
  ([transformers.js README](https://github.com/huggingface/transformers.js)).

Practical consequences for adding the models above:

1. **Model files are separate works.** MIT/Apache-2.0/BSD-3-Clause/CC-BY-4.0 weights can
   ship alongside an ISC app, but each licence's notice must travel with them: MIT and
   BSD-3 need the copyright + permission + disclaimer text; Apache-2.0 needs the licence
   copy and any NOTICE, and marks modified files (an ONNX conversion/re-export is a
   modified form); CC-BY-4.0 (eDifFIQA in OpenCV Zoo) needs attribution. Put the licence
   and source URL in each model's `model.json` and surface it in an app notices/credits
   view. ISC itself imposes no conflict with these permissive licences; the blockers are
   the non-commercial, plain-GPL/AGPL, no-licence and conflicting-terms entries above.
2. **Keep the git-ignored `models/` convention.** Record source HF/GitHub repo, revision,
   original filename, SHA-256, licence identifier, and any conversion script. Mirror
   mutable upstream links (e.g. Google Drive / GitHub releases) rather than downloading
   live at run time; the app already ships `.onnx` files through its one-time install job
   pattern. Do not publish converted graphs from the public repo (ADR-0020).
3. **Two Node paths, one ORT binding.** Use `@huggingface/transformers` for
   transformers-style ONNX bundles (CLIP, SigLIP2, DINOv2, SmolVLM, ViT expression), and
   raw `onnxruntime-node` `InferenceSession` for OpenCV Zoo / ONNX Model Zoo / yakhyo
   single-graph CNNs where preprocessing and post-processing are hand-rolled (YuNet
   decode, SFace alignment, eDifFIQA, FaceAttribNet, PIPNet, FER+, EmotiEffLib, NIMA).
   Pin both to the same `onnxruntime-node` (currently 1.24.3) so one native binding loads.
4. **Do the image work once.** Decode/resize the preview once (existing vision cache) and
   share tensors across signals: YuNet detection → 5-landmark align for SFace/eDifFIQA/
   FER/EmotiEffLib → 478-landmark mesh for pose/iris/eye state. Several models expect
   specific preprocessing (SFace/OpenCV FER/eDifFIQA: 112×112 aligned RGB; FaceAttribNet:
   128×128 crop; EmotiEffLib: 224×224 RGB; FER+: 64×64 grayscale; YuNet: 640×640 BGR/RGB
   per export). A mis-scaled or unaligned crop silently lowers scores and breaks
   thresholds (e.g. SFace cosine 0.363, eDifFIQA quality, expression probabilities).
5. **Worker-thread placement.** Keep inference in one persistent worker thread and await
   it from job handlers (ADR-0020's pattern). Measured session load is 14–60 ms for the
   small CNNs, 88 ms for AuraFace and 202 ms for SigLIP2-vision fp32; per-call medians are
   1–18 ms for the small models, 79–82 ms for SigLIP2-vision fp32/AuraFace. Peak RSS in a
   fresh Node process ranges from ~80–100 MB (BlazeFace, Face Landmarker, eDifFIQA, FER,
   YuNet) through ~144–231 MB (EmotiEffLib, SFace, FER+, FaceAttribNet, PIPNet, DINOv2-S)
   to ~500–618 MB (SigLIP2-vision fp32, AuraFace). Loading many sessions in one worker
   accumulates memory — load lazily and release or restart as already done for the culling
   worker. These numbers are **measured** with synthetic inputs (method at the top).
6. **Quantisation trade-off.** OpenCV Zoo publishes fp32, int8 and int8bq variants
   (YuNet 0.23 → 0.10 MB, SFace 38.7 → 9.9 MB, OpenCV FER 4.79 → 1.36 MB, YOLOX 35.86 →
   9.08 MB, NanoDet 3.8 → 1.03 MB); transformers.js bundles fp32, int8 and q4 variants
   (e.g. CLIP vision 351.69 / 88.65 / 63.64 MB; SigLIP2 vision 371.81 / 94.55 / 63.27 MB;
   DINOv2-base 346.61 / 90.95 / 59.96 MB). Start with fp32 (or the published int8 for
   OpenCV Zoo's pre-quantised models, whose READMEs report accuracy deltas), then calibrate
   thresholds per signal on the library before switching.
7. **No Node at runtime for Python-only conversions.** NIMA `.hdf5`, LAION `.pth`, MUSIQ
   TF checkpoints, PIPNet/MediaPipe/face-attribute ONNX exports and eDifFIQA variants are
   converted or exported offline (the repo already uses `uv` scripts such as
   `scripts/app-models/export_onnx.py` for the Laya/SmolVLM models per ADR-0020). Record
   opset, input shapes (fixed vs dynamic) and verify one reference input/output pair per
   converted graph in CI parity tests, as the repo does for Laya and CLIP.
8. **Do not use `mediapipe/tasks-vision` in the Node sidecar.** Despite the npm package
   being Apache-2.0 and browser-ready, the maintainer states Node is not a supported
   runtime ([issue #5237](https://github.com/google-ai-edge/mediapipe/issues/5237)); the
   ONNX exports are the backend-safe route. If blendshapes are required later, run the
   conversion offline or keep a browser-only path in the SPA.

---

## Primary sources index

- OpenCV Zoo models: [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet),
  [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface),
  [Progressive Teacher FER](https://github.com/opencv/opencv_zoo/tree/main/models/facial_expression_recognition),
  [eDifFIQA](https://github.com/opencv/opencv_zoo/tree/main/models/face_image_quality_assessment_ediffiqa),
  [YOLOX](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_yolox),
  [NanoDet](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet),
  [WeChatQRCode](https://github.com/opencv/opencv_zoo/tree/main/models/qrcode_wechatqrcode),
  [benchmark](https://github.com/opencv/opencv_zoo/blob/main/benchmark/README.md)
- Hugging Face mirrors: [opencv/face_detection_yunet](https://huggingface.co/opencv/face_detection_yunet),
  [opencv/face_recognition_sface](https://huggingface.co/opencv/face_recognition_sface),
  [opencv/face_image_quality_assessment_ediffiqa](https://huggingface.co/opencv/face_image_quality_assessment_ediffiqa),
  [opencv/facial_expression_recognition](https://huggingface.co/opencv/facial_expression_recognition),
  [opencv/object_detection_yolox](https://huggingface.co/opencv/object_detection_yolox),
  [opencv/object_detection_nanodet](https://huggingface.co/opencv/object_detection_nanodet),
  [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32)
- MediaPipe: [Face Detector](https://ai.google.dev/edge/mediapipe/solutions/vision/face_detector),
  [Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker),
  [Face Landmarker model card/files](https://huggingface.co/litert-community/MediaPipe-FaceLandmarker),
  [BlazeFace card](https://huggingface.co/litert-community/MediaPipe-FaceDetector-BlazeFace-Short-Range),
  [blendshape names](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/cc/vision/face_landmarker/face_blendshapes_graph.cc),
  [Node runtime issue](https://github.com/google-ai-edge/mediapipe/issues/5237)
- ONNX exports/ports: [yakhyo/mediapipe-face-mesh-onnx](https://github.com/yakhyo/mediapipe-face-mesh-onnx),
  [yakhyo/pipnet-onnx](https://github.com/yakhyo/pipnet-onnx),
  [yakhyo/face-attribute](https://github.com/yakhyo/face-attribute),
  [yakhyo/face-image-quality-assessment](https://github.com/yakhyo/face-image-quality-assessment),
  [yakhyo/head-pose-estimation](https://github.com/yakhyo/head-pose-estimation),
  [yakhyo/gaze-estimation](https://github.com/yakhyo/gaze-estimation),
  [yakhyo/auraface-onnx](https://github.com/yakhyo/auraface-onnx),
  [ONNX Model Zoo FER+](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/emotion_ferplus),
  [ONNX Model Zoo ArcFace](https://github.com/onnx/models/tree/main/validated/vision/body_analysis/arcface)
- Other models: [EmotiEffLib](https://github.com/sb-ai-lab/EmotiEffLib),
  [AuraFace-v1](https://huggingface.co/fal/AuraFace-v1),
  [idealo NIMA](https://github.com/idealo/image-quality-assessment),
  [LAION improved-aesthetic-predictor](https://github.com/christophschuhmann/improved-aesthetic-predictor),
  [MUSIQ](https://github.com/google-research/google-research/tree/master/musiq),
  [Q-Align](https://huggingface.co/q-future/one-align),
  [DINOv2](https://github.com/facebookresearch/dinov2),
  [DINOv3](https://github.com/facebookresearch/dinov3),
  [SigLIP2](https://huggingface.co/google/siglip2-base-patch16-224),
  [SmolVLM-256M-Instruct](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct),
  [trpakov/vit-face-expression](https://huggingface.co/trpakov/vit-face-expression)
- Licences and licences of blocked models: [InsightFace](https://github.com/deepinsight/insightface),
  [OpenFace](https://github.com/TadasBaltrusaitis/OpenFace),
  [LibreFace](https://github.com/ihp-lab/LibreFace),
  [MobileCLIP](https://github.com/apple/ml-mobileclip),
  [IQA-PyTorch](https://github.com/chaofengc/IQA-PyTorch),
  [Ultralytics](https://github.com/ultralytics/ultralytics),
  [Gaze360](https://github.com/erkil1452/gaze360),
  [EdgeFace](https://github.com/otroshi/edgeface)
- QR: [zxing-wasm](https://github.com/Sec-ant/zxing-wasm),
  [jsQR](https://github.com/cozmo/jsQR),
  [zxing-js/library](https://github.com/zxing-js/library),
  [quirc](https://github.com/dlbeer/quirc)
- Runtime/packaging: [transformers.js](https://github.com/huggingface/transformers.js),
  [onnxruntime-node npm package](https://www.npmjs.com/package/onnxruntime-node),
  repo `apps/visualizer/backend/package.json`, `docs/adr/0020-laya-in-node-through-onnx.md`,
  `docs/adr/0022-desktop-app-is-tauri-with-a-node-sidecar.md`, `package.json`, `LICENSE`
