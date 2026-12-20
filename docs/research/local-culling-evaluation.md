# Calibration and evaluation practice for local photo-quality signals

Research finding for Wayfinder ticket #635 (map #633 — give Fixer local vision signals for culling).
Scope: how Fixer should calibrate and evaluate local, offline visual-quality signals (sharpness, eye state, face quality, duplicates/bursts, emotion, kiss, aesthetics) when labels are sparse, and how the first evaluation set should be built. Everything below is grounded in primary sources (papers, standards, official docs) and in the current `library.db` schema; no secondary summaries or vendor material are used.

## Verdict

1. **Separate three questions that are usually conflated:** (a) does a raw score *rank* photos usefully, (b) does a score map to a *probability* that this photographer would call the photo a failure, and (c) what *decision* should be taken at which cost. Raw model scores from local models answer none of these on their own; a small labelled reference set plus an explicit decision rule answers all three.
2. **Calibrate per tonal stratum and per model version, never globally.** Fixer's catalog deliberately contains low-key, high-key and night work, and issue #294 measured that automated failure signals concentrate their false positives on exactly those keepers. A global raw threshold is therefore not usable. Derive label-free tonal strata from cached previews + EXIF and calibrate inside each (model version × shoot type × tonal stratum).
3. **Use two calibration tools for two different jobs:**
   - when labels only tell you a *budget* ("set aside at most the worst 1% of each stratum"), use an **empirical quantile / split-conformal threshold**, which has a finite-sample marginal rate guarantee under exchangeability and needs as few as 19 calibration photos per stratum for a 5% tail [9];
   - when labels must support a *cost trade-off* ("is hiding this keeper worth catching that failure"), fit a **low-parameter monotone probability calibrator** (Platt/logistic, beta calibration, or Venn-Abers) — not isotonic regression on tiny counts — and select the threshold from the cost ratio [1][2][4][6].
4. **Every threshold is a policy, not a fact.** The Bayes-optimal threshold for setting a photo aside is `p > C_FP / (C_FP + C_FN)`, where `C_FP` is the cost of hiding a keeper and `C_FN` the cost of leaving a failure in the queue [17][18]. A wrong Lightroom write is a much more expensive false positive than an in-app set-aside, so it gets its own, much stricter threshold and its own evidence bar (Section 7). Report decision curves/net benefit rather than silently picking one ratio [18].
5. **The first evaluation set is a small, frozen, grouped, stratified, action-labelled snapshot** — not a random sample and not a dump of every cached photo. Group by shoot/event and by stack (no burst-mates across folds), oversample the three deliberate tonal strata and the top of each candidate signal, add a random background sample, label blind to scores using the actual decision ("would set aside in Fixer" / "would write reject to Lightroom"), double-label a subset, and freeze it with a content hash [37][39][40][41][46].
6. **Metrics must be decision-level and imbalance-aware.** Average precision / PR curves against the prevalence baseline (not accuracy or ROC-AUC alone) [19][20], keeper-hide rate and failure recall with Wilson/Clopper–Pearson intervals [26][27][28], reliability per stratum [1][24], net benefit [18]. With ~700 failures in 42,136 photos (~1.7%) a random sample is almost all negatives; enrich the sample and correct for the sampling [30][31].
7. **Drift is managed by versioning and auditing, not by auto-tuning.** Ship an immutable calibration artifact (model version, calibrator, strata, thresholds, n, snapshot hash, cost ratio). Distinguish a *relative quantile threshold* (fixed budget, moving set of photos) from an *absolute probability threshold* (fixed meaning, moving flag rate). Monitor score-distribution shift and audited calibration; collect a small **random audit sample** of both set-aside and passed photos so user actions (which only exist for photos the user looked at) do not create a feedback-loop blind spot; use time-uniform inference for continuous monitoring [14][15][33].
8. **Several claims can never be settled by a formula and need external or local validation:** whether a soft background is deliberate shallow depth of field or missed focus; whether closed eyes are a blink or the kiss; whether a face-quality score built for recognition predicts portrait quality fairly across faces; whether a duplicate threshold transfers to a new content type; whether an aesthetic/emotion model reflects this photographer's taste; and the cost ratio itself (Section 10).

---

## 1. The three layers: score, calibration, decision

| Layer | Question | What it produces | What it cannot do |
|---|---|---|---|
| **Signal score** | Is there any statistical signal correlated with the label? | Raw score `s` (Laplacian variance, eye-openness ratio, face-quality score, pHash Hamming distance, CLIP cosine, emotion/aesthetic score) | Scores have arbitrary scales and content-dependent distributions; a raw threshold is not interpretable across models, cameras or tonal conditions |
| **Calibration** | Given `s`, what is the expected rate of "failure" (or the percentile within a reference stratum)? | Monotone map `s -> p(failure)` or `s -> empirical quantile` | Calibration cannot fix a signal that does not rank; it also does not choose a decision |
| **Decision** | Given `p` (or a quantile) and the costs of each error, what should Fixer do? | Set aside in Fixer? write star/reject to Lightroom? prioritise in queue? | Depends on prevalence and cost, which are local policy choices [18][30] |

Two consequences follow. First, **ranking quality and calibration quality must be evaluated separately**: a signal can have useful average precision yet be badly calibrated, or be calibrated in distribution yet have no ranking skill. Second, **both decisions in Fixer are cost-asymmetric**: an in-app set-aside is reversible and cheap; a Lightroom write-through (`lr_writeback_writes`, `lr_writeback_state`) changes the user's catalog and is expensive to get wrong. Section 7 gives them separate evidence bars.

---

## 2. Turning raw scores into thresholds with a small labelled reference set

### 2.1 Fixed-budget percentile thresholds (empirical quantile / conformal)

If the labels are sparse but the catalog is large, the easiest defensible rule is a **rank threshold inside a stratum**: compute each photo's percentile of the badness score among the reference strata and set aside photos above the `1 − α` quantile. This is invariant to monotone rescaling of the raw score, so a model change that only shifts raw units does not move the budget. It is the "quantile calibration" idea applied to the decision threshold: in the regression/forecast setting, calibrating a predicted distribution's quantiles (or its CDF, via isotonic regression on out-of-sample values, or via conformalized quantile regression) is how one makes quantile-based thresholds valid rather than arbitrary [7][8].

The split-conformal result sharpens that into a finite-sample guarantee. Given `n` calibration badness scores exchangeable with a new photo, place the threshold at the `ceil((n + 1)(1 − α))`-th smallest calibration score; then the rate at which exchangeable new photos exceed it is bounded by `α` (with exactness requiring randomized tie-breaking for tied scores) [9][12]. Practical consequences for Fixer:

- **Minimum calibration size per stratum:** for `α = 0.10` you need `n ≥ 9`; for `α = 0.05`, `n ≥ 19`; for `α = 0.01`, `n ≥ 99`. Those are the smallest per-stratum calibration counts at which a threshold can even sit in the requested tail [9].
- **What the guarantee is not:** it bounds the *rate of flagging* among photos exchangeable with the calibration sample. It says nothing about whether flagged photos are failures. That still requires labels, and it breaks when the new catalog contains a stratum or genre absent from the calibration set — which is exactly why the deliberate low-key/high-key/night work must be a calibration stratum of its own (Section 3) [9][37].
- **Group-conditional validity:** conformal methods can be applied conditionally per group ("Mondrian" conformal prediction; see the group-conditional treatment in [9]), which is the formal version of "per tonal stratum" below.

### 2.2 Probability calibration: which map, and when

For a decision that trades false positives against false negatives, a calibrated `P(failure | score)` is more useful than a percentile, but the calibrator must match the label budget.

| Calibrator | Parameters / shape | Data needs | When to use in Fixer |
|---|---|---|---|
| **Temperature scaling** | 1 scalar on logits, preserves ranking | small | Only if a local model exposes logits/probabilities; it recalibrates confidence but cannot change rankings [1] |
| **Platt scaling / logistic on score** | 1–2 parameters | small (tens of events) | Default first probability calibrator for a single signal; equivalent in spirit to the single-parameter calibration that Guo et al. found hard to beat [1][2] |
| **Beta calibration** | 2–3 parameters; maps scores in `[0,1]` with a family that accommodates both sigmoid shapes and asymmetry | fewer points than isotonic; motivated by avoiding the sigmoid assumption of Platt [4] | Preferred over isotonic when events are few and score histograms are skewed |
| **Isotonic regression (PAVA)** | non-parametric step function | needs enough data; can overfit and produce flat/step artefacts on small `n` [2][3] | Only with roughly 100–200+ events per calibrator, fit with cross-fitting, and checked on held-out data |
| **Venn-Abers** | gives valid probability intervals from a small calibration set | small | When `n` is small and an honest interval is needed rather than a point estimate [6] |
| **Dirichlet / matrix scaling** | multiclass extension | more | Not needed for binary per-signal decisions; noted for completeness [5] |

Because labels here are scarce and clustered, **cross-fitting** is usually better than a single split: fit the calibrator on `k − 1` groups and predict the held-out group, so every labelled photo contributes to calibration and evaluation without leaking (cf. cross-conformal predictors and jackknife+ for the interval version) [9][13]. The important discipline is the same as nested cross-validation: choose the calibrator family/threshold in an inner loop and evaluate on an outer loop; reporting the same rows used to tune is optimistically biased [40][41].

**Prior shift matters as soon as the evaluation sample is enriched.** Fixer's failure prevalence is tiny (~1.7% in issue #294's count of ~700 in 42,136), so the labelled sample will be enriched with candidate failures. If the calibrator is fitted on an enriched sample, its probabilities are for that sample's prevalence, not the catalog's. Predictive values depend on prevalence [30]; either reweight the sample, or correct the prior using Saerens et al.'s EM adjustment [31] or a label-shift estimator (BBSE) [32], or present only within-stratum percentiles to the user. Do not quote "probability of failure" to the user from a sample whose prevalence is not the catalog's.

### 2.3 From probability to threshold: costs, risk control and multiple candidates

At calibrated probability `p`, with `C_FP` the cost of acting on a keeper and `C_FN` the cost of missing a failure, the expected-cost-minimising rule is to act when

```
p > C_FP / (C_FP + C_FN)
```

(Elkan's cost-sensitive threshold [17]; in decision-curve form the exchange rate is `p_t / (1 − p_t)` and net benefit is `TP/n − FP/n × p_t/(1 − p_t)` [18]). For Fixer:

- **Set aside in Fixer:** keeping a keeper out of the main queue is the false positive, leaving a failed frame in the queue is the false negative. With rare failures and a cheap reversible set-aside, the cost ratio favours a lower threshold; Section 7.2 shows how to state the resulting keeper-hide rate.
- **Lightroom reject write:** a wrong reject is the false positive and carries a much larger `C_FP` (it persists in the catalog and propagates to downstream tools), so `p*` is much closer to 1 and the evidence bar is much higher. A wrong star write on a keeper is less costly than a wrong reject, but still distinct from an in-app label.
- Instead of hard-coding one cost ratio, compute net benefit / decision curve across a range of `p_t` [18], and let shoot type or user settings pin the operating point. This makes the cost assumption visible and testable.

When choosing among several signals, thresholds, or combined rules, **multiplicity** is the second small-sample trap: the best of 20 candidate thresholds on 80 labels is optimistically biased. Two primary tools apply directly:

- **Learn then Test** casts threshold selection as multiple hypothesis testing, giving finite-sample control of family-wise error or false-discovery rate over a grid of candidate thresholds/signals without refitting the model [10].
- **Conformal Risk Control** selects a threshold for any monotone, bounded loss with a finite-sample bound on expected loss [11]. Here the loss can literally be "a keeper is set aside" (expected hidden-keepers per photo ≤ budget), which is exactly the quantity the user cares about. It requires exchangeability with the calibration set; per-stratum (Mondrian) application is therefore the safe design.
- **Selective classification** supplies the matching reporting frame: coverage (fraction of photos acted on, i.e., set aside) versus selective risk (error rate among the acted-on photos), so a reviewer sees the whole trade-off rather than one point [16].

---

## 3. Class imbalance and a catalog of deliberate low-key, high-key and night work (issue #294)

### 3.1 Why global thresholds fail on this catalog

No-reference image-quality models rest on assumptions about natural image statistics or on the distribution of human ratings in their training set. BRISQUE and NIQE model natural-scene statistics (spatial or wavelet-domain) to predict distortion without a reference [52][53]; both implicitly treat departures from those statistics as quality loss. In-the-wild datasets such as KonIQ-10k and SPAQ, and aesthetic datasets such as AVA with mean-opinion-score distributions, show that ratings depend strongly on capture conditions and content, not just on technical distortion [51][54][55]. NIMA predicts a *distribution* of human aesthetic/quality scores rather than a single truth [50], and it was trained on AVA's crowdsourced ratings [50][51] — a taste distribution that is not this photographer's.

Issue #294 measured the local consequence precisely: a conservative description-prose pattern set flagged 242 images, of which a 12-image inspection found 7 genuine failures, 3 false positives (a tack-sharp portrait flagged "severe defocus" because the background was blurred; a high-contrast B&W frame flagged "severely overexposed"; a night waterfront flagged "severely underexposed") and 2 borderline cases; the false positives were concentrated on the photographer's deliberate low-key, high-key and night keepers. The earlier pixel detector reached only 40 of 782 description-derived failures (5.1%), and contrast-normalised Laplacian ranges overlapped between flagged frames and keepers. This is a primary local reason to treat raw global thresholds as invalid, and it matches the general "hidden stratification" finding that aggregate performance can hide failures on clinically or practically important subgroups [37], as well as the "underspecification" finding that models with equal average performance can differ sharply on subgroups and stress tests [36].

### 3.2 Design rules that follow

1. **Stratify by tonal regime, derived without labels.** Compute per-preview luminance features (mean/median luminance, 5th/95th percentiles, clipped-highlight and clipped-shadow fractions) plus EXIF exposure fields (`iso`, `shutter_speed`, `aperture` from `images`) into strata: e.g. low-key (mostly dark with controlled highlights), high-key (mostly bright with retained detail), night/high-ISO, and normal. Tonal buckets are computable for every cached preview, so strata do not consume label budget.
2. **Calibrate and evaluate inside each stratum.** A photo is only judged against its stratum's reference distribution (percentile threshold) or stratum's calibrator. Report the per-stratum results separately, never only the pooled number [36][37].
3. **Keep intent labels separate from failure labels.** A low-key frame that is dark by design is not a failure. The label schema needs at least: `set_aside` (decision label), `failure_kind` (technical failure / weak / keeper / deliberate-low-key / deliberate-high-key / deliberate-night / intentional-blur), and `uncertain`. Collapsing "technically failed" and "I don't prefer it" into one positive destroys the signal the user is asking for.
4. **Do not use description prose as evaluation labels.** Issue #294's prose check had roughly 60–75% precision with its errors concentrated on keepers. It is a candidate generator at best, not ground truth.
5. **Account for rarity when sampling and computing metrics.** With ~1.7% failure prevalence, accuracy and ROC-AUC are dominated by easy negatives; precision-recall curves / average precision with the prevalence baseline are the informative ranking views [19][20], and MCC is a more honest single-threshold summary than F1 when classes are imbalanced [21]. For sampling, use enriched case-control sampling (Section 6) and correct for it, because positive predictive value depends on prevalence [30][31].

---

## 4. What each signal's score does and does not mean

| Signal | Primary score families | Primary sources | What the raw score measures | What must be validated locally (cannot be assumed) |
|---|---|---|---|---|
| **Sharpness / focus** | Variance of Laplacian (focus measure from microscopy autofocus), no-reference blur metrics [56][57] | [56][57] | Local high-frequency energy or edge-width/blur extent in the preview | Whether low sharpness means missed focus vs intentional shallow depth of field, background blur, motion/panning blur, or a low-light noisy frame. Issue #294 already showed Laplacian ranges overlap keepers and failures, and a sharp portrait with a blurred background can trigger a global blur score. Sharpness at the *subject/face region* is a different signal from a full-frame score; calibrate whichever is actually used. |
| **Eye state** | Eye-aspect-ratio (EAR) from facial landmarks; eye-open/closed classifiers [67] | [67] | Geometric openness of the eye region (or classifier probability) | EAR thresholds vary with head pose, glasses, expression, partial occlusion, and the paper's own blink detector used a temporal EAR pattern over video frames, which stills do not have [67]. For stills, "eyes closed" is sometimes the moment (kiss, laughter, emotion), so the label must be "unusable eye state", not "eyes closed". Per-photo aggregation matters: an "any face has closed eyes" rule (OR) compounds false positives with the number of faces; calibrate the exact aggregation policy at photo level while storing per-face scores. |
| **Face quality** | Stochastic-embedding robustness (SER-FIQ), face-recognition-based quality networks (FaceQnet), embedding-magnitude quality (MagFace) [63][64][65] | [63][64][65] | Utility/recognisability of a face crop for face recognition | These quality notions are defined relative to *recognition*, not portrait aesthetics or cull-worthiness; transferring them to "is this a good photo of the person" is an external-validity claim. Face pipelines also have documented demographic error differentials and image-quality interactions (NIST FRVT Part 3: false-positive rates varying by factors of 10 to over 100, and image quality differing across demographic groups) [66]. Validate by face/photo subgroup where data allow, and avoid demographic claims from a small sample — report wide intervals instead. |
| **Duplicates / bursts** | pHash Hamming distance (perceptual hash), SimHash-style rounding hashes, CLIP embedding cosine similarity, semantic-dedup cosine thresholds [58][59][61][62] | [58][59][61][62] | Pairwise or nearest-neighbour similarity in a fixed feature space | Similarity scales are model- and content-dependent: a pHash or CLIP-cosine cut-off that is right for portraits with busy backgrounds is wrong for flat/graphic frames or frames with large exposure changes. The ISC2021 benchmark shows that copy-detection evaluation is governed by massive distractor imbalance and low-false-positive behaviour, and its transformations do not match burst variation [60]. Fixer also has `image_stacks` and `image_stack_members`: **if an automatic similarity signal produced suggested stacks, those stacks are not independent ground truth for that same signal** (circular label leakage). Use Lightroom-derived stacks and `user_modified = 1` stacks, and evaluate stack selection as a ranking (top-1 representative agreement with `image_stacks.representative_key`, pairwise precision, nDCG [72]) rather than as an arbitrary pairwise threshold. |
| **Emotion** | FER classifiers on the 7-class/valence-arousal task and in-the-wild affect datasets (FER-2013, AffectNet) plus context-based categories (EMOTIC) [68][69][73] | [68][69][73] | Predicted facial expression category or affect dimensions | FER-2013 human accuracy on the same labels was reported as 65 ± 5%, evidence of substantial label ambiguity [68]; EMOTIC likewise models context-dependent affect with 26 categories [69]. Use only as a weak contextual cue ("smiling", "tearful") validated against user labels; never as a hard failure decision by itself. |
| **Kiss / rare semantic events** | Scene/action classifiers; AVA Actions includes a vocabulary of 80 atomic actions including rare ones [70] | [70] | Predicted presence of a semantic event | Rare positives mean precision is dominated by false positives at almost any operating point; needs its own positively enriched label sample, precision-recall evaluation [19][20], and a review/prioritise role rather than auto-set-aside. Context (a kiss good or bad) is subjective. |
| **Aesthetics** | Mean-opinion-score predictors trained on AVA (e.g. NIMA, which predicts the rating distribution) [50][51] | [50][51] | Similarity to crowdsourced aesthetic preferences | AVA is crowdsourced web taste; NIMA's distribution has per-image spread [50][51]. This photographer's taste, and deliberate high-key/low-key/night choices, can disagree. Use as a *ranking/prioritisation* feature only after checking against the user's own `pick`/`rating`/feedback; do not present it as objective quality. |

---

## 5. Labels Fixer already has — and how each is biased

The catalog schema already holds raw material and some feedback. None of it is a clean, unbiased evaluation label on its own.

| Source in `library.db` | What it gives | How it can be used | Bias / caveat |
|---|---|---|---|
| `cull_user_actions.action` ∈ `sent_by_hand`, `set_aside_by_hand`, `agrees_with_filter`, `should_have_been_filtered`; plus `answered_verdict`, `answered_filtered_by`, `answered_pipeline_setting_version`, `answered_stage_version_ids` | User's explicit response to a prior verdict | Closest thing to gold feedback; `should_have_been_filtered` is a missed-failure signal, `agrees_with_filter` / `set_aside_by_hand` / `sent_by_hand` give agreement/keeper evidence | Only exists for photos the user actually acted on (selective labels); the answered verdict/version must be recorded so a label is not attributed to the wrong rule |
| `images.rating`, `images.pick`, `images.color_label`, `images.keywords` | Lightroom catalog judgments | Weak labels / preference signal for ranking checks (e.g., does aesthetic score rank picks above non-picks?) | Sparse, selection-biased (users rate what they reviewed), may have been affected by previous Fixer writes — never assume unlabeled = rejected; rating semantics (1–5) differ from "technically failed" |
| `lr_writeback_writes` (`kind` ∈ `stars`, `reject`), `lr_writeback_state` | Every write and its last state | High-cost ground truth for the write-back decision; later user correction of a Fixer write is a strong error label | Only records Fixer-originated writes with provenance (`run_id`, timestamps); absence of a correction is not confirmation |
| `image_stacks`, `image_stack_members` (`user_modified`) | Group structure | Duplicate/burst evaluation: representative agreement, stack-level splits | Suggested stacks may come from the same similarity signal being evaluated (circularity); use user-modified stacks as labels and never split a stack across calibration/test |
| `vision_cache` (`compressed_path`, `phash`, `orientation`), `images.phash` | Cached JPEG previews and hashes | Input to tonal strata, sharpness proxies and duplicate scoring; offline evaluation reads previews, not raw files | Preview is re-encoded and oriented; record `compressed_at`/`original_mtime`/hash so a re-cache invalidates cached scores |
| `image_clip_embeddings` (512-dim cosine vec0 table) | Embeddings for similarity/semantic neighbours | Candidate generation and duplicate ranking | Same-model-version only; cosine thresholds are not transferable across models or content types |
| `image_scores`, `cull_verdicts`, `cull_stage_answers`, `cull_profiles`, `cull_profile_versions`, `cull_stage_versions` | System One and Score forecast outputs and provenance | Keep out of the local layer's contract; can be compared as a baseline, and their versioning pattern (`content_hash`, `is_current`, `decision_json`) is a template for local calibration versioning | Must not be modified by local-signal experiments (map #633 constraint) |
| `image_descriptions` (prose, `technical` JSON) | Candidate hints | At most a candidate generator for enriched sampling | Issue #294: ~60–75% precision, errors on keepers; not a label |

Two design rules follow from this table. First, labels should be stored in a **separate evaluation store** keyed by `image_key` with annotator, task, timestamp and snapshot, never by repurposing `images.rating`. Second, because user actions are **selective labels** (only photos the UI surfaced get acted on), Fixer needs an unbiased audit channel (Section 8.3) to estimate the keeper-hide and recall rates of whatever rule it actually ships.

---

## 6. Building the first evaluation set

### 6.1 Sampling frame and strata

- **Frame:** current catalog photos with a cached preview: join `images` to `vision_cache` on `key` (the same `key` used by `vision_cache`), filter to existing preview files and non-missing catalog rows (`catalog_missing_since IS NULL`). Use `images.key` as the unit.
- **Reproducible draw:** deterministic seeded/stable-hash ordering (e.g., SHA-256 of `key` + seed) so the snapshot can be regenerated and audited.
- **Stratification variables (all label-free):**
  1. **Tonal regime** computed in Node from the cached preview + EXIF: low-key, high-key, night/high-ISO, normal (Section 3.2). Every deliberate stratum must have a minimum count; this is the #294 safeguard.
  2. **Group:** event/shoot cluster from `date_taken` day (and/or folder path); used both for stratification and for grouping the split.
  3. **Face presence** (for eye/face signals) and **stack membership / stack size** (for duplicate signals).
  4. **Signal score decile:** for each candidate signal, its current score decile (enrich to cover the extremes and the middle).
- **Allocation for the first snapshot (a workable pilot):** collect ~240–320 photos, e.g. 60–80 per tonal stratum, of which roughly half are deliberately enriched from the top of candidate signal scores (union of top tails across sharpness, eye, face, duplicate, etc.) and half are a random background from that stratum. Keep the inclusion probabilities for each photo in the snapshot so metrics can be reweighted to catalog prevalence [30][31]. Add a small positive-enrichment from `cull_user_actions.should_have_been_filtered` and from issue #294's genuine-failure examples, but only as *sampling* strata, never as labels.
- **Label budget maths (why this size):**
  - Split-conformal quantile resolution: 19 calibration photos per stratum supports a 5% tail threshold; 99 supports 1%; 9 supports 10% [9]. With 60–80 per stratum, the 5% quantile is available in every stratum immediately, and pooled quantiles at lower α become available as strata are combined only if the signals are genuinely comparable — better to grow per stratum.
  - Zero-error evidence: to rule out a hidden-keeper rate above 5% at 95% confidence with zero observed errors needs about `3/0.05 = 60` inspected set-asides; 1% needs 300; 0.1% needs 3,000 (Hanley & Lippman-Hand's "rule of three": upper bound ≈ 3/n) [25].
  - Recall/precision estimation: estimating a proportion near 0.7 to ±10 percentage points (normal/Wilson approximation) needs on the order of 80–100 positive cases; ±5 pp needs ~320; a rate near 1% to ±0.5 pp needs ~1,500. So the first snapshot can characterise *ranking* and rough precision, but can only bound small keeper-hide rates coarsely unless enriched sampling supplies many set-aside cases.
  - Enriched false-positive checks can be much smaller: to show precision of a candidate rule is at least ~0.5 with a ±0.1 interval needs roughly 100 labelled items near the threshold, not the whole catalog.

### 6.2 Splitting and held-out design

- **Group split, not random split.** Photos from the same shoot/day share lighting, subject and burst content; splitting them randomly leaks near-duplicates and correlated conditions into the test fold and produces optimistic estimates [39][47]. Use grouped k-fold with groups = event/shoot clusters (scikit-learn `GroupKFold` / `StratifiedGroupKFold` semantics: no group appears in both train and test) [47]. For duplicate/burst evaluation, the group must additionally be the stack (no stack-mates across folds). For face/eye evaluation, cluster at the photo level (a photo with 5 faces contributes 5 face rows but is one cluster) and use cluster bootstrap.
- **Nested selection.** Outer loop = held-out evaluation; inner loop = calibrator family/threshold/combined-rule selection. Reporting CV error for a configuration that was itself selected by CV is known to be biased; nested CV or an untouched holdout is the fix [40][41].
- **Temporal holdout as the promotion gate.** Once labels accumulate, keep the most recent time block (e.g., last N months of labelled shoots) as a forward-looking test to catch drift and catalog evolution; calibrate on the older blocks. Until enough recent labels exist, use nested grouped CV and say so.
- **Freeze the snapshot.** Record photo list + preview hashes + stratum assignments + label set as a versioned snapshot (content hash). New labels may be appended, but old hard cases are never removed, because deleting difficult examples from an evaluation set is how apparent performance improves without the product improving.

### 6.3 Label protocol

- **Blind to scores.** The labelling UI must not show the model score, its percentile, or the rule's verdict; otherwise the user anchors to the model and the labels stop being an independent check.
- **Label the decisions, then the reasons.** Primary tasks: `set_aside_in_fixer?` (yes/no/uncertain) and `write_reject_to_lightroom?` (yes/no/uncertain). Secondary task: `classification` with the deliberate-work categories from Section 3.2. This gives one dataset for both thresholds without pretending they are the same decision. For ambiguous pairs (e.g. which burst frame is better), a pairwise preference can be turned into a ranking with a Bradley–Terry model and fewer judgments than absolute scales [71], but the decision labels above remain the primary evaluation target.
- **Consistent viewing conditions.** Same preview rendering path for every photo (cached JPEG, consistent colour/scale); show the whole frame by default, with an optional crop view for eye/face signals but record which view was used.
- **Reliability.** Double-label a random ~15–20% subset and report agreement with Krippendorff's alpha or Cohen's kappa [46]; if disagreements cluster on ambiguous intent (shallow DoF, low-key), either tighten the guideline or model label noise (Dawid–Skene-style aggregation) [45]. Labels are themselves noisy: public benchmark label errors are pervasive enough to change rankings and conclusions [44], so label-audit is part of evaluation, not overhead.
- **Pre-register the evaluation.** Before opening labels, write down the strata, split seed, metrics, acceptance bars, cost ratio, and the finite list of candidate combined rules to test. Adjust for testing many rules with FDR/FWER procedures or Learn-then-Test rather than reporting the luckiest one [10][43].
- **Datasheet/model-card trail.** Record what the snapshot contains, how it was sampled, who labelled it and what is excluded [48]; record each signal model's version, provenance and licence alongside its results [49].

### 6.4 What a single-blind labeller cannot tell you

The label set above is one photographer's (or a small team's) judgment on a sample. That is the right authority for *this catalog's* thresholds, but it does not establish general photographic quality, demographic fairness, or cross-photographer validity. Claims about those need external validation (Section 10).

---

## 7. Metrics and recommended acceptance bars

### 7.1 Per-signal diagnostics

| Question | Metric | Notes |
|---|---|---|
| Does the score rank failures above keepers? | **Average precision / PR-AUC** with prevalence baseline; PR curve; **MCC** at a threshold | ROC-AUC and accuracy are optimistic/misleading under rare positives [19][20]; MCC summarises a single threshold better than F1 [21] |
| Is the score calibrated? | Reliability curve; **ECE** (adaptive/equal-mass bins, with bootstrap intervals); calibration slope/intercept | Equal-width binning can mislead; adaptive binning and intervals are needed [1][24]; report per tonal stratum |
| Is the probability useful as a probability? | **Brier score** decomposition and log loss (proper scoring rules) | Only after calibration; proper scoring rules reward honest probabilities [22][23] |
| Is the ranking stable with small n? | Bootstrap (cluster/group bootstrap) confidence intervals on AP, precision@k, recall@k | Resample groups/shoots, not individual photos [29] |
| Does it work on the deliberate strata? | Same metrics computed **inside** each of low-key, high-key, night, normal | A signal that fails a stratum is not eligible for that stratum's auto-set-aside regardless of pooled performance [36][37] |
| Is the signal independent of existing Fixer system? | Compare AP/net benefit over the existing System One/Score baseline (ablation) | Shows whether the local layer adds anything |

### 7.2 Decision-level metrics (and the distinction between precision and keeper-hide rate)

At a proposed operating threshold, with `TP` failures set aside, `FP` keepers set aside, `FN` failures left, `TN` keepers left:

- **Failure recall** = `TP / (TP + FN)` — fraction of true failures caught. Report with Wilson or Clopper–Pearson 95% interval [26][27][28].
- **Set-aside precision** = `TP / (TP + FP)` — how much of the set-aside queue is genuinely failed.
- **Keeper-hide rate** = `FP / (FP + TN)` — fraction of true keepers hidden from the main queue.
- **Net benefit** at threshold probability `p_t` = `TP/n − FP/n × p_t/(1 − p_t)` [18] — puts both errors on one scale and should be plotted as a decision curve against "set aside none" and "set aside everything" baselines.
- **Selective risk–coverage curve**: coverage = fraction set aside; selective risk = `FP/(TP+FP)` among set aside [16].
- **Recall@k / precision@k** for a fixed review budget (ranked queue), and **nDCG / top-1 representative agreement** for stack selection [72].

These are not interchangeable. With the issue #294 order of magnitude — say 42,136 photos, ~700 failures (1.66%), 41,436 keepers — an illustrative rule that sets aside 2% of the catalog (843 photos) at 60% set-aside precision (506 failures, 337 keepers) achieves ~72% failure recall while hiding ~0.81% of keepers. A rule with 90% precision but setting aside only 100 photos catches 90 failures (~13% recall) and hides 10 keepers (~0.02%). Both may be useful; they are different products. Fixer should report both and choose by decision curve / explicit cost ratio, not by precision alone.

### 7.3 The combined set-aside rule

The combined rule must be proven against the same held-out folds as the individual signals, not fitted on the labels and then reported on them.

- **Pre-register a short list** of combiners: (a) each single signal; (b) OR of calibrated signals (union of flags); (c) AND/high-precision mode; (d) a simple sum/rank fusion or logistic regression on calibrated scores. With ~60 positive events, the "events per variable" guideline (≥10 events per candidate predictor) allows at most ~6 predictors including intercept in a logistic model; a larger model needs more labelled failures [42].
- **Control multiplicity.** Test the pre-registered candidates with Learn-then-Test for finite-sample FWER/FDR control [10] or BH on per-candidate tests [43]. Report all candidates tried, not only the winner.
- **Compare to singles and to the baseline** on the same photos, using paired (group) bootstrap intervals for the differences, and ablate each component to show it contributes. If the combined rule does not beat the best single signal (or the existing System One rule) with an interval excluding no difference, keep the simpler rule.
- **Aggregate per stratum** for the combined rule too: OR-rules inherit the false-positive rate of every component and of every stratum; a combined rule that is safe overall but flags every deliberate low-key keeper fails the #294 requirement.

### 7.4 Recommended acceptance bars (proposal to ratify in map #633)

These are proposed starter bars; the cost ratio and exact thresholds remain policy choices. They are stated so implementation can produce pass/fail evidence rather than a dashboard.

| Gate | What must be shown | Bar (proposed) |
|---|---|---|
| **A. Signal skill** | Held-out average precision beats the prevalence baseline, with lower 95% bootstrap CI above prevalence, in the pooled set and in each deliberate tonal stratum | Pass per stratum; if a signal fails a stratum, mark it "not eligible for auto set-aside in that stratum" |
| **B. Calibration** | Reliability/ECE on held-out data within each stratum, with bootstrap CI | ECE ≤ 0.05 per stratum (or only present percentile evidence if it fails) |
| **C. Set-aside rule** | Keeper-hide rate, failure recall and set-aside precision on held-out data with intervals | Keeper-hide rate upper 95% CI ≤ 1% of keepers; set-aside precision lower CI ≥ 50% at a queue ≤ 2% of the catalog; failure recall lower CI ≥ 40% of labelled failures (first phase) |
| **D. Lightroom write** | Wrong-write rate on held-out simulated writes; separate stricter bar | Not enabled for automatic reject writes until the upper 95% CI on wrong writes is ≤ 0.1% (which by the rule of three needs ~3,000 clean writes, or a confirmation step in the UI) [25]; otherwise require explicit confirmation |
| **E. Deliberate-work safety** | Keeper-hide rate computed separately for low-key, high-key and night keepers | No stratum may exceed the same keeper-hide budget; pooled safety cannot compensate for a stratum failure [36][37] |
| **F. Reporting honesty** | Every displayed probability/threshold carries version, n per stratum, and CI; no claim from the calibration sample is reused as evaluation evidence | Blocking requirement |

The zero-error arithmetic is why Gate D is deliberately strict: an automatic reject write with 0 observed wrong writes in 300 writes only rules out a wrong-write rate above ~1% at 95% confidence; ruling out >0.1% requires ~3,000 independent writes [25]. Reversibility of an in-app set-aside is what lets Gate C be looser.

### 7.5 Small-sample reporting rules

- Report Wilson or Clopper–Pearson intervals for all proportions; avoid the normal approximation near 0 or 1 [26][27][28].
- If zero events are observed, report the rule-of-three bound `3/n` explicitly rather than "0%" [25].
- If a stratum has too few labels for its interval to be informative, say "not yet evaluated" instead of pooling it into a headline number.
- Use the bootstrap for AP and other non-proportion metrics, resampling at the group/shoot level [29].

---

## 8. Avoiding drift when thresholds move

### 8.1 What gets versioned

Every decision must be reproducible from stored versions, following the pattern already used by `cull_profile_versions`, `cull_stage_versions` (`content_hash`, `is_current`) and `cull_stage_answers.decision_json`:

- signal model id + version (including adapter/weights hash), and preview signature it was scored from;
- stratum definition version (tonal thresholds, night rule, shoot type);
- calibrator type + fitted parameters, or quantile threshold + calibration n per stratum;
- operating cost ratio / risk target `α`;
- evaluation snapshot hash and calibration sample hash;
- date, owner, and the evaluation report that justified it.

When a threshold changes, it is a new version with a new record; the old record is never edited in place. A decision row records which version produced it, so a later audit can separate "the rule changed" from "the photos changed".

### 8.2 Two meanings of a threshold that drift differently

This is the subtle point behind "avoid drift when thresholds move":

- **Relative quantile threshold** (e.g., "set aside the worst 1% of each stratum") holds the *budget* fixed. Adding 40,000 night photos does not change the budget, but it changes *which* photos are in the bottom tail and can silently change the keeper-hide rate if the new content is different. Monitor semantic outcomes (keeper-hide, precision) on audit labels.
- **Absolute calibrated-probability threshold** (e.g., "set aside if `P(failure) > 0.35`") holds the *meaning* fixed, but the flag rate moves when the catalog's prevalence or score distribution shifts [30][31][33][35]. Monitor flag volume and score distributions.

State which kind each threshold is, and monitor the other quantity. A mixed system (percentile inside stratum, probability across strata) needs both monitors.

### 8.3 Drift detection and feedback loops

- **Score-distribution shift:** two-sample Kolmogorov–Smirnov test per stratum/model version on preview-derived and model scores (Massey) [34], or visual monitoring; detect before waiting for labels. General concept-drift taxonomy and detection are surveyed in [33].
- **Calibration shift with labels:** on fresh audit labels, compare predicted vs observed rates with intervals; the same checks as Gate B. Deep ensembles/calibration degrade under dataset shift in ways that average accuracy does not reveal [35].
- **Label shift vs new strata:** if only the *proportion* of failures changes while `P(score | failure)` is unchanged, prior correction is appropriate (Saerens EM / BBSE) provided the base model is calibrated [31][32]. A new genre (e.g., first wedding after a year of night street work) is usually a covariate/concept shift and must become a new stratum rather than be "corrected" by a prior shift formula.
- **Online threshold adaptation:** Adaptive Conformal Inference adjusts the threshold online to maintain coverage under distribution shift [14]; if thresholds are allowed to move continuously (e.g., from incoming feedback), use time-uniform confidence sequences or fixed interim looks so optional stopping does not inflate error [15].
- **Random audit sample (the anti-feedback-loop control):** user actions exist only for photos the user saw and chose to act on. If the set-aside rule hides photos, it removes its own error evidence. Draw a small seeded random sample (e.g., 1–2% of photos passing the rule and of photos set aside) to be reviewed periodically, and use those audit labels for unbiased keeper-hide/recall estimates; keep them out of the training/calibration loop or account for them explicitly. This is the same randomised-monitoring logic that keeps production systems honest about silent failures [38].
- **Shadow mode before promotion:** run a candidate calibration in parallel and log what it would have flagged without changing the UI; compare its disagreements with the current rule on the frozen evaluation set and on the audit stream. Promote only when the new version's held-out interval clears the bars, with hysteresis (e.g., require a minimum audit `n` and an interval separation) so thresholds do not oscillate with noise.

---

## 9. A lightweight local evaluation design Fixer can run

Everything below runs offline in the existing Node/TypeScript backend against `library.db` and cached previews; no Python/GPU training loop and no network calls are required for the evaluation layer.

### 9.1 Components

1. **Signal-provider interface (inference stays separate).** Each local signal provider emits rows `(image_key, signal_id, model_version, raw_score, sub_scores_json, preview_signature)`. Sharpness/tonal features and pHash/CLIP similarity can be computed directly from cached previews and `image_clip_embeddings`; face/eye/emotion/aesthetic scores come from whatever local model the implementation phase chooses. The evaluation harness consumes scores, not model internals.
2. **Separate evaluation database** (e.g., `evaluation.db` next to `library.db`) so the live catalog is never modified. Minimal schema:

```sql
CREATE TABLE eval_snapshots (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  seed TEXT NOT NULL,
  created_at TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE,
  notes TEXT
);
CREATE TABLE eval_strata (
  image_key TEXT NOT NULL,
  snapshot_id INTEGER NOT NULL REFERENCES eval_snapshots(id),
  tonal_bucket TEXT NOT NULL,     -- low-key / high-key / night / normal
  event_cluster TEXT NOT NULL,    -- date/shoot group used for split
  stack_id INTEGER,               -- from image_stacks, if any
  face_count INTEGER,
  mean_luma REAL, p05 REAL, p95 REAL, clip_hi REAL, clip_lo REAL,
  inclusion_prob REAL NOT NULL,   -- for prevalence reweighting
  split TEXT NOT NULL CHECK (split IN ('calibrate','test','audit','unused')),
  PRIMARY KEY (image_key, snapshot_id)
);
CREATE TABLE eval_labels (
  id INTEGER PRIMARY KEY,
  image_key TEXT NOT NULL,
  snapshot_id INTEGER NOT NULL REFERENCES eval_snapshots(id),
  task TEXT NOT NULL CHECK (task IN ('set_aside','write_reject','failure_kind')),
  label TEXT NOT NULL,            -- yes/no/uncertain or category
  annotator TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (image_key, snapshot_id, task, annotator)
);
CREATE TABLE signal_scores (
  image_key TEXT NOT NULL, signal_id TEXT NOT NULL, model_version TEXT NOT NULL,
  preview_signature TEXT, raw_score REAL, sub_scores_json TEXT DEFAULT '{}',
  scored_at TEXT NOT NULL,
  PRIMARY KEY (image_key, signal_id, model_version)
);
CREATE TABLE calibrations (
  id INTEGER PRIMARY KEY,
  signal_id TEXT NOT NULL, model_version TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('quantile','platt','beta','isotonic','venn_abers','none')),
  strata_version TEXT NOT NULL,
  params_json TEXT NOT NULL,       -- calibrator params or per-stratum threshold ranks
  n_per_stratum_json TEXT NOT NULL,
  calibration_snapshot_id INTEGER NOT NULL REFERENCES eval_snapshots(id),
  created_at TEXT NOT NULL,
  content_hash TEXT NOT NULL UNIQUE
);
CREATE TABLE eval_runs (
  id INTEGER PRIMARY KEY, snapshot_id INTEGER NOT NULL, calibration_id INTEGER,
  rule_json TEXT NOT NULL, metrics_json TEXT NOT NULL, created_at TEXT NOT NULL
);
```

3. **CLI subcommands** (e.g., `scripts/eval-local-signals.ts`, wired like the existing backend CLI commands):
   - `sample` — joins eligible photos, computes tonal features from `vision_cache.compressed_path`, groups by event/stack, draws the stratified sample with a fixed seed, writes `eval_snapshots`/`eval_strata`, prints the snapshot hash.
   - `label` — a tiny local HTTP page serving the preview from `vision_cache` and recording blind keyboard labels into `eval_labels`; no scores are sent to the page. Preview size/rendering is fixed.
   - `score` — fills/refreshes `signal_scores` for a given snapshot and model version, refusing stale preview signatures.
   - `calibrate` — fits the chosen calibrator/quantile thresholds on the `calibrate` split (optionally cross-fitted within groups), writes `calibrations` with `n_per_stratum` and hash.
   - `evaluate` — computes Section 7 metrics on the `test`/audit splits, per stratum, writes `eval_runs` and a Markdown/JSON report; supports paired bootstrap and the candidate-rule list.
   - `audit` — draws/records the periodic random audit sample of passed and set-aside photos.
   - `drift` — compares score distributions per stratum/version (KS) and audited calibration against the stored calibration record.

4. **Algorithms that are trivial to implement in TypeScript:**
   - Split-conformal quantile threshold: sort calibration scores in the stratum, pick index `ceil((n+1)(1−α))`; randomized tie-break via a hash when scores are equal [9].
   - Platt/logistic calibration: 1-D logistic regression by IRLS (a few dozen lines); beta calibration: logistic regression on `[log s, −log(1 − s)]` features [4]; Venn-Abers: two isotonic fits on the calibration set with and without the point, or use cross-fitted calibrated intervals [6].
   - Isotonic: pool-adjacent-violators (~20 lines), gated to `n ≥ 100–200` events with cross-fitting.
   - Proportions: Wilson and Clopper–Pearson intervals; rule-of-three helper; seeded bootstrap resampling groups [25][26][27][29].
   - Risk control: evaluate empirical loss over a pre-registered threshold grid and pick the most aggressive threshold whose upper confidence bound (e.g., Clopper–Pearson) is ≤ target, with Bonferroni/Learn-then-Test correction across the grid [10][11].
   - Weighting: if sampling was enriched, apply inverse inclusion probability (`1 / inclusion_prob`) and report weighted vs unweighted numbers with a note [30][31].

5. **Report outputs.** A machine-readable calibration JSON (thresholds/calibrator per signal/model/stratum) that the local culling layer can consume, plus a human-readable report committed or attached to the ticket with: snapshot hash, per-signal AP + CI, reliability table per stratum, threshold and decision metrics, paired comparisons of candidate combined rules, and the list of all candidates tested.

### 9.2 Sampling sketch (illustrative SQL + Node step)

```sql
-- Eligible frame: current catalog photos with a cached preview row.
SELECT i.key, i.filepath, i.date_taken, i.iso, i.shutter_speed, i.aperture,
       v.compressed_path, v.phash AS preview_phash, i.phash AS catalog_phash,
       v.compressed_at, v.original_mtime
FROM images i
JOIN vision_cache v ON v.key = i.key
WHERE i.catalog_missing_since IS NULL
  AND v.compressed_path IS NOT NULL;
```

The Node sampler computes luminance statistics from each preview (downscaled grayscale; mean, p05, p95, clipped fractions), assigns `tonal_bucket` and `event_cluster`, joins `image_stacks`/`image_stack_members` for stack membership, and draws per-stratum enriched and background samples with a seeded hash. The snapshot query is then written once and never regenerated by a different seed.

### 9.3 Effort and isolation

This is a small harness: a snapshot builder, a local label page, calibration/metric helpers, and a report writer, all reading `library.db` read-only and writing `evaluation.db`. It does not touch System One profiles, the Score forecast contract, `image_scores`, or the Lightroom write-back path; the local-signal layer consumes its calibration artifact later through its own versioned decisions.

---

## 10. Claims that need external (or local labelled) validation, not a formula

| Claim | Why no formula settles it | What can validate it |
|---|---|---|
| "This sharpness/eye/face score flags a genuinely failed frame for this catalog" | Scores are proxies; issue #294 already found local blur/description signals flagging deliberate keepers and missing most failures | Labelled snapshot per tonal stratum, held-out AP and keeper-hide/failure-recall intervals |
| "Deliberate low-key, high-key and night frames survive the rule" | Intent is not observable in pixels; NR-IQA/aesthetic priors penalise exactly these conditions [50][52][53][54] | Dedicated stratum labels including deliberate-work categories; per-stratum Gate E |
| "Low sharpness means missed focus, not shallow depth of field" | The same optical fact has opposite meanings depending on intent; a foreground-sharp portrait with a soft background is a legitimate technique | Intent-labelled local examples; subject-region sharpness rather than global, still validated |
| "Closed eyes are a failure" | Still images lack the temporal context of the blink detector [67]; closed eyes can be the moment (kiss, laughter, emotion), and per-face errors compound in groups | Action-labelled snapshots with event context; per-face policy tested at photo level |
| "Face quality predicts a good portrait and is fair across faces" | Face-quality models are defined for recognition utility [63][64][65]; face systems show large demographic error differentials and image-quality interactions [66] | Local validation on labelled faces/photos; subgroup error reporting with honest intervals where sample size allows; external demographic audits (e.g. NIST-style) for fairness claims |
| "This pHash/CLIP threshold means duplicate" | Similarity scales are model- and content-dependent; ISC2021's distractor-heavy copy-detection setting does not match burst variation [58][59][60][61][62] | User-confirmed/user-modified stacks and Lightroom stacks; stack-level ranking metrics; per-content validation |
| "This emotion/kiss/aesthetic score reflects the photographer's taste" | Human agreement on emotion labels is limited (FER-2013 human accuracy 65 ± 5%) [68], EMOTIC is context-dependent [69], AVA is crowd taste [50][51] | User feedback/picks and action labels (`cull_user_actions`, `images.pick` with caveats); treat as prioritisation only until validated |
| "The cost ratio and error budgets are right" | A value judgment about how many keepers may be hidden vs how many failures may be missed, and how expensive a wrong Lightroom write is to this user | Product/user decision, recorded in the calibration artifact; sensitivity shown via decision curves [18] |
| "These probabilities transfer across cameras, lenses, shoot types, time, and model upgrades" | Calibration degrades under dataset shift [35]; drift and covariate/concept shift change the score-to-outcome relationship [33] | Temporal holdouts, ongoing audit sampling, KS/calibration drift checks, shadow-mode re-validation after each model upgrade [14][15][34] |
| "The model's reported accuracy and licence are adequate" | External benchmark numbers (e.g., dataset-level SRCC/accuracy) are not local performance; licence terms and model provenance change per model/version [48][49] | Vendor/licence verification per model version, local validation against the snapshot, model-card/datasheet records |
| "Results generalise across photographers or demographics" | One local snapshot cannot establish population-level fairness or generality; small subgroups give wide intervals | External validation study or multi-user datasets; do not over-claim from small local n [25][26][27][66] |

---

## 11. Recommended shape for map #633

1. **Treat calibration/evaluation as its own phase before any local signal can set photos aside or write to Lightroom.** First deliverable: `evaluation.db` harness + frozen first snapshot (~240–320 photos across low-key, high-key, night and normal strata, grouped by event/stack, with the blind label page and a report).
2. **Start with the #294 target (technically failed frames, set-aside queue), not aesthetics and not writes.** Aesthetic, emotion, kiss, face-quality and duplicate signals can be scored and ranked against the snapshot from the beginning, but only a signal that passes Gate A/B/C/E in its strata earns a set-aside role; no signal earns automatic Lightroom reject writes without Gate D.
3. **Use percentile thresholds per (signal version × shoot type × tonal stratum) for budgeted set-aside; add low-parameter probability calibration only once a stratum has enough labelled events, and never isotonic below ~100–200 events.** Report the cost ratio and decision curve rather than hiding the policy in a constant.
4. **Make the evaluation record part of the product contract:** versioned calibrations, snapshot hashes, intervals around every headline number, pre-registered candidate rules, random audit samples, and shadow-mode promotion. This is what lets thresholds move safely without silently changing which of the user's deliberate low-key/high-key/night photographs get hidden.
5. **State the validation boundary in user-facing copy:** local signals propose; the snapshot and audit labels decide; claims about intent, taste, fairness and cross-catalog transfer are validated, not computed.

---

## References

1. Guo, C., Pleiss, G., Sun, Y., Weinberger, K. Q. (2017). *On Calibration of Modern Neural Networks.* ICML. https://arxiv.org/abs/1706.04599
2. Niculescu-Mizil, A., Caruana, R. (2005). *Predicting Good Probabilities With Supervised Learning.* ICML. https://www.cs.cornell.edu/~alexn/papers/calibration.icml05.crc.rev3.pdf
3. Zadrozny, B., Elkan, C. (2002). *Transforming classifier scores into accurate multiclass probability estimates.* KDD. https://doi.org/10.1145/775047.775151
4. Kull, M., Silva Filho, T. M., Flach, P. (2017). *Beyond sigmoids: How to obtain well-calibrated probabilities from binary classifiers with beta calibration.* Electronic Journal of Statistics 11(2):5052–5080. https://projecteuclid.org/journals/electronic-journal-of-statistics/volume-11/issue-2/Beyond-sigmoids--How-to-obtain-well-calibrated-probabilities-from/10.1214/17-EJS1338SI.full
5. Kull, M., Perello-Nieto, A., Kängsepp, M., Silva Filho, T., Song, H., Flach, P. (2019). *Beyond temperature scaling: Obtaining well-calibrated multiclass probabilities with Dirichlet calibration.* NeurIPS. https://arxiv.org/abs/1910.12656
6. Vovk, V., Petej, I. (2014). *Venn-Abers predictors.* UAI. https://arxiv.org/abs/1211.0025
7. Kuleshov, V., Fenner, N., Ermon, S. (2018). *Accurate Uncertainties for Deep Learning Using Calibrated Regression.* ICML. https://arxiv.org/abs/1807.00263
8. Romano, Y., Patterson, E., Candès, E. J. (2019). *Conformalized Quantile Regression.* NeurIPS. https://arxiv.org/abs/1905.03222
9. Angelopoulos, A. N., Bates, S. (2021; rev. 2023). *A Gentle Introduction to Conformal Prediction and Distribution-Free Uncertainty Quantification.* https://arxiv.org/abs/2107.07511
10. Angelopoulos, A. N., Bates, S., Candès, E. J., Jordan, M. I., Lei, L. (2021; rev. 2022). *Learn then Test: Calibrating Predictive Algorithms to Achieve Risk Control.* https://arxiv.org/abs/2110.01052
11. Angelopoulos, A. N., Bates, S., Fisch, A., Schuster, T., Lei, L. (2022; ICLR 2024). *Conformal Risk Control.* https://arxiv.org/abs/2208.02814
12. Lei, J., G'Sell, M., Rinaldo, A., Tibshirani, R. J., Wasserman, L. (2018). *Distribution-Free Predictive Inference for Regression.* JASA. https://arxiv.org/abs/1604.04173
13. Barber, R. F., Candès, E. J., Ramdas, A., Tibshirani, R. J. (2021). *Predictive inference with the jackknife+.* Annals of Statistics. https://arxiv.org/abs/1905.02928
14. Gibbs, I., Candès, E. J. (2021). *Adaptive Conformal Inference Under Distribution Shift.* NeurIPS. https://arxiv.org/abs/2106.00170
15. Howard, S. R., Ramdas, A., McAuliffe, J., Sekhon, J. (2021). *Time-uniform, nonparametric, nonasymptotic confidence sequences.* Annals of Statistics. https://arxiv.org/abs/1810.08240
16. Geifman, Y., El-Yaniv, R. (2017). *Selective Classification for Deep Neural Networks.* NeurIPS. https://arxiv.org/abs/1705.08500
17. Elkan, C. (2001). *The Foundations of Cost-Sensitive Learning.* IJCAI. https://cseweb.ucsd.edu/~elkan/rescale.pdf
18. Vickers, A. J., Elkin, E. B. (2006). *Decision curve analysis: a novel method for evaluating prediction models.* Medical Decision Making 26(6):565–574. https://pmc.ncbi.nlm.nih.gov/articles/PMC2577036/
19. Saito, T., Rehmsmeier, M. (2015). *The Precision-Recall Plot Is More Informative than the ROC Plot When Evaluating Binary Classifiers on Imbalanced Datasets.* PLoS ONE 10(3):e0118432. https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0118432
20. Davis, J., Goadrich, M. (2006). *The relationship between Precision-Recall and ROC curves.* ICML. https://doi.org/10.1145/1143844.1143874
21. Chicco, D., Jurman, G. (2020). *The advantages of the Matthews correlation coefficient (MCC) over F1 score and accuracy in binary classification evaluation.* BMC Genomics 21:6. https://bmcgenomics.biomedcentral.com/articles/10.1186/s12864-019-6413-7
22. Gneiting, T., Raftery, A. E. (2007). *Strictly Proper Scoring Rules, Prediction, and Estimation.* JASA 102(477):359–378. https://doi.org/10.1198/016214506000001437
23. Brier, G. W. (1950). *Verification of forecasts expressed in terms of probability.* Monthly Weather Review 78(1):1–3. https://doi.org/10.1175/1520-0493(1950)078%3C0001:VOFEIT%3E2.0.CO;2
24. Nixon, J., Dusenberry, M., Jerfel, G., Nguyen, T., Liu, J., Sohl-Dickstein, J., Tran, D. (2019). *Measuring Calibration in Deep Learning.* CVPR Workshops. https://arxiv.org/abs/1904.01685
25. Hanley, J. A., Lippman-Hand, A. (1983). *If nothing goes wrong, is everything all right? Interpreting zero numerators.* JAMA 249(13):1743–1745. https://jhanley.biostat.mcgill.ca/Reprints/If_Nothing_Goes_1983.pdf
26. Wilson, E. B. (1927). *Probable Inference, the Law of Succession, and Statistical Inference.* JASA 22(158):209–212. https://doi.org/10.1080/01621459.1927.10502953
27. Clopper, C. J., Pearson, E. S. (1934). *The use of confidence or fiducial limits illustrated in the case of the binomial.* Biometrika 26(4):404–413. https://doi.org/10.1093/biomet/26.4.404
28. Brown, L. D., Cai, T. T., DasGupta, A. (2001). *Interval Estimation for a Binomial Proportion.* Statistical Science 16(2):101–133. https://projecteuclid.org/journals/statistical-science/volume-16/issue-2/Interval-Estimation-for-a-Binomial-Proportion/10.1214/ss/1009213286.full
29. Efron, B. (1979). *Bootstrap Methods: Another Look at the Jackknife.* Annals of Statistics 7(1):1–26. https://doi.org/10.1214/aos/1176344552
30. Altman, D. G., Bland, J. M. (1994). *Diagnostic tests 2: Predictive values.* BMJ 309:102. https://doi.org/10.1136/bmj.309.6946.102
31. Saerens, M., Latinne, P., Decaestecker, C. (2002). *Adjusting the outputs of a classifier to new a priori probabilities: a simple procedure.* Neural Computation 14(1):21–41. https://doi.org/10.1162/089976602753284446
32. Lipton, Z. C., Wang, Y.-X., Smola, A. J. (2018). *Detecting and Correcting for Label Shift with Black Box Predictors.* ICML. https://arxiv.org/abs/1802.03916
33. Gama, J., Žliobaitė, I., Bifet, A., Pechenizkiy, M., Bouchachia, A. (2014). *A survey on concept drift adaptation.* ACM Computing Surveys 46(4):44. https://doi.org/10.1145/2523813
34. Massey, F. J. (1951). *The Kolmogorov-Smirnov Test for Goodness of Fit.* JASA 46(253):68–78. https://doi.org/10.1080/01621459.1951.10500769
35. Ovadia, Y., Fertig, E., Ren, J., Nado, Z., Sculley, D., Nowozin, S., Dillon, J. V., Lakshminarayanan, B., Snoek, J. (2019). *Can You Trust Your Model's Uncertainty? Evaluating Predictive Uncertainty Under Dataset Shift.* NeurIPS. https://arxiv.org/abs/1906.02530
36. D'Amour, A., Heller, K., Moldovan, D., Adlam, B., et al. (2020). *Underspecification Presents Challenges for Credibility in Modern Machine Learning.* https://arxiv.org/abs/2011.03395
37. Oakden-Rayner, L., Dunnmon, J., Carneiro, G., Ré, C. (2020). *Hidden Stratification Causes Clinically Meaningful Failures in Machine Learning for Medical Imaging.* ACM CHIL. https://arxiv.org/abs/1909.12475
38. Sculley, D., Holt, G., Golovin, D., Davydov, E., Phillips, T., Ebner, D., Chaudhary, V., Young, M., Crespo, J.-F., Dennison, D. (2015). *Hidden Technical Debt in Machine Learning Systems.* NeurIPS. https://proceedings.neurips.cc/paper/2015/file/86df7dcfd896fcaf2674f757a2463eba-Paper.pdf
39. Kaufman, S., Rosset, S., Perlich, C., Stitelman, O. (2012). *Leakage in Data Mining: Formulation, Detection, and Avoidance.* ACM TKDD 6(4):15. https://doi.org/10.1145/2382577.2382579
40. Varma, S., Simon, R. (2006). *Bias in error estimation when using cross-validation for model selection.* BMC Bioinformatics 7:91. https://link.springer.com/article/10.1186/1471-2105-7-91
41. Cawley, G. C., Talbot, N. L. C. (2010). *On Over-fitting in Model Selection and Subsequent Selection Bias in Performance Evaluation.* JMLR 11:2079–2107. https://www.jmlr.org/papers/v11/cawley10a.html
42. Peduzzi, P., Concato, J., Kemper, E., Holford, T. R., Feinstein, A. R. (1996). *A simulation study of the number of events per variable in logistic regression analysis.* Journal of Clinical Epidemiology 49(12):1373–1379. https://doi.org/10.1016/S0895-4356(96)00236-3
43. Benjamini, Y., Hochberg, Y. (1995). *Controlling the False Discovery Rate: A Practical and Powerful Approach to Multiple Testing.* JRSS-B 57(1):289–300. https://doi.org/10.1111/j.2517-6161.1995.tb02031.x
44. Northcutt, C. G., Athalye, A., Mueller, J. (2021). *Pervasive Label Errors in Test Sets Destabilize Machine Learning Benchmarks.* NeurIPS Datasets and Benchmarks. https://arxiv.org/abs/2103.14749
45. Dawid, A. P., Skene, A. M. (1979). *Maximum Likelihood Estimation of Observer Error-Rates Using the EM Algorithm.* Applied Statistics 28(1):20–28. https://doi.org/10.2307/2346806
46. Hayes, A. F., Krippendorff, K. (2007). *Answering the Call for a Standard Reliability Measure for Coding Data.* Communication Methods and Measures 1(1):77–89. https://doi.org/10.1080/19312450709336664
47. scikit-learn developers. *Cross-validation: evaluating estimator performance — Group K-Fold.* https://scikit-learn.org/stable/modules/cross_validation.html#group-k-fold
48. Gebru, T., Morgenstern, J., Vecchione, B., Vaughan, J. W., Wallach, H., Daumé III, H., Crawford, K. (2018). *Datasheets for Datasets.* https://arxiv.org/abs/1803.09010
49. Mitchell, M., Wu, S., Zaldivar, A., Barnes, P., Vasserman, L., Hutchinson, B., Spitzer, E., Raji, I. D., Gebru, T. (2019). *Model Cards for Model Reporting.* FAT*. https://arxiv.org/abs/1810.03993
50. Talebi, H., Milanfar, P. (2018). *NIMA: Neural Image Assessment.* IEEE Transactions on Image Processing 27(8):3998–4011. https://arxiv.org/abs/1709.05424
51. Murray, N., Marchesotti, L., Perronnin, F. (2012). *AVA: A large-scale database for aesthetic visual analysis.* CVPR. https://doi.org/10.1109/CVPR.2012.6247954
52. Mittal, A., Moorthy, A. K., Bovik, A. C. (2012). *No-Reference Image Quality Assessment in the Spatial Domain (BRISQUE).* IEEE Transactions on Image Processing 21(12):4695–4708. https://doi.org/10.1109/TIP.2012.2214050
53. Mittal, A., Soundararajan, R., Bovik, A. C. (2013). *Making a "Completely Blind" Image Quality Analyzer (NIQE).* IEEE Signal Processing Letters 20(3):209–212. https://doi.org/10.1109/LSP.2012.2227726
54. Fang, Y., Zhu, H., Zeng, Y., Ma, K., Wang, Z. (2020). *Perceptual Quality Assessment of Smartphone Photography (SPAQ).* CVPR. https://ece.uwaterloo.ca/~z70wang/publications/cvpr20_smartphone.pdf
55. Hosu, V., Lin, H., Sziranyi, T., Saupe, D. (2020). *KonIQ-10k: An ecologically valid database for deep learning of blind image quality assessment.* IEEE Transactions on Image Processing 29:4041–4056. https://arxiv.org/abs/1910.06180
56. Pech-Pacheco, J. L., Cristóbal, G., Chamorro-Martínez, J., Fernández-Valdivia, J. (2000). *Diatom autofocusing in brightfield microscopy: a comparative study.* ICPR. https://doi.org/10.1109/ICPR.2000.903548
57. Crete, F., Dolmiere, T., Ladret, P., Nicolas, M. (2007). *The blur effect: perception and estimation with a new no-reference perceptual blur metric.* SPIE Human Vision and Electronic Imaging. https://doi.org/10.1117/12.702790
58. Radford, A., Kim, J. W., Hallacy, C., Ramesh, A., Goh, G., et al. (2021). *Learning Transferable Visual Models From Natural Language Supervision.* ICML. https://arxiv.org/abs/2103.00020
59. Abbas, A., Tirumala, K., Simig, D., Ganguli, S., Morcos, A. S. (2023). *SemDeDup: Data-efficient learning at web-scale through semantic deduplication.* ICLR. https://arxiv.org/abs/2303.09540
60. Douze, M., Tolias, G., Pizzi, E., Papakipos, Z., Chanussot, L., et al. (2021). *The 2021 Image Similarity Dataset and Challenge.* https://arxiv.org/abs/2106.09672
61. Charikar, M. S. (2002). *Similarity estimation techniques from rounding algorithms.* STOC. https://doi.org/10.1145/509907.509965
62. Zauner, C. (2010). *Implementation and Benchmarking of Perceptual Image Hash Functions.* MSc thesis, Kepler University Linz. https://www.phash.org/docs/pubs/thesis_zauner.pdf
63. Terhörst, P., Kolf, J. N., Damer, N., Kirchbuchner, F., Kuijper, A. (2020). *SER-FIQ: Unsupervised Estimation of Face Image Quality Based on Stochastic Embedding Robustness.* CVPR. https://arxiv.org/abs/2003.09373
64. Hernandez-Ortega, J., Galbally, J., Fierrez, J., Haraksim, R., Beslay, L. (2020). *FaceQnet: Quality Assessment for Face Recognition based on Deep Learning.* IJCB. https://arxiv.org/abs/1904.01740
65. Meng, Q., Zhao, S., Huang, Z., Zhou, F. (2021). *MagFace: A Universal Representation for Face Recognition and Quality Assessment.* CVPR. https://arxiv.org/abs/2103.06627
66. Grother, P., Ngan, M., Hanaoka, K. (2019). *Face Recognition Vendor Test (FRVT) Part 3: Demographic Effects.* NISTIR 8280. https://nvlpubs.nist.gov/nistpubs/ir/2019/nist.ir.8280.pdf
67. Soukupová, T., Čech, J. (2016). *Real-Time Eye Blink Detection using Facial Landmarks.* Computer Vision Winter Workshop. https://vision.fe.uni-lj.si/cvww2016/proceedings/papers/05.pdf
68. Goodfellow, I. J., Erhan, D., Carrier, P. L., Courville, A., Mirza, M., et al. (2013). *Challenges in Representation Learning: A report on three machine learning contests.* https://arxiv.org/abs/1307.0414
69. Kosti, R., Alvarez, J. M., Recasens, A., Lapedriza, A. (2017/2020). *Context Based Emotion Recognition using EMOTIC Dataset.* IEEE TPAMI. https://arxiv.org/abs/2003.13401
70. Gu, C., Sun, C., Ross, D. A., Vondrick, C., Pantofaru, C., et al. (2018). *AVA: A Video Dataset of Spatio-temporally Localized Atomic Visual Actions.* CVPR. https://arxiv.org/abs/1705.08421
71. Bradley, R. A., Terry, M. E. (1952). *Rank Analysis of Incomplete Block Designs: I. The Method of Paired Comparisons.* Biometrika 39(3–4):324–345. https://doi.org/10.1093/biomet/39.3-4.324
72. Järvelin, K., Kekäläinen, J. (2002). *Cumulated gain-based evaluation of IR techniques.* ACM TOIS 20(4):422–446. https://doi.org/10.1145/582415.582418
73. Mollahosseini, A., Hasani, B., Mahoor, M. H. (2019). *AffectNet: A Database for Facial Expression, Valence, and Arousal Computing in the Wild.* IEEE Transactions on Affective Computing 10(1):18–31. https://doi.org/10.1109/TAFFC.2017.2740923
