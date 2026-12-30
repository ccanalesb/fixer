# ADR-0025: SenseNova-Decision-4B is the Decide model in this app, run by a bundled engine

**Status:** Accepted
**Date:** 2026-12-29
**Amends:** ADR-0020, ADR-0021

## Context

The Decide stages (Decide profile and Score forecast) ran through ONNX in a
worker thread (ADR-0020): Laya base and Laya new, latterly any SmolVLM model the
converter could port. Laya is CC BY-NC-SA 4.0, which does not allow commercial
distribution, and Fixer ships commercially. Its accuracy on the Score forecast
questions is also below what SenseNova-Decision-4B (Apache-2.0) gives: compared
on the same photos against the kimi high ones, SenseNova Q4 keeps more of the 8+
photos at the same share sent on, and the Q4 quantisation is what an install can
download in a reasonable time.

The model must still be a model in this app: added in Fixer, listed on Fixer's
System One endpoint, run on the photographer's Mac with no separate service, and
never committed to the repository.

## Decision

1. **Two kinds of model in this app.** A directory in `models/` carries a
   `model.json` whose `kind` is `sensenova` (GGUF weights and vision projector)
   or `onnx` (the converted SmolVLM graphs of ADR-0020). Everything above the
   runtime — the System One endpoint, the Decide stages, stage versions — sees
   the same answers for both.
2. **SenseNova runs through a bundled engine.** `sensenova-decision-infer` is
   built from a pinned upstream fork by `scripts/sensenova-engine/build.mjs`
   and shipped in the app's resources (`bin/`). It runs as a child process in
   worker mode, one model per process: `model.gguf mmproj.gguf --worker`, one
   JSON line in and one out. `src/app-models/sensenova-runtime.ts` starts it on
   the first request, sends each photo as a 512 px JPEG and closes it after two
   idle minutes, like the ONNX worker. The backend stops running engines on exit.
3. **The engine is asked as the model was measured.** Images go at 512 px
   (`kernel: 'cubic'`), JPEG quality 90, with the state sentence `The attached
   photograph.` that the Score forecast's probabilities were read with. The
   System One request's own `state` stays empty; the endpoint answers about the
   image alone.
4. **Weights are downloaded on demand and verified.** The `app_model_install`
   job downloads the model's one weights `.gguf` and one `mmproj*.gguf` from the
   Hugging Face repository at the commit it resolves, streaming each to a
   `.part` file, hashing as it goes, and refusing a file whose size or SHA-256
   differs from what Hugging Face publishes. It writes `model.json` with the
   repository, commit and job id and moves the directory into `models/` only
   when both files are in place. A folder of GGUF files links or copies the two
   files the same way. A source with no `.gguf` files stays on the ONNX
   conversion. The download is cancellable; its partial files are removed.
5. **Setup offers SenseNova-Decision-4B.** `sensenova/SenseNova-Decision-4B-GGUF-Q4`
   at a pinned commit, Apache-2.0, about 3435 MB, is the Decide model on offer
   (`/api/onboarding`, `decide_model`; `POST /api/onboarding/decide-model`),
   with its name, repository, licence and size said before anything is
   downloaded. Accepting it queues the install and sets both Decide stages to
   this app's endpoint with the model. There is no config switch to offer Laya
   instead.
6. **The Score forecast threshold is retuned.** A new library's pipeline
   setting cuts at 0.45 instead of 0.111: about 72% of photos go on and about
   89% of the kimi high (8 or more) ones are kept, where 0.111 sent on about
   98%. Libraries already set keep their own threshold.

## Consequences

- Building the engine needs CMake and a C/C++ compiler; packaged builds stage
  the binary into `fixer-resources/bin/`, and the release workflow runs it once
  (`--help`) to prove the binary runs on each runner.
- The app's notices list the engine's third-party components and the model's
  licence and notice, both Apache-2.0.
- Existing installations that used Laya keep their `models/laya-*` directories
  and answers; nothing migrates them. Stage versions already hash the model id
  with the questions, so switching to SenseNova starts new versions.
- A SenseNova model without an `mmproj` file, or with more than one weights
  `.gguf`, is refused at install with a message saying which; the engine reads
  exactly one of each.
