# ADR-0024: Module-based navigation replaces the four-destination header

**Status:** Accepted
**Date:** 2026-12-22

## Context

Fixer's product navigation was agreed in the integrated-experience proposal and
shipped in v0.3.0 as four destinations — Home, Photos, Criteria, Rediscover — with
Activity, AI helpers and Settings as header globals (phases #609–#619, all merged).

A later prototype (prototype/local-signals-646) explored organising the app by
**modules** around a constant catalog, and the owner selected that direction. The
module model separates two things the four-destination header folded together:
the *catalog* the photographer works on (a constant panel) and the *stages* of the
culling-to-delivery pipeline (four modules, each with its own controls and its own
run). The four-destination header also made culling one undifferentiated thing,
when in fact it is two distinct layers with different licensing, runtime and
quality characteristics.

## Decision

1. **Navigation is module-based.** The header carries four modules in pipeline
   order — **Cull**, **Decide**, **Describe**, **Deliver** — plus the globals
   Activity, Rediscover, AI helpers and Settings. Home, Photos, Criteria and
   Rediscover stop being top-level destinations.

2. **Library is a constant panel, not a module.** The catalog (a folder tree now;
   Lightroom collections are a follow-up) is always visible and shared by every
   module. It is the analogue of Lightroom's Library module but is not one of the
   four pipeline modules.

3. **Cull and Decide are two layers, not one "culling".** **Cull** is the local,
   offline layer of visual-quality signals (sharpness, eye state, faces+pose,
   learned ranking, aesthetics) that runs on the operator machine with no external
   provider. **Decide** is the System One culling already shipped (culling profile
   + Score forecast → filtered/passed/pending). The internal `cull_*` identifiers
   keep their meaning; they simply stop being exposed as a user-facing word.

4. **Each module enqueues its own run; one button runs the pipeline.** Each module
   has a run action that enqueues a job through the existing job enqueuer (with its
   logs and Activity entry). A single action runs the full pipeline progressively,
   scoped by the module it is started from: from Cull, only culling; from Decide,
   culling then decide; from Describe, culling then decide then describe. The
   single-run pipeline (frame substance → culling → describe/score) is unchanged.

5. **Rehome, don't rewrite.** The shipped pieces — setup, Review and start, the
   results page, criteria versions, write-back preview, Activity, Rediscover — keep
   their behaviour; only their entry points move. Setup becomes a first-use flow,
   Criteria moves inside Decide, and Processing's configuration (providers, models,
   Catalog Cache, pipeline switches) moves into Settings.

## Consequences

- A slice that touches navigation must move an entry point and keep its underlying
  behaviour intact; navigation is a relabelling of shipped surfaces, not new logic.
- The "culling" word disappears from user-facing text; it remains internal.
- Collections (Lightroom) is explicitly out of scope here and arrives later, so
  nothing in this decision depends on a collection reader that does not exist yet.

## Alternatives considered

- **Keep the four destinations and add modules as sub-views** — rejected; the owner
  chose a full reorganisation, not an additive change, because the four-destination
  header made culling one undifferentiated thing and hid the catalog's constancy.
- **Persona terminology** — rejected in favour of "module", the term Lightroom
  already uses for exactly this shape, and a clearer fit for the two-layer Cull/Decide
  split than the anthropomorphic "persona".
- **Shore the reorganisation and defer the local signal layer** — rejected; the local
  layer and the reorganisation are one work stream, because Cull as a module is the
  surface that the local layer needs.
