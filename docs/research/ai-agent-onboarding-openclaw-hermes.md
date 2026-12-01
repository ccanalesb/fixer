# How OpenClaw and Hermes Agent onboard a user with no AI setup

Research consulted on 1 December 2026. The question is how OpenClaw and Hermes Agent (Nous Research) take a person with no AI setup to a first use that works, especially when connecting external model providers. The goal is to inform Fixer's first run, which needs external models (OpenAI-compatible endpoints, hosted vision models and, optionally, local models) to cull, describe and score photos. This note does not judge which tool has the better UX.

## Method and limits

Only primary sources were used: each project's official documentation and its source code. The repositories [openclaw/openclaw](https://github.com/openclaw/openclaw) (commit `b7e8f95b`, 2 Dec 2026) and [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) (commit `0974637c`, 1 Dec 2026) were shallow-cloned (`--depth 1`) into the scratchpad. The `docs/` folder (OpenClaw) and `website/docs/` folder (Hermes) were read; they are the source of [docs.openclaw.ai](https://docs.openclaw.ai) and [hermes-agent.nousresearch.com/docs](https://hermes-agent.nousresearch.com/docs). WebFetch confirmed that the published URLs match those files. Source-code links point at those commits.

Neither tool was installed or run, no screens were watched in motion and no users were observed. Everything below is behaviour that is **documented or present in the code**, not observed behaviour. Both projects change daily; OpenClaw's documentation warns that its screenshots of the manual macOS flow come from an earlier version. Where the docs and the code disagree, this note says so.

## Comparison summary

| Aspect | OpenClaw | Hermes Agent |
|---|---|---|
| First-run entry point | `openclaw onboard` (or bare `openclaw` with no config); macOS app with automatic setup | `hermes setup`; Hermes Desktop with a guided onboarding chat |
| First question | **Quick start** or **Custom setup**, after a one-line security pointer | **How do you want to power Hermes?** (free, Nous Portal, own key, Full Setup, Blank Slate) |
| Prior detection | Detects already configured models, API-key environment variables, local CLIs (Claude Code, Codex) and models loaded in Ollama/LM Studio | Offers to import from OpenClaw, Claude Code, Codex or Cursor when it finds them |
| Connection test | A real completion is required; only the verified route is saved | Custom endpoint: the CLI probes `/models` and saves even when the probe fails; Desktop's **Test** sends a one-token request |
| Skip | **Skip for now** (CLI), **Configure later** (macOS) | **I'll choose a provider later** (Desktop), **Continue without setup** |
| Per-task models | `imageModel`, `pdfModel`, `utilityModel`, subagent model, each with its own fallback chain | Main model plus per-task "auxiliary models" (Vision, Compression, Title…), defaulting to `auto` |
| Health | `openclaw doctor`, `status`, `triage`, `models status` | `hermes doctor [--fix]`, `status`, `dump`; error cards that name the failing layer |
| Configuration | `~/.openclaw/openclaw.json` (JSON5) plus Control UI Settings with Form mode and **Advanced → Raw** | `~/.hermes/config.yaml` plus secrets in `~/.hermes/.env`; form editor in the dashboard and settings in Desktop |

## OpenClaw

### 1. First-run flow

The documentation states the principle plainly: onboarding "establishes inference first". It detects available AI access, waits for the person to choose, verifies that connection and saves only the route that works. Then it configures the rest ([CLI onboard](https://docs.openclaw.ai/cli/onboard)).

| Step (Quick start, fresh install) | What happens | Default / skippable | Source |
|---|---|---|---|
| 0. Launch | The installer starts the wizard. Bare `openclaw` with no config also opens it. If the config exists but is invalid, the classic wizard opens with `doctor` guidance | — | [Getting started](https://docs.openclaw.ai/start/getting-started), [CLI onboard](https://docs.openclaw.ai/cli/onboard) |
| 1. Lane | "How would you like to start?" → **Quick start (recommended)** / **Custom setup**, preceded by "OpenClaw runs an AI agent with real access to this machine" and a link to the security guide | Quick start uses the name `main` and full access, leaves telemetry consent unanswered, and skips memory import and app recommendations | [Onboarding (CLI)](https://docs.openclaw.ai/start/wizard), [en.ts](https://github.com/openclaw/openclaw/blob/b7e8f95b7e2510ae61224ec30a1bc31b1b563d49/src/wizard/i18n/locales/en.ts) |
| 2. Permission to look around (Custom) | "How should I set things up?" → **Full access** (find apps, keys and local runtimes) or **Ask first** | Saved as `wizard.accessMode` | [CLI onboard](https://docs.openclaw.ai/cli/onboard) |
| 3. Detection | Looks for configured models, API-key environment variables, local CLIs and models already loaded in Ollama/LM Studio. Read-only: downloads no models and runs no inference | Only presents choices | [Onboarding (CLI)](https://docs.openclaw.ai/start/wizard) |
| 4. Choice and test | Detected connections and providers share one picker. Only the chosen one is tested, with a real completion. On failure the error is shown and the picker waits; it never switches provider on its own | **More…** opens more provider groups. **Skip for now** prepares the workspace and exits without starting the Gateway or chat | [Onboarding (CLI)](https://docs.openclaw.ai/start/wizard) |
| 5. Service | "Keep OpenClaw running in the background?" | Yes by default; No keeps the Gateway in the foreground | [Getting started](https://docs.openclaw.ai/start/getting-started) |
| 6. Apply | Saves the verified route, the workspace and the Gateway. If something fails at this point, the message says whether the workspace or the Gateway failed, not the AI, and setup continues in a chat | — | [CLI onboard](https://docs.openclaw.ai/cli/onboard) |
| 7. Continue | Opens the web dashboard (Control UI). Without a browser, prints a URL to copy | `--tui` forces the terminal | [CLI onboard](https://docs.openclaw.ai/cli/onboard) |

The summary distinguishes two states: **Local setup** confirms the workspace and Gateway, "not a working AI connection"; **Inference ready** appears only after verification passes ([Onboarding (CLI)](https://docs.openclaw.ai/start/wizard)).

**Re-entering.** Running `openclaw onboard` again on a configured install lists the current model first. Choosing it runs a verification and repair pass without reinstalling or restarting anything. A failure never replaces the configured model ([CLI onboard](https://docs.openclaw.ai/cli/onboard)). Changes that don't touch inference go through `openclaw configure --section <x>` ([Configure](https://docs.openclaw.ai/cli/configure)). An interrupted onboarding resumes on the next run. In the dashboard, reloading the browser resumes the provider wizard without repeating answers ([Settings](https://docs.openclaw.ai/web/control-ui/settings)).

**macOS app (the closest thing to a desktop app).** On a fresh install, a progress window prepares the bundled runtime, starts a local Gateway and opens onboarding in the dashboard. It shows **Connecting your AI…**, then a summary of the provider, model and Gateway, with the option to pick another. It tries, in order, saved profiles, Codex, Claude CLI, `OPENAI_API_KEY` then `ANTHROPIC_API_KEY`, and models loaded in Ollama/LM Studio/llama.cpp. It tries at most four connections and keeps the first one that passes a real completion. **Set up manually** opens native setup. If something fails, the app opens the matching manual step with the error visible ([Onboarding (macOS)](https://docs.openclaw.ai/start/onboarding), [Onboarding overview](https://docs.openclaw.ai/start/onboarding-overview)). This is the only documented path where the tool **chooses and tests on its own**; in the CLI the person always decides.

### 2. Providers: choice, connection, testing, failures and fallbacks

| Topic | Documented behaviour | Source |
|---|---|---|
| Catalogue | Installed and installable official providers in one picker. **More…** opens a second menu with regions, plans and auth methods (browser or device sign-in, API key, token). External plugins go through a capability review before installing | [Onboarding (CLI)](https://docs.openclaw.ai/start/wizard) |
| Custom endpoint | **Custom Provider**: compatibility (OpenAI `/chat/completions`, OpenAI Responses `/responses`, Anthropic `/messages`, or **unknown**, which tries all three), base URL, optional API key, model ID and alias. Several endpoints can coexist | [Onboarding overview](https://docs.openclaw.ai/start/onboarding-overview) |
| Model discovery | Without a model ID, queries `/models` (five-second timeout) and uses the first result as the default | [CLI onboard](https://docs.openclaw.ai/cli/onboard) |
| Vision | Automatically marks known vision model IDs (GPT-4o/4.1/5.x, Claude 3/4, Gemini, Qwen-VL, LLaVA, Pixtral…) as image-capable. `--custom-image-input` declares an unknown one | [CLI onboard](https://docs.openclaw.ai/cli/onboard) |
| Local models | Ollama (default `http://127.0.0.1:11434`), LM Studio and llama.cpp, with an existing or managed server. Detection never downloads a model | [CLI onboard](https://docs.openclaw.ai/cli/onboard), [Onboarding (macOS)](https://docs.openclaw.ai/start/onboarding) |
| Test | Saves the credential, then sends one tool-free confirmation turn using the candidate settings held in memory. Provider and model are saved only if that turn succeeds | [Setup](https://docs.openclaw.ai/cli/setup) |
| Failure | Connection refused or unknown host: reported immediately, without normal chat retries. Server errors, rate limits and overload: reported after the first attempt. The wait is visible and can be cancelled without changing the config. Timeout of 30 s for remote APIs and 90 s for local servers, which may still be loading the model | [Onboarding overview](https://docs.openclaw.ai/start/onboarding-overview) |
| Failure on macOS | If the failure isn't about credentials, shows **Couldn't connect your AI** with the failed attempts, instead of presenting sign-in as the diagnosis | [Onboarding overview](https://docs.openclaw.ai/start/onboarding-overview) |
| Replacing a credential | A new credential stays inactive until it is verified and **Activate this saved sign-in?** is accepted. Declining keeps the current connection | [Onboarding (macOS)](https://docs.openclaw.ai/start/onboarding) |
| Fallbacks | Two stages: auth-profile rotation within the provider, then `agents.defaults.model.fallbacks`. Before switching, it retries the same model on temporary limits and shows the wait and attempt count. On a long 429, the notice gives the reset time and points to the model picker or the fallbacks in Settings | [Model failover](https://docs.openclaw.ai/concepts/model-failover) |
| Per-task models | `imageModel` (only when the primary can't accept images), `pdfModel`, `utilityModel` (titles, summaries, progress narration), subagent model; each with its own fallbacks. Configured models with missing credentials stay in the picker as "unavailable" instead of disappearing | [Models](https://docs.openclaw.ai/concepts/models), [Settings](https://docs.openclaw.ai/web/control-ui/settings) |

### 3. How it explains what it can do

- Onboarding explains almost nothing about capabilities: the design defers everything optional (channels, plugins, skills, web search) until inference works. After that, the work moves to a chat with the agent itself (`configure skills`, `configure web search`, `open channel wizard for <channel>`). Credentials are entered in a masked terminal wizard ([Onboarding (CLI)](https://docs.openclaw.ai/start/wizard)).
- Setup ends with a `Tool profile:` line saying which tool profile is active, where it was set, what it allows and how to add a tool ([Onboarding (macOS)](https://docs.openclaw.ai/start/onboarding)).
- On the first real turn, the agent runs a "bootstrapping" ritual: it asks what to call it, offers avatars, and asks whether you want the minimal plugin set or maximum convenience. It also offers plugin and skill recommendations based on installed apps. The ritual runs once ([Bootstrapping](https://docs.openclaw.ai/start/bootstrapping)).
- The docs' "What to do next": connect a channel, pairing and safety, configure the Gateway, browse tools ([Getting started](https://docs.openclaw.ai/start/getting-started)).

### 4. Health and repair

| Tool | What it does | Source |
|---|---|---|
| `openclaw doctor` | Health checks and guided repairs for the Gateway, channels, plugins, skills, model routing, local state and config migrations. Documented across seven pages, one per task | [Doctor](https://docs.openclaw.ai/cli/doctor) |
| `openclaw status [--all/--deep/--usage]` | Read-only diagnosis that can be pasted into a report. Tells "still starting" apart from "unreachable" | [Status](https://docs.openclaw.ai/cli/status) |
| `openclaw models status` | Default model, fallbacks, profiles in cooldown with the reason and recovery action. Tells a valid credential apart from an unavailable runtime | [Models CLI](https://docs.openclaw.ai/cli/models) |
| `openclaw triage` | Runs read-only checks, writes a diagnosis with secrets removed, and offers to hand it to a local coding agent | [Getting started](https://docs.openclaw.ai/start/getting-started) |
| `openclaw setup --explain-error "<error>"` | Local guidance about an error, without calling a model | [Setup](https://docs.openclaw.ai/cli/setup) |
| UI alerts | Distinguishes **Sign in**, **Update API key** and **Review account**; all three open **Models** to repair the account | [Settings](https://docs.openclaw.ai/web/control-ui/settings) |

How it repairs without losing work: rate-limit recovery continues the existing transcript, keeping partial output and completed work ([Model failover](https://docs.openclaw.ai/concepts/model-failover)). In Settings, a rejected setting keeps the draft and shows **Couldn't apply settings. Review your changes.** with **Retry** and **Discard changes**. When a save's outcome is uncertain, the uncertainty stays visible instead of assuming the save went through ([Settings](https://docs.openclaw.ai/web/control-ui/settings)).

### 5. Where configuration lives

- One optional JSON5 file at `~/.openclaw/openclaw.json` (safe defaults when it is missing). `openclaw config file` shows the active path. `config get|set|unset` edits without the wizard ([Configuration](https://docs.openclaw.ai/gateway/configuration), [Configure](https://docs.openclaw.ai/cli/configure)).
- Credentials can be stored as references (`env`, `file`, `exec`) instead of plaintext (`--secret-input-mode ref`) ([CLI onboard](https://docs.openclaw.ai/cli/onboard)).
- In the Control UI, Settings offers autosaving forms, an **Advanced → Raw** editor for the full JSON, and search across every schema field. A first run with no model opens **Models** (`/settings/model-providers?firstRun=1`), the same page used later ([Settings](https://docs.openclaw.ai/web/control-ui/settings)).

### 6. UI relevant to non-experts

- All three surfaces (terminal, macOS/Linux app and web dashboard) call the **same** detector and the same Gateway verification ([Setup](https://docs.openclaw.ai/cli/setup)).
- Model pickers with more than eight choices include search. Each row shows the auth method in muted text, without guessing which account will run when there are several ([Settings](https://docs.openclaw.ai/web/control-ui/settings)).
- **Models → Add account** separates saving a credential from activating a model: "Saving credentials does not activate a model" ([Settings](https://docs.openclaw.ai/web/control-ui/settings)).
- Fixed wizard copy is localised only in `en`, `zh-CN` and `zh-TW`. Product names, model IDs and config keys stay in English ([CLI onboard](https://docs.openclaw.ai/cli/onboard)).

## Hermes Agent

### 1. First-run flow

**CLI (`hermes setup`).** On a fresh install it asks one question and applies the recommended defaults to everything else ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart), [CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-setup)).

| Step | What happens | Default / skippable | Source |
|---|---|---|---|
| 0. Import | If it finds `~/.openclaw`, `~/.claude`, `~/.codex` or `~/.cursor`: "Import your setup from …?" (yes by default). Shows a preview and asks before changing anything | Not shown when nothing is found or in non-interactive mode | [CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-setup) |
| 1. Model source | **How do you want to power Hermes?** → *Keep my imported model* (when an import brought one), *Free, start now — no account, no API key*, *Sign in to Nous Portal*, *Use my own API key or a subscription*, *Full Setup*, *Blank Slate* | The free and "imported" rows appear only when they can work on that machine | [setup_quick.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/setup_quick.py), [Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) |
| 2. Recommended defaults | The first three choices skip the terminal, messaging and service screens, which can be added later with `hermes setup terminal`, `hermes setup gateway` or `hermes tools` | — | [Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) |
| 3. Wrap-up | "Hermes is ready. Model: …" or "No model is set up yet, so Hermes cannot chat. Pick one with: hermes model", followed by "When you want more:" with one line per place to go next | — | [setup_quick.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/setup_quick.py) |

**Re-entering.** `hermes setup` on a configured install opens the full wizard with each current value as the default. `--quick` asks only for what is missing. Single sections are `model|terminal|gateway|tools|agent` ([CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-setup)). The quickstart sets a rule: "if Hermes cannot complete a normal chat, do not add more features yet" ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart)).

**Hermes Desktop (desktop app).** The first launch can install the runtime into `~/.hermes`, the same layout the CLI uses ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#how-it-works)). The provider screen reads "Let's get you setup with Hermes Agent / Connect a model provider to start chatting. Most options take one click". It highlights one recommended option (Nous Portal) and offers **Run models locally** ("No account needed"), **I have an API key** (Fireworks, OpenRouter, OpenAI, Gemini, xAI, and a local endpoint with an optional API key) and **I'll choose a provider later**. If startup is slow, it offers **Continue without setup** ([en_onboarding.ts](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/apps/desktop/src/i18n/en_onboarding.ts)). Next comes an **onboarding chat** titled "Getting started", opening with "Hi, I'm Hermes. Let's set things up for you. Then we'll get something cool done." It moves through cards: name, colour, layout, connected apps, plugins, a guided tour, and "Know what you'd like me to make?", with up to four first tasks the model picks from a filtered catalogue ([onboarding_text.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/agent/onboarding_text.py), [onboarding_flow.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/session_rules/onboarding_flow.py), [onboarding_first_tasks.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/session_rules/onboarding_first_tasks.py)). The chosen layout sets the interface: *Basic* opens in Simple mode, *Elite* in Advanced ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#interface-mode)). Re-entry is controlled by `onboarding.run` in the root `config.yaml`: unset means only on a fresh install, `true` runs it once more, `false` means finished or skipped ([Configuration](https://hermes-agent.nousresearch.com/docs/user-guide/configuration#onboarding), [onboarding_run.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/onboarding_run.py)).

### 2. Providers: choice, connection, testing, failures and fallbacks

| Topic | Documented behaviour | Source |
|---|---|---|
| Catalogue | About 40 rows: Nous Portal, Codex, Anthropic, OpenRouter, Bedrock, Azure Foundry, Gemini, LM Studio, Ollama Cloud, NVIDIA NIM… and **Custom Endpoint** (vLLM, SGLang, Ollama or any OpenAI-compatible API). The guide advises: "choose a provider, accept the defaults unless you know why you're changing them" | [Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) |
| Connection command | `hermes model` is "the command for adding new providers, setting up API keys, and running OAuth flows". The in-chat `/model` only switches between providers that are already configured | [CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-model) |
| Authentication | Browser OAuth, device code, "sign in once in your terminal" for providers with their own CLI, or a pasted API key. Each flow is described with a one-line subtitle | [en_onboarding.ts](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/apps/desktop/src/i18n/en_onboarding.ts) |
| Endpoint test (CLI) | Probes `/models`. On success: "Verified endpoint via … (N model(s) visible)"; on failure: "could not verify this endpoint … Hermes will still save it", with a suggested base URL | [model_setup_flows_custom.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/model_setup_flows_custom.py) |
| Endpoint test (Desktop) | **Settings → Providers → Custom Endpoints → Test** sends a one-token request over the transport that will actually be used (not just `/v1/models`) and names the transport when it fails. **API Mode**: Auto-detect / Chat Completions / Responses / Anthropic Messages | [Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#settings--onboarding) |
| Precondition | Requires at least 64K tokens of context; models with less are rejected at startup | [Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) |
| Local models | Desktop installs llama.cpp and shows a catalogue rated against **your machine** ("Fits your GPU", "Uses system RAM", "Too big for this machine"), with downloads that can be paused and resumed. Models that don't fit stay visible with the reason | [Local Models](https://hermes-agent.nousresearch.com/docs/user-guide/local-models) |
| Fallbacks | Three layers: credential pools within one provider, `fallback_providers` to another provider and model (switches without losing the conversation), and per-auxiliary-task fallback. `hermes fallback check` verifies the chain | [Fallback Providers](https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers) |
| Per-task models | **Main model** plus **auxiliary models** (Vision, Compression, Title Gen, Approval, Review…). Defaults to `auto`, meaning the main model. Documented example: Vision "when your main model lacks vision support". It never falls back to a provider you didn't configure: with no declared fallback, the task is skipped with a warning | [Configuring Models](https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models) |
| Cost warnings | Asks for confirmation when switching models mid-session with a large context (the prompt cache is lost), on expensive models, or on tiers that train on your data. Warns when auxiliary tasks stay pinned to another provider | [Configuring Models](https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models), [Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#choosing-a-model) |

### 3. How it explains what it can do

- The first chat shows a banner with the model, available tools and skills. The guide suggests three verifiable prompts and defines success: the banner shows the model, there is a reply without error, a tool is used when needed, and the conversation continues past one turn ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart)).
- `/help` and `/tools` inside the chat. Every installed skill becomes a `/` command. The agent picks skills on its own when a task matches ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart)).
- In Desktop, onboarding ends with concrete tasks the person can ask for. The catalogue is filtered by facts (operating system, plugins and apps connected during that run) and always includes one fixed row ([onboarding_first_tasks.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/session_rules/onboarding_first_tasks.py)). There are also one-time tips that appear when the user first hits a behaviour fork, recorded under `onboarding.seen` ([onboarding.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/agent/onboarding.py)).
- **Blank Slate** is the opposite option: almost everything starts off and is turned on later with `hermes tools` ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart)). Discrepancy: the docs say vision and skills start off, but the code keeps them on ("``read_file`` can't read images") ([setup_quick.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/setup_quick.py)).

### 4. Health and repair

| Tool | What it does | Source |
|---|---|---|
| `hermes doctor [--fix]` | Diagnosis with a reliable exit code (0 or 1). The connectivity and config-structure sections name the key and the command that fixes it | [CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-doctor) |
| `hermes doctor --live` | Optional, cheap real probes against tool backends, only when asked for | [doctor_live.py](https://github.com/NousResearch/hermes-agent/blob/0974637ce8b2165eb1040665b4d1daf0325bdb1f/hermes_cli/doctor_live.py) |
| `hermes status` / `hermes dump` | One-screen summary with no key values; `dump` produces plain text to paste into a support request | [CLI commands](https://hermes-agent.nousresearch.com/docs/reference/cli-commands#hermes-status) |
| Recovery order | `doctor` → `model` → `setup` → `sessions list` → `--continue` → `gateway status` | [Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart) |
| Dashboard → Status | Version, Gateway state, active and recent sessions, low-memory or low-disk banners; refreshes every 5 s | [Web Dashboard](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#status) |
| Desktop: error card | Names **which layer failed** (provider/model, endpoint, streaming, authentication, billing, gateway, local runtime, disk). Offers **Retry** (hidden when retrying would fail the same way), **Retry when the limit resets (HH:mm)**, **Switch provider** for *this chat*, **Open logs**, **Send diagnostics** with consent, and **Copy error details** | [Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#failed-turns-name-the-failing-layer) |
| Desktop: backend crash | Restarts it automatically and shows "Hermes stopped working in the background". After three crashes in two minutes it stops retrying and shows "keeps crashing". A failure during reconnect does not reopen onboarding | [Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#the-local-backend-stopped-in-the-background) |

Repair without losing work: **Retry** reruns the failed turn in place, and **Switch provider** moves the current conversation to another model without touching the default ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#failed-turns-name-the-failing-layer)). Fallbacks switch provider mid-session "without losing your conversation" ([Fallback Providers](https://hermes-agent.nousresearch.com/docs/user-guide/features/fallback-providers)).

### 5. Where configuration lives

- Non-secret settings go to `~/.hermes/config.yaml` and secrets to `~/.hermes/.env`. `hermes config set` sends each value to the right file ([Quickstart](https://hermes-agent.nousresearch.com/docs/getting-started/quickstart)).
- On a fresh install, `model: ""` means "not configured yet". The first `hermes setup` or `hermes model` turns it into a mapping with `provider`, `default`, `base_url` and `api_mode` ([Configuring Models](https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models)).
- The web dashboard has a form editor for more than 150 auto-discovered fields grouped into tabs, with Save, Reset to defaults and JSON Export/Import. Its **API Keys** page shows, for each key, whether it is set, a redacted preview, what it is for and a link to get one ([Web Dashboard](https://hermes-agent.nousresearch.com/docs/user-guide/features/web-dashboard#config)).
- Desktop has panes for providers, models, tools, MCP and the gateway: "instead of editing YAML". With several profiles, the **Applies to** selector decides which profile each change targets. Display preferences are kept separately in `ui-preferences.json` ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#settings--onboarding)).

### 6. UI relevant to non-experts

- The surfaces (CLI, TUI, Desktop, web dashboard and Webapp) share state; what is set up in one appears in the others ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop)).
- The dashboard picker shows only authenticated providers on the left and a **curated list** of recommended models on the right, not the raw `/models` dump, which on OpenRouter includes more than 400 models, TTS and image generators among them ([Configuring Models](https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models)).
- The model in the composer picker is "sticky" UI state that never changes the default. The default is changed deliberately in **Settings → Model → Main model → Apply** ([Desktop](https://hermes-agent.nousresearch.com/docs/user-guide/desktop#choosing-a-model)).
- On the Models page, usage cards carry `main` or `aux · <task>` badges and a **Use as** menu that assigns a model to a task in one click ([Configuring Models](https://hermes-agent.nousresearch.com/docs/user-guide/configuring-models)).

## What transfers to Fixer and what doesn't

Fixer is a photo GUI app with fixed tasks (culling, describing and scoring), not a conversational agent with open-ended tools. Each pattern below is a hypothesis to test with photographers, not a conclusion.

| Pattern | Why it transfers | Limit |
|---|---|---|
| **Verify before saving**: save only the route that actually answered, and keep the previous one when it fails (OpenClaw) | Avoids the "configured but doesn't work" state, which in Fixer would surface halfway through a batch | OpenClaw's test is a tool-free text completion. Fixer needs to test **the capability it will use**: an image request to a vision model. A responding `/models` (what Hermes's CLI checks) does not prove that |
| **Test the real transport and name the API mode** (Hermes Desktop's Test; OpenClaw's auto-detecting "unknown") | "OpenAI-compatible" endpoints vary; a photographer can't tell `/chat/completions` from `/responses` | Auto-detect is fine as the default, but the resolved mode should stay visible to the expert |
| **Know which models see images**, with an override for unknown models (OpenClaw) | Fixer depends on vision; a text-only model should be rejected or flagged at setup, not on the first batch | A list of known IDs goes stale; the image test should be the final evidence |
| **Per-task models with `auto` = main** (Hermes aux; OpenClaw `imageModel`/`utilityModel`) | Matches Fixer's use: describing, scoring and culling can go to different models for cost | Hermes's tasks are an agent's internal helpers. In Fixer they are the product itself, so the per-task split is central, not "advanced" |
| **Never use a provider the person didn't configure** (Hermes); **a failure doesn't switch provider on its own** (OpenClaw CLI) | Predictable billing: the photographer pays for what they chose | OpenClaw's automatic macOS path does choose on its own; if Fixer copies that path, it has to show the result just as clearly ("Connecting your AI…" followed by a summary) |
| **Skip and come back later** (Skip for now / I'll choose a provider later), with a message saying what is missing ("No model is set up yet, so Hermes cannot chat") | Lets people explore the photo catalogue before being asked for a key | Fixer has useful work without AI (catalogue, previews). The "no AI" state needs to say which actions are blocked, not just that something is missing |
| **Separate "set up locally" from "AI ready"** (Local setup vs Inference ready) | Matches Fixer's case: catalogue ready, AI not connected yet | — |
| **Errors that name the failing layer, with actions matched to the kind of failure** (Hermes's card; OpenClaw's "Couldn't connect your AI" vs a sign-in prompt) | A photographer needs to know whether the problem is their key, their balance, the network or the local server | Providers return ambiguous errors; Hermes's classification comes from its own retry engine and is not trivial to replicate |
| **Retry or switch provider without losing what was done** (Retry in place, Switch provider for this chat, resume the transcript) | A batch of 2,000 photos shouldn't restart because a key expired | In an agent, the work is a conversation; in Fixer it is a batch job with per-photo results. Resuming has to follow Fixer's job contract, not imitate a transcript |
| **Show when a usage limit resets** ("Limit resets at HH:mm", "Retry when the limit resets") | Hosted providers rate-limit; waiting beats failing | Hermes does not retry unattended (only while the window is open). Fixer, with background jobs, has to decide its own policy |
| **Local catalogue rated against the hardware** ("Fits your GPU / Uses system RAM / Too big") (Hermes) | Makes the local option understandable without talking about quantisation | It is a whole subsystem (download, runtime, memory). Fixer may only need to detect an already installed Ollama or LM Studio, as OpenClaw does without ever downloading |
| **Curated list instead of the `/models` dump** (Hermes) | A photographer shouldn't see 400+ TTS models or rerankers | The curation has to be kept current; always leave a "Custom model…" door for the expert |
| **One readable file and a UI over that same file**, with secrets kept separately and a Raw mode (both) | The expert sees and edits everything; the newcomer doesn't have to | Fixer has to decide where keys live (OS keychain vs file); no source settles this for a signed desktop app |
| **Rerun onboarding as a verification pass** (OpenClaw lists the current model first) | Repair with the same screen as the first time | — |
| **Don't transfer**: an onboarding chat with the agent, identity or avatar, plugin or skill recommendations based on installed apps, messaging channels | — | These belong to a personal assistant. Fixer has no "personality" to set up; showing what it does is better handled with sample photos already processed than with a conversation |
| **Don't transfer without thought**: full machine access and the "Full access / Ask first" choice | — | That is the risk of an agent with a terminal. Fixer's equivalent is asking permission to read the catalogue and warning that photos are sent to an external provider, which neither tool addresses for images |

## Gaps and what wasn't found

- **Explaining what the tool does to a newcomer:** neither tool handles this inside provider onboarding. OpenClaw leaves it to the later chat and Hermes to the banner or the Desktop chat. No primary source shows a "what can I do" screen before the AI is connected.
- **Key testing in Hermes Desktop onboarding:** the UI copy shows "Could not save credential" and "connected" states, but no documentation was found saying that a pasted API key is verified with a real request before continuing. `providers.tsx` and `flow.tsx` were not read in full.
- **Live verification of preset providers in `hermes model` (CLI):** only the `/models` probe for custom endpoints was confirmed, and it saves even when the probe fails.
- **Privacy when sending images:** none of the sources reviewed address consent for sending the user's photos or files to an external provider during setup.
- **Screenshots:** screen images were not reviewed; OpenClaw's macOS docs say their screenshots come from an earlier version.
- **Docs/code discrepancy** in Hermes's Blank Slate (vision and skills); the code was cited.

Created using Anthropic Claude. Keep this to internal versions until a person has reviewed and verified the content. The cited primary sources are the reference; this note is not.
