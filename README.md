# Software Build Pipeline

Turn a rough idea into a specification, approve the plan and verify the build step by step.

The standalone edition grew out of the build workflow in the [Digital Brain project](https://brain.mohammed-km.in).

[Try the demo](https://builder.mohammed-km.in) · [Mohammed KM Projects](https://www.mohammed-km.in/projects)

## Try the demo

```sh
npm install
npm run build
npm run demo
```

Open the local address printed in the terminal. Demo mode uses fictional projects and simulated outputs. It needs no provider account.

In Projects, use **New Project** to talk through an idea or open a project and use **Update Project** to discuss a change. **History** opens that input’s conversation. Use **Reply** on any message to quote it and continue its thread. Sending without a quote starts a fresh thread.

The trash icon clears only the open history after a second tap. Projects, plans, and build steps stay saved. Chat helps you draft ideas and changes. Use the project controls to create a project or advance its stage. Outside demo mode, chat uses a configured API provider or Ollama.

In **Hub**, use **Collapse all** to hide the queue rows while keeping the status counts in view. **Expand all** brings the rows back. Click any step's project badge to jump straight to that project, or use **Ask** on a step row to open the in-app project composer with step context pre-filled. On a phone, swipe left or right across the workspace to switch between **Projects** and **Hub**.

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

## Part of the Digital Brain Architecture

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
| **AI Voice Desk Bridge** | Real-time phone front door with strict Owner vs. Guest lanes and mid-call tool calling | [voice.mohammed-km.in](https://voice.mohammed-km.in) | [mohd-km/voice-agent-bridge](https://github.com/mohd-km/voice-agent-bridge) |
