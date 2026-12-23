# Benchmark of the contested local vision models, and counterpart validation

Research finding for Wayfinder ticket #642 (map #633 — give Fixer local vision signals for culling).

Question: which model wins for each of the four contested signals (eye state, kiss, face
embeddings, objects/QR) that #639 deferred, and are the counterparts chosen for the
models #634 excluded actually as good for the signal they replace?

Method: runtime numbers are the #634 M4 harness (Apple M4 arm64, macOS 27.0.1,
Node v22.22.3, `onnxruntime-node` 1.24.3, CPU EP, `graphOptimizationLevel: 'all'`, fresh
process per model, synthetic single-image tensor at the declared input shape, 2 warm-ups
then 15 timed `session.run`, median, peak RSS during load + inference). Accuracy cannot be
measured on Fixer's own photos yet: #636 found human feedback is empty
(`cull_user_actions` 0), so there is no labelled held-out set to score against. Accuracy
therefore rests on the public benchmarks and model cards cited by #634, plus a qualitative
pass on a small sample of Fixer's photos that is still to be run once #635's held-out
snapshot exists. All "measured" runtime figures below are on Fixer's M4 hardware but with
synthetic inputs; real per-photo cost adds decode, resize and alignment.

---

## Verdicts — contested signals

| Signal | Decision | Primary | Fallback | Licence | Measured (M4, synthetic input) |
|---|---|---|---|---|---|
| Eye state | **adopt** | **FaceAttribNet ONNX** | MediaPipe `eyeBlink*` blendshapes (offline `.task`→TFLite only) | BSD-3-Clause / Apache-2.0 | 14.7 ms, 19.1 ms load, 214 MB peak RSS, 43.3 MB |
| Kiss | **defer** | — | SmolVLM-256M-Instruct prompt if ever needed | — / Apache-2.0 | — |
| Face embeddings | **defer** | — | AuraFace-v1 / SFace if identity grouping is ever wanted | — / Apache-2.0 | (SFace 6.7 ms / 38.7 MB; AuraFace 81.8 ms / 260.7 MB) |
| Objects | **defer** | — | YOLOX_s / NanoDet-Plus if ever needed | — / Apache-2.0 | — |
| QR | **defer** | — | zxing-wasm / jsQR if ever needed | — / MIT / Apache-2.0 | — |

### Eye state — adopt FaceAttribNet

The one contested signal that is a real culling **filter** (per #637, eye state is a
technical signal that sets photos aside, shoot-type dependent), and it has a clean,
already-measured pure-ONNX path.

- **FaceAttribNet ONNX (primary)** — Qualcomm `face_attrib_net.onnx` (opset 17), BSD-3-Clause
  ([Qualcomm ai-hub-models](https://github.com/qualcomm/ai-hub-models),
  [yakhyo/face-attribute](https://github.com/yakhyo/face-attribute)). Input
  `[batch,3,128,128]` → five **independent** binary heads: `left_eye_open`,
  `right_eye_open`, `eyeglasses`, `mask`, `sunglasses` (threshold each separately, they
  are not a softmax). 43.3 MB, measured 14.7 ms / 214 MB peak RSS. This gives reliable
  **per-eye** open/closed directly, with no landmark→EAR geometry needed, and the extra
  eyeglasses/sunglasses heads are free bonus signals.
- **MediaPipe `eyeBlink*` blendshapes (fallback, conditional)** — the 52 blendshapes
  (including `eyeBlinkLeft/Right`) exist only in the official `face_landmarker.task`
  (TFLite); the yakhyo ONNX re-export returns the 478 landmarks **without** blendshapes
  ([yakhyo/mediapipe-face-mesh-onnx](https://github.com/yakhyo/mediapipe-face-mesh-onnx)),
  and Google does not support Node for tasks-vision
  ([mediapipe issue #5237](https://github.com/google-ai-edge/mediapipe/issues/5237)). So
  this fallback is usable only after an offline `.task`→TFLite conversion step; do not
  count on it in the Node sidecar today.
- **Geometric EAR** (eye-aspect-ratio from 68/98/478 landmarks) remains a zero-model last
  resort.

Gap: no public per-eye open/closed benchmark was found for FaceAttribNet in #634's
search, so "reliable" is provisional — confirm thresholds on the #635 held-out set before
turning the eye-state filter on by default.

### Kiss — defer

No dedicated, maintained, explicitly licensed kiss classifier exists (confirmed by #634's
search). Kiss is an **annotate-only** preference signal (per #637), so the bar is low, but
neither available option clears even that bar cheaply:

- **CLIP zero-shot** would score "a photo of a couple kissing" vs "a photo of people not
  kissing". CLIP is weak on fine-grained visual relations of exactly this kind, and it
  needs a per-library probability threshold calibrated against labels — but there are no
  labels to calibrate against (#636). Shipping an uncalibrated zero-shot score as an
  annotation would be noise dressed as a signal.
- **SmolVLM-256M-Instruct** (Apache-2.0,
  [model card](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct)) is the
  accurate path but costs hundreds of ms per photo (374 MB vision + 541 MB decoder) — too
  slow for an annotate-only signal across a catalog.

Defer. Revisit only if kiss becomes a product requirement, in which case SmolVLM-256M is
the licence-clean primary.

### Face embeddings — defer

"Same person" is **not** a culling signal the destination names. The destination lists
"duplicates/bursts", and those are already covered: #636 inventoried 47,309 phash values
and 6,323 similarity groups, plus CLIP scene embeddings for near-duplicate grouping. Face
identity ("this is the same subject across different, non-duplicate photos") is a
different, extra signal that culling does not require, and it is the most expensive and
provenance-sensitive of the contested set:

- **AuraFace-v1** (Apache-2.0, commercial training data,
  [card](https://huggingface.co/fal/AuraFace-v1)) is 260.7 MB / 81.8 ms / 618 MB peak RSS.
- **SFace** (Apache-2.0,
  [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface))
  is 38.7 MB / 6.7 ms but trained on CASIA-WebFace / VGGFace2 / MS-Celeb-1M (research-data
  provenance caveat).

Defer both. If a later feature wants identity grouping, AuraFace primary / SFace fallback.

### Objects and QR — defer

No in-scope culling signal needs object detection or QR. The in-scope signals are
sharpness, faces/pose, eye state, emotion, aesthetics and duplicates/bursts — none of
which uses COCO-class objects or QR codes. Defer both; the permissive candidates remain
YOLOX_s / NanoDet-Plus (objects) and zxing-wasm / jsQR (QR) if a future need appears.

---

## Counterpart validation — excluded model → chosen replacement

For each hard blocker in #634, is the chosen replacement at least as good *for the signal
it replaces*? "As good" here is judged for culling: an adequate, permissively licensed
model that drives a calibrated threshold, not a leaderboard-SOTA match. Culling needs a
reliable-enough signal at an acceptable latency/RAM budget, not state-of-the-art accuracy.

| Excluded (blocked) | Chosen replacement | Verdict |
|---|---|---|
| InsightFace **SCRFD** (face detection) | **YuNet** (OpenCV Zoo, MIT) | Adequate. YuNet gives a box + 5 landmarks at 0.23 MB / 8.2 ms (measured); WIDER Face AP 0.834/0.824/0.708. SCRFD is faster/SOTA but non-commercial; culling does not need its margin. ✓ |
| InsightFace **ArcFace / buffalo** (face embedding) | **AuraFace / SFace** | Adequate (deferred — see above). AuraFace LFW 0.9965; SFace adequate with a research-data caveat. ✓ |
| InsightFace **106-landmark** | **MediaPipe 478 landmarker** | **Better.** 478 3D landmarks (incl. iris) > 106; Apache-2.0; 4.86 MB / 3.8 ms (measured). ✓ |
| InsightFace **gender/age** | *(dropped)* | No culling signal needs gender/age; removal is a scope decision, not a regression. ✓ |
| **OpenFace** (AU / expression / gaze) | **EmotiEffLib** (expression) + **MediaPipe iris/`eyeLook*`** (gaze) | Adequate. EmotiEffLib 8-class (8.9 ms measured, Apache-2.0, AffectNet provenance caveat); MediaPipe gives iris + eye-look as a "looking away" signal. ✓ |
| **LibreFace** (AU / expression) | **EmotiEffLib / OpenCV Zoo FER** | Adequate. 7–8 class emotion, permissive licences. ✓ |
| **MobileCLIP** (scene embedding) | **CLIP ViT-B/32** (already in app) / **SigLIP2** | Adequate. CLIP is already installed/measured and MIT; SigLIP2 is the Apache-2.0 upgrade (768-d). ✓ |
| **IQA-PyTorch / PyIQA** (image quality) | **eDifFIQA-T** (face) + **NIMA** (scene) + **Laplacian** (sharpness) | Adequate. The three permissive components cover face quality, scene quality and sharpness respectively. ✓ |
| **Gaze360-only** (L2CS-Net / MobileGaze) | **MediaPipe iris + `eyeLook*` blendshapes** | Adequate. Relative eye-movement "looking away" signal; not calibrated degrees, but enough for culling. ✓ |
| **Ultralytics YOLO** (objects) | **YOLOX_s / NanoDet-Plus** (OpenCV Zoo, Apache-2.0) | Adequate (and deferred). 80 COCO classes under Apache-2.0 if objects are ever needed. ✓ |
| **EdgeFace** (conflicting terms) | **AuraFace / SFace** | Adequate (deferred). ✓ |

Every blocker has a permissively licensed replacement that is adequate for its signal;
none of the blockers forces a quality regression. The only signals that lose a *model* are
gaze (absolute degrees → relative eye-look) and gender/age (dropped entirely), and neither
is required by any in-scope culling signal.

---

## What remains unproven

- **Accuracy on Fixer's own photos** is unmeasured and will stay so until the #635 held-out
  set exists; human feedback is empty (#636). The runtime figures are real (M4) but use
  synthetic inputs.
- **FaceAttribNet eye-state reliability** has no public benchmark; threshold it on the
  held-out set before defaulting the eye-state filter on.
- **MediaPipe blendshape fallback** needs an offline `.task` conversion — not available as
  pure ONNX today.

Primary sources: the full source index lives in #634's artifact
(`docs/research/local-culling-models.md` on branch `research/local-culling-models`);
the contested-signal and blocker citations above reuse those primary links (Qualcomm
FaceAttribNet, MediaPipe Face Landmarker + issue #5237, OpenCV Zoo SFace, fal AuraFace-v1,
HuggingFaceTB SmolVLM-256M-Instruct).
