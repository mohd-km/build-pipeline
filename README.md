# Software Build Pipeline

Turn a rough idea into a written specification, approve the plan, steer builds mid-flight, inspect file diffs, revert artifacts in one tap, and verify every release before shipping.

This standalone open-source edition is adapted from the private build workspace I use every day inside the [Digital Brain Architecture](https://brain.mohammed-km.in). Private account layers, bridges, and personal records were stripped out so you can run the full pipeline locally on your own machine with zero external accounts required.

[Live Showcase](https://builder.mohammed-km.in) · [All Projects](https://www.mohammed-km.in/projects)

## Quickstart

Requirements: Node 20 or newer.

```sh
git clone https://github.com/mohd-km/build-pipeline.git
cd build-pipeline
npm install
npm run build
npm run demo
```

Open the local address printed in the terminal (`http://127.0.0.1:3000` by default). Demo mode runs on sample projects and simulated outputs with no provider keys required.

To connect your own coding CLIs or API providers:

```sh
cp .env.example .env
npm run setup
npm run build
npm start
```

Your `.env` file and local project data stay on your machine.

## Configuration

Copy `.env.example` to `.env` and set only the variables you need. Every variable below is documented in `.env.example`.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | Local HTTP port (always binds to `127.0.0.1`) |
| `PROVIDER_ORDER` | `claude,codex,gemini,openai,ollama` | Comma-separated failover order across local CLIs and API providers |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY` | empty | API credentials for cloud model providers |
| `OPENAI_MODEL`, `ANTHROPIC_MODEL`, `GEMINI_MODEL` | provider default | Optional per-provider model override |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_BASE_URL`, `LLM_CLI` | `openai` / `http://127.0.0.1:11434` | Single-provider fallback when `PROVIDER_ORDER` is unset |
| `NODES_CONFIG`, `CLOUD_WORKER_TOKEN`, `NODE_MIN_FREE_MB` | empty / `512` | Optional remote worker routing config (`nodes.example.json`) |
| `WORKER_TOKEN`, `WORKER_HOST`, `WORKER_PORT`, `WORKER_CONCURRENCY` | `127.0.0.1` / `8787` / `1` | Worker daemon settings when running `npm run worker` |
| `LOCAL_HUB_DIR` | empty | Optional absolute path owned by your user to share the Local Hub task board across compatible local apps |
| `BUILD_SHOWCASE_PROJECT`, `BUILD_SHOWCASE_URL`, `BUILD_SHOWCASE_SCOPE`, `BUILD_DEPLOY_TRAIL`, `BUILD_RELEASE_COMMIT` | empty | Optional settings for guarded static showcase releases (`scripts/deploy.mjs`) |

## Core Capabilities

### 1. Per-project autonomy gate (`manual` | `auto`)

Every project runs in one of two autonomy modes stored in its policy (`GET/PATCH /api/projects/:id/policy`):

- **`manual` (default)**: background build jobs pause in `Awaiting approval` until a human approves each step (`POST /api/steps/:id/approve`).
- **`auto`**: queued build jobs start automatically while still honouring the project's `spendCapUsd` ceiling. Switching a project from `manual` to `auto` releases its waiting jobs into the queue.

Legacy policy values (`supervised`, `assisted`, `autonomous`) normalise cleanly on load so older project files keep working.

### 2. Mid-flight steer, diff preview drawer contract, and 1-tap artifact revert

- **Mid-flight steer (`POST /api/steps/:id/steer`)**: send a short steering note to any job in `Awaiting approval`, `Queued`, or `Running`. Notes collect in a per-job inbox; if new notes arrive while a job is executing, the runner automatically runs another pass (up to the round cap) with the latest note taking precedence.
- **Diff preview drawer contract (`GET /api/steps/:id/diff`)**: returns a version 1 structured payload (`files`, `hunks`, `lines`, and `totals`) ready for a diff drawer UI or unified diff export.
- **1-tap artifact revert (`POST /api/steps/:id/revert`)**: every step output is recorded in a versioned artifact store. Reverting appends a new version copied from the prior version (or a chosen `toVersion`) without deleting history, so even a revert can be undone in one tap.

### 3. Cross-harness adversarial review gate and clean-main deploy guard

- **Cross-harness adversarial review gate (`server/review-gate.js`)**: code authored by one coding harness must be reviewed by at least one different harness against the current `HEAD` commit with zero blocking findings (`high` or `critical` by default) and zero `block` verdicts before merge or deploy. Self-reviews and stale-commit reviews are automatically ignored.
- **Clean-main deploy guard**: verifies the checkout is on `main`, has zero uncommitted or untracked files, and matches `origin/main` before allowing a production release.
- Available both over HTTP (`POST /api/projects/:id/release-check`) and via CLI:

```sh
npm run review-gate -- --selftest
npm run review-gate -- --reviews reviews.json --repo .
```

### 4. Pre-flight shell vetoes and output readback gates

- **Output readback gate (`result-gate`)**: verifies every claimed file exists inside the workspace, is non-empty, and passes `node --check` or JSON validation before a step is marked complete.
- **Pre-flight shell vetoes (`steward-hook`)**: fails closed on destructive shell commands (`rm -rf /`, forced pushes, direct pushes to `main` or `master`, blanket Node process kills, and reading `.env` or `config/auth/` secrets).

```sh
npm run result-gate -- --selftest
npm run steward-hook -- --selftest
```

Both checks are also exposed locally at `POST /api/gates/result` and `POST /api/gates/pre-tool`.

### 5. Projects workspace and Input Engine

- **Single-tab Projects view**: opens directly on your projects with a live count badge, `+` new project modal, wide search bar, compact lowercase sorting (`latest updated`, `name a-z`), and status filter pills (`all`, `live`, `building`, `draft`, `pinned`).
- **Input Engine composer**: defaults to `Auto` with opt-in `Fast`/`Think` depth and `Auto`/`Cloud`/`PC` node selection, strict per-project `scopeKey` isolation, file attachments, message quoting, editing, retry, and universal **Stop** (`POST /api/chat/stop`).
- **Custom confirmation modals**: crucial actions (Approve plan, Queue steps, Archive, Reset, Clear history) use accessible in-app modals with zero browser `alert` or `confirm` dialogs.

## Standalone Use and Interconnectivity

Software Build Pipeline runs completely standalone on `http://127.0.0.1:3000` with no external service required. When you want a connected personal stack, it interoperates cleanly with sibling open-source tools from the [Digital Brain Architecture](https://brain.mohammed-km.in):

- **[Personal Agent Memory Hub](https://github.com/mohd-km/memory-hub)** ([demo](https://hub.mohammed-km.in)): shares the `LOCAL_HUB_DIR` task board so build items route directly from Memory Hub into a new project draft.
- **[Input Engine](https://github.com/mohd-km/input-engine)** ([demo](https://input.mohammed-km.in)): shares the composer contract (`Auto` default, opt-in `Fast`/`Think` and `Cloud`/`PC`, universal Stop, and `scopeKey` isolation).
- **[Multi-Node Agent Engine](https://github.com/mohd-km/agent-engine)** ([demo](https://engine.mohammed-km.in)): pairs with Build Pipeline's remote worker protocol to dispatch heavy implementation steps to configured PC or cloud nodes.
- **[Deep Research Report Desk](https://github.com/mohd-km/research-desk)** ([demo](https://desk.mohammed-km.in)): turns verified research findings into a staged software specification and build plan.
- **[Telegram Agent Control Desk](https://github.com/mohd-km/telegram-agent)** ([demo](https://telegram.mohammed-km.in)): optional standalone mobile front door for remote approvals and briefings; not required to run Build Pipeline.

## Optional Remote Worker

Install this repository on a second machine, set a strong `WORKER_TOKEN` in `.env`, and run `npm run worker`. The worker listens on loopback by default; place it behind an authenticated HTTPS reverse proxy or private tunnel to reach it remotely.

On the main machine, copy `nodes.example.json` to `nodes.json`, point it at the worker's HTTPS URL, and set `NODES_CONFIG=nodes.json` along with the matching token environment variable. Implementation steps dispatch to the first healthy node with a free slot and at least `NODE_MIN_FREE_MB` of free memory.

## Tests and Verification

```sh
npm test
npm run build
npm run test:regression
```

## Interactive Prototype and Visual Flow

Try the live browser prototype (zero setup, runs locally in your browser): [https://builder.mohammed-km.in](https://builder.mohammed-km.in)

![Desktop preview](docs/screenshot-desktop.png)

```mermaid
flowchart LR
  A[Raw Idea] --> B[Written Spec]
  B --> C[Manual or Auto Autonomy Gate]
  C --> D[Mid-Flight Steer and Local or Remote Runner]
  D --> E[Diff Preview and 1-Tap Revert]
  E --> F[Cross-Harness Adversarial Review and Clean-Main Deploy]
```

## Part of the Digital Brain Architecture

The Digital Brain Architecture pairs structured plain-text workspace memory with independent tools for planning, routing, and verification.

| Component | Role in the Stack | Interactive Showcase | Open-Source Repo |
|---|---|---|---|
| **Digital Brain Architecture** | Core portable workspace memory, routing, and dual-platform architecture | [https://brain.mohammed-km.in](https://brain.mohammed-km.in) | System architecture |
| **Software Build Pipeline** **(this repo)** | Staged Idea -> Spec -> Approve -> Build -> Verify cockpit with autonomy gates, mid-flight steer, diff revert, and cross-harness review | [https://builder.mohammed-km.in](https://builder.mohammed-km.in) | [mohd-km/build-pipeline](https://github.com/mohd-km/build-pipeline) |
| **Personal Agent Memory Hub** | Daily one-page hub for tasks, inline approvals, and multi-agent job tracking | [https://hub.mohammed-km.in](https://hub.mohammed-km.in) | [mohd-km/memory-hub](https://github.com/mohd-km/memory-hub) |
| **Input Engine** | Shared composer with mode/node routing, attachments, quoting, and universal Stop | [https://input.mohammed-km.in](https://input.mohammed-km.in) | [mohd-km/input-engine](https://github.com/mohd-km/input-engine) |
| **Multi-Node Agent Engine** | Routes work across local CLIs, API failover, and PC plus cloud compute nodes | [https://engine.mohammed-km.in](https://engine.mohammed-km.in) | [mohd-km/agent-engine](https://github.com/mohd-km/agent-engine) |
| **Deep Research Report Desk** | Report-first research workspace with inline SVG charts to feed new build specs | [https://desk.mohammed-km.in](https://desk.mohammed-km.in) | [mohd-km/research-desk](https://github.com/mohd-km/research-desk) |
| **Telegram Agent Control Desk** *(optional standalone)* | Optional standalone mobile front door with allowlist auth and inline Approve/Decline controls | [https://telegram.mohammed-km.in](https://telegram.mohammed-km.in) | [mohd-km/telegram-agent](https://github.com/mohd-km/telegram-agent) |

## License

MIT. See [LICENSE](LICENSE).
