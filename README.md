# Software Build Pipeline

Turn a rough idea into a specification, approve the plan and verify the build step by step.

This standalone open-source edition is adapted from the private build workspace I use every day inside the [Digital Brain project](https://brain.mohammed-km.in). Private account layers, bridges and personal records were stripped out so you can run the core pipeline locally on your own machine.

[Try the demo](https://builder.mohammed-km.in) · [Mohammed KM Projects](https://www.mohammed-km.in/projects)

## Try the demo

```sh
npm install
npm run build
npm run demo
```

Open the local address printed in the terminal. Demo mode uses fictional projects and simulated outputs. It needs no provider account.

### Projects workspace

- **Single-tab Projects header**: opens directly on your projects with a live count badge and a circular green `+` button for starting new work.
- **Centered New project modal**: tap `+` to open the brainstorm composer with a yellow Brainstorm lightbulb (full-screen conversation), red Close button, `+` file attachment picker, `Auto` / `Fast` / `Think` answer depth selector, `Draft spec` action and `Send`.
- **Search, compact sort and glowing-dot filters**: wide search bar paired with compact lowercase sorting (`latest updated`, `name a-z`) and a single row of lowercase status pills (`all`, `live` green, `building` blue, `draft` yellow, `pinned` violet). Draft projects stay out of the main view and appear only when `draft` is selected.
- **Monochrome card menu**: open the `...` menu on any card to pin, open, draft a spec, or archive (red kept on Archive).
- **Option A Input Engine with per-project scoped chat isolation**: stay on `Auto` by default or opt into `Fast`/`Think` and `Cloud`/`PC` per project (`scopeKey: build:project:<id>` vs `build:new`), cancel any in-flight turn cleanly with the live **Stop** button (`POST /api/chat/stop`), attach local files with `+`, open full-screen **History**, quote any message with **Reply**, edit sent messages, tap **Retry** on a failed reply, and track delivery ticks. Outside demo mode, chat and generation both use your configured local coding CLI (`claude`, `codex`, `gemini`) or an LLM API key / Ollama.
- **Custom confirmation modals on crucial actions**: accessible in-app `<dialog>` modals guard plan approval/execution, archiving, resetting a project back to Idea, and clearing chat history (zero native browser `confirm()` dialogs).
- **Optional per-project JSON blackboard & policy schema**: each project supports an optional validated JSON blackboard (`GET/PUT /api/projects/:id/blackboard`) storing `goal`, `constraints`, `policy` (`requireHumanApproval`, `allowShellCommands`, `maxParallelSteps`, `allowedPaths`), `decisions`, and `artifacts`.
- **Build Queue**: switch to **Queue** in the top bar to review pending plans, fold or expand status groups, jump straight to a project from any step badge, or ask the agent about a specific step.

## Set up providers

Run `npm run setup` and follow the prompts, or copy `.env.example` to `.env`. Run `npm run build` and `npm start` to start the app. Your `.env` and project data stay local.

Set `PROVIDER_ORDER` to a comma-separated list such as `claude,codex,gemini,openai,ollama`. The app tries each in order when one fails. A rate-limited provider cools down for the server process, using the provider's retry time when available. Sign in to any CLI you plan to use. For API access, set `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`. Gemini uses its CLI when no Gemini key is set. Ollama must be running locally. The older `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` and `LLM_CLI` settings still work when `PROVIDER_ORDER` is unset.

## Optional cloud worker

Install this project and configure providers on the worker machine. Set a strong `WORKER_TOKEN`, then run `npm run worker`. The worker listens on loopback by default. To reach it from another machine, put it behind an authenticated HTTPS reverse proxy or a private tunnel. Keep the token and `.env` private.

On the main machine, copy `nodes.example.json` to `nodes.json`, set the worker's HTTPS URL and the name of the environment variable containing its token. Set `NODES_CONFIG=nodes.json` and that token variable in `.env`. Implementation steps go to the first healthy node with a free slot and enough free memory. Set `NODE_MIN_FREE_MB` to change the memory threshold. Other generation stays local. A dispatched request is not automatically retried on another node because the first worker may have accepted it.

Worker and app provider accounts, CLI permissions and network security are your responsibility. The worker accepts prompts and executes its configured provider, so restrict access to trusted clients.

## Safety and verification gates

Two standalone command-line checks ship with the pipeline so coding agents cannot report false completions or run destructive shell commands:

- **Output readback gate (`result-gate`)**: verifies every claimed file exists inside the workspace, is non-empty, and passes `node --check` (for JS/MJS/CJS) or JSON parsing before a step is marked complete.
  ```sh
  npm run result-gate -- --selftest
  npm run result-gate -- --files server/engine.js,package.json
  npm run result-gate -- --text "Updated server/engine.js and tests/engine.test.js"
  ```
- **Pre-flight shell vetoes (`steward-hook`)**: fails closed on destructive commands (`rm -rf /`, forced git pushes, direct pushes to `main` or `master`, blanket Node process kills, and reading `.env` or `config/auth/` secret files) and generates a token-capped git context summary for agent hooks.
  ```sh
  npm run steward-hook -- --selftest
  npm run steward-hook -- pre-tool '{"command":"git push origin main --force"}'
  ```

Both gates are also available on the local server at `POST /api/gates/result` and `POST /api/gates/pre-tool`.

## Tests

```sh
npm test
```

MIT license.

## Interactive prototype, screenshots & visual flow

Try the live browser prototype (zero setup, runs in your browser): [builder.mohammed-km.in](https://builder.mohammed-km.in)

![Desktop preview](docs/screenshot-desktop.png)

```mermaid
flowchart LR
  A[Raw Idea] --> B[Written Spec]
  B --> C[Human Approval Gate]
  C --> D[Local Coding CLI / Multi-Provider Failover / Cloud Worker]
  D --> E[Verification Checklist & Shipped Build]
```

## Interconnections with sibling Digital Brain tools

Each open-source repository runs independently on your machine, and wires cleanly into sibling tools when you want a connected workflow:

- **[Input Engine](https://github.com/mohd-km/input-engine)** ([demo](https://input.mohammed-km.in)): Shares the Option A routing UX (`Auto` + opt-in `Fast`/`Think` & `Cloud`/`PC`), per-project `scopeKey` (`build:project:<id>`) chat isolation, in-flight `Stop` hook, and custom confirmation modals.
- **[Personal Agent Memory Hub](https://github.com/mohd-km/memory-hub)** ([demo](https://hub.mohammed-km.in)): Point both apps' `LOCAL_HUB_DIR` at the same folder to share the Local Hub task board, quick-task routing, and Idea Recommendation Engine across Memory, Build, and Research.
- **[Deep Research Report Desk](https://github.com/mohd-km/research-desk)** ([demo](https://desk.mohammed-km.in)): Promote completed research briefs directly into Build Pipeline project specs via shared `LOCAL_HUB_DIR` routing or attached Markdown reports.
- **[Multi-Node Agent Engine](https://github.com/mohd-km/agent-engine)** ([demo](https://engine.mohammed-km.in)): Supplies multi-provider CLI failover, quota-aware routing, and optional cloud/PC worker dispatch (`nodes.json`) for heavy build steps.

Start with the full system map: **[Digital Brain Architecture (brain.mohammed-km.in)](https://brain.mohammed-km.in)**

Think of the Digital Brain as the **DNA of your information**: a portable Markdown folder of memory, rules, and project context synced across your local PC and optional cloud servers, orchestrated by your coding agents (Claude Code, Codex, Gemini, Antigravity). Every repository below installs standalone on your PC in two minutes, and connects cleanly around a shared Digital Brain folder:

| Component | What it does in the system | Interactive Prototype | Open-Source Repo |
|---|---|---|---|
| **Digital Brain Architecture** | Core portable Markdown memory, routing, and dual-platform architecture | [brain.mohammed-km.in](https://brain.mohammed-km.in) | System architecture |
| **Multi-Node Agent Engine** | Routes work across local CLIs, API failover, and PC + cloud compute nodes | [engine.mohammed-km.in](https://engine.mohammed-km.in) | [mohd-km/agent-engine](https://github.com/mohd-km/agent-engine) |
| **Personal Agent Memory Hub** | Daily one-page hub for tasks, 5-type inline approvals, and multi-agent job tracking | [hub.mohammed-km.in](https://hub.mohammed-km.in) | [mohd-km/memory-hub](https://github.com/mohd-km/memory-hub) |
| **Deep Research Report Desk** | Report-first research workspace with inline SVG charts to ingest new ideas into your brain | [desk.mohammed-km.in](https://desk.mohammed-km.in) | [mohd-km/research-desk](https://github.com/mohd-km/research-desk) |
| **Software Build Pipeline** **(this repo)** | Staged Idea -> Spec -> Approve -> Build -> Verify cockpit for software projects | [builder.mohammed-km.in](https://builder.mohammed-km.in) | [mohd-km/build-pipeline](https://github.com/mohd-km/build-pipeline) |
| **Personal Network and People Graph** | Human-first personal CRM for circles, warm intro paths, meeting prep, and opportunities | [people.mohammed-km.in](https://people.mohammed-km.in) | [mohd-km/people-network](https://github.com/mohd-km/people-network) |
| **Telegram Agent Control Desk** | Mobile chat front door with allowlist auth, inline Approve/Decline buttons, and briefings | [telegram.mohammed-km.in](https://telegram.mohammed-km.in) | [mohd-km/telegram-agent](https://github.com/mohd-km/telegram-agent) |
| **Call Agent (Voice Agent Bridge)** | Three-lane PSTN phone assistant with owner, guest, and outbound lanes plus unified call + WhatsApp contact memory | [call.mohammed-km.in](https://call.mohammed-km.in) | [mohd-km/voice-agent-bridge](https://github.com/mohd-km/voice-agent-bridge) |
| **Live Voice Assistant** | Direct browser-to-ElevenLabs WebRTC orb with standing token pool prefetch, hardware AEC barge-in, and warm workers | [talk.mohammed-km.in](https://talk.mohammed-km.in) | [mohd-km/live-voice-assistant](https://github.com/mohd-km/live-voice-assistant) |

## Local Hub, Ideas and callbacks

Open **Local Hub** to add and track short tasks. The destination app can move a
task between Waiting, Queued, Running and Failed, or mark it Done, or open its title in
that app's draft form. Opening a draft leaves submission to you. Choose a
destination explicitly or let Auto route by the task's verbs. Mixed or
unmatched tasks go to Memory when sharing is enabled.

The app keeps its own board by default. To share the board between compatible
local apps, create a directory for your user and point each app's
`LOCAL_HUB_DIR` at the same absolute path. Only task titles, routing fields,
statuses and callback request records are shared. Existing app workflows keep
their own storage and can run independently.

The **Ideas** lightbulb opens a batch of up to five suggestions. Select one to
fill the input, dismiss it to replenish the tray, or ask for five more. The local feed uses a finite catalog and
remembers issued suggestions across restarts and filters similar suggestions against the app’s current work. Split lines with Shift+Enter.
On a desktop keyboard, Enter submits. Ctrl+Enter or Command+Enter also submits.
Draft text stays in the browser tab until submission.

On a POSIX host, setting `LOCAL_HUB_DIR` exposes **Call me**. A click stores an
explicit request for the local callback worker. Its app context contains only
the app name, surface and optional record ID. The worker's separate adapter
handles the user's designated destination. Repeat clicks for the same context
return its existing status across restarts. Keep the callback records intact
and use a local filesystem that supports hard links and directory fsync. In
demo mode, this button only records a simulated request.
