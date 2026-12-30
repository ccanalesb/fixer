# Fixer

**Many eyes. Your style. Your picks.**

AI culls your shoot, reads every frame through the perspectives you choose, learns your style, and writes your picks back to your catalog.

Fixer is for Adobe Lightroom Classic: it reads your `.lrcat` catalog, builds a local library, runs local culling signals and vision models, and can write stars and reject flags back into your catalog when Lightroom Classic is closed.

## Prerequisites

1. **Adobe Lightroom Classic catalog** — a `.lrcat` file path. **Close Lightroom Classic** before scanning; an open catalog can cause `database is locked`.
2. **Vision provider** — local [Ollama](https://ollama.ai) (default model `gemma3:27b`: `ollama pull gemma3:27b`) or any OpenAI-compatible server (LM Studio, OpenRouter, a company proxy…), added in Processing → Providers.
3. **Backend port 5001** — the API listens on **5001**, not 5000. macOS AirPlay Receiver occupies 5000 and returns empty 200/403 responses that look like a broken backend. Vite proxies `/api` to 5001.

## Installation

Node 24 or newer. The backend and CLI are TypeScript; nothing runs Python at run time.

```bash
cd apps/visualizer/backend && npm install && npm link && cd ../../..
cd apps/visualizer/frontend && npm install --legacy-peer-deps && cd ../../..
```

`npm link` puts `fixer` on your PATH. Without it, run any of the
commands below as `npm run cli -- <command>` from `apps/visualizer/backend`.

### Decide models

The Decide layer's stages (Decide profile and Score forecast) run a model in this
app, locally ([ADR-0025](docs/adr/0025-sensenova-in-app-decide-model.md)). Setup
offers **SenseNova-Decision-4B**, the default: its Q4 GGUF files (about 3435 MB,
Apache-2.0) are downloaded once from Hugging Face, checked against their published
size and SHA-256, into the git-ignored `models/`, and the bundled
`sensenova-decision-infer` engine runs them in this app. Building the engine
needs CMake and a C/C++ compiler:

```bash
node scripts/sensenova-engine/build.mjs
```

A model is also added in Processing → Providers → **This app** → "Add a model",
from a folder of GGUF files or a Hugging Face id (`owner/model`, or
`owner/model@revision` to pin it); each stage's model is chosen in AI helpers
(Processing → Settings → **Decide models**). A Hugging Face model that is not a
SenseNova GGUF set goes to the ONNX converter:
[uv](https://docs.astral.sh/uv/) converts SmolVLM (Idefics3) models with a
decision head into `models/` (about 800 MB for the first model, 430 MB for one
that shares its vision tower). The same script by hand:

```bash
uv run scripts/app-models/export_onnx.py owner/model --name my-model
uv run scripts/app-models/export_onnx.py /path/to/checkpoint --name my-fine-tune
fixer cull-check
```

Without a revision (`id@revision`), the commit recorded is the last one that
changed the model's files. Nothing is uploaded, and no model file belongs in git.

The Decide pass itself is the job `batch_cull_photos_before_scoring` (whole catalog, or
`image_keys`); until it has a screen, start it through the jobs API:

```bash
curl -X POST localhost:5001/api/jobs/ -H 'Content-Type: application/json' \
  -d '{"type": "batch_cull_photos_before_scoring"}'
```

## Quick Start (CLI)

Set `catalog_path` in `config.yaml` to your `.lrcat` file or photo folder, or pass `--catalog` on each command. The CLI finds that catalog's `library.db` under your data folder (`catalogs/<name>/`); use `--db` only to pin a specific library file.

```bash
# Index or refresh the configured catalog (creates the library when missing)
fixer scan

# Incremental sync (Lightroom catalog or folder)
fixer sync

# Pin a library and sync the catalog it records (or set catalog_path in config.yaml)
fixer sync --db /path/to/catalogs/MyCatalog-ab12/library.db

# Open another catalog's existing library only
fixer sync --catalog "/path/to/other/Catalog.lrcat"

fixer search --keyword "landscape"
fixer export --output export.json
fixer stats
```

Incremental updates for one catalog:

```bash
fixer sync --catalog "/path/to/Catalog.lrcat"
```

## Web UI

```bash
cp apps/visualizer/backend/.env.example apps/visualizer/backend/.env
# The app opens the library for config.yaml's catalog_path. Set LIBRARY_DB in .env only to pin one library.db.

make dev
# Open http://localhost:5173
```

Stop with `make dev-down`.

### Pages

| Page | URL | Purpose |
|------|-----|---------|
| Insights | `/` | Overview and stats |
| Images | `/images` | Browse, filter (including AI description search), catalog similarity |
| Identity | `/identity` | Style fingerprint and posting advisor |
| Processing | `/processing` | Describe, score, embed, stack detection, catalog similarity jobs |

Legacy URLs (`/search`, `/analytics`, `/instagram`, `/matching`, `/jobs`) redirect to the pages above.

### Typical workflow

1. **Scan** (CLI) or **Sync catalog** (Processing) — populate `library.db`.
2. **Embed catalog images** — CLIP embeddings power **catalog similarity** (`clip_similarity`).
3. **Stack detection** — group burst shots; the representative frame is described and scored.
4. **Batch describe / score** — AI descriptions and perspective scores via Ollama or configured providers.
5. **Catalog similarity** — review similar-image groups.
6. **Images** — browse, filter by description, inspect scores; mark posted (`instagram_posted`) in the detail modal.
7. **Identity** — Mirror (style fingerprint) and Advisor (what to post next).

## Configuration

Edit `config.yaml` at the repo root (or pass `--config`):

```yaml
catalog_path: "/path/to/Catalog.lrcat"   # or a folder of photos: "/path/to/Photos"
mount_point: "/mnt/nas"
workers: 4
vision_model: "gemma3:27b"
ollama_host: "http://localhost:11434"
stack_burst_delta_ms: 2000
vision_cache_enabled: true
app_models_dir: "./models"
```

All keys above are fields on `LibraryConfig` in `apps/visualizer/backend/src/config.ts`. Unknown keys in an existing `config.yaml` are ignored with a warning.

Environment overrides (common): `VISION_MODEL`, `LIGHTRoom_CATALOG`, `LIGHTRoom_DB`, `OLLAMA_HOST`.

**NAS catalogs:** close Lightroom Classic if you see `database is locked`. See [docs/CATALOG_READ_WRITE.md](docs/CATALOG_READ_WRITE.md) and [docs/STORAGE_MOUNT_REQUIREMENTS.md](docs/STORAGE_MOUNT_REQUIREMENTS.md).

## License and attribution

Fixer is licensed under the [ISC License](LICENSE).

Adobe and Lightroom Classic are either registered trademarks or trademarks of Adobe in the United States and/or other countries.

Fixer is not affiliated with or endorsed by Adobe.

### Windows downloads and Smart App Control

Official Fixer installers from [GitHub Releases](https://github.com/ccanalesb/fixer/releases) are **unsigned** in v1. On Windows 11, **Smart App Control** may block the installer or the app. If that happens, open **Windows Security → App & browser control → Smart App Control** and turn it off, or wait for a signed release. Only install builds from this repository’s Releases page.

## Further reading

| Doc | Audience |
|-----|----------|
| [CONTEXT-MAP.md](CONTEXT-MAP.md) | Where the context lives |
| [apps/visualizer/CONTEXT.md](apps/visualizer/CONTEXT.md) | HTTP API, CLI, jobs, `library.db`, vision pipeline, React SPA |
| [docs/architecture.md](docs/architecture.md) | Backend layer boundaries and import rules |
| [AGENTS.md](AGENTS.md) | Agent workflow and issue tracker |
| [docs/release-runbook.md](docs/release-runbook.md) | Cutting a desktop release and manual QA |
| [docs/parked/](docs/parked/) | Retired capabilities (Instagram matching, etc.) |

## Development

```bash
# Backend tests
cd apps/visualizer/backend && npm test

# Frontend tests
cd apps/visualizer/frontend && npm test -- --run

# Everything the CI drift gate runs
bash apps/visualizer/scripts/verify-contract.sh
```
