<a name="readme-top"></a>

<div align="center">
  <img src="https://assets.openhands.dev/logo-whitebackground.png" alt="OpenHands logo" width="340">
  <h1 align="center" style="border-bottom: none">Agent Canvas</h1>
  <p align="center">
    <strong>The self-hosted developer control center for coding agents and automations.</strong>
  </p>
  <p align="center">
    Run OpenHands, Claude Code, Codex, Gemini, Pi, OpenCode, or any ACP-compatible agent across local, remote, and cloud backends.
  </p>
</div>
<div align="center">
  <a href="https://docs.openhands.dev/openhands/usage/agent-canvas/backends"><img src="https://img.shields.io/badge/Documentation-000?logo=googledocs&logoColor=FFE165&style=for-the-badge" alt="Documentation"></a>
  <a href="https://go.openhands.dev/slack"><img src="https://img.shields.io/badge/Slack-Join%20the%20community-611f69?logo=slack&logoColor=white&style=for-the-badge" alt="Join us on Slack"></a>
</div>
<div align="center">
  <a href="#community-fork-workspace-backlog">Fork changes</a> |
  <a href="./docs/README.md">Docs</a> |
  <a href="./docs/SELF_HOSTING.md">Self-Hosting</a> |
  <a href="https://docs.openhands.dev/openhands/usage/agent-canvas/acp-agents">ACP Agents</a> |
  <a href="https://docs.openhands.dev/openhands/usage/agent-canvas/prebuilt-automations">Automations</a> |
  <a href="https://go.openhands.dev/slack">Slack</a>
</div>
<p align="center">
  <img src="https://assets.openhands.dev/screenshot/automation-preview.png" alt="Agent Canvas automation preview" width="100%">
</p>
<hr>

## Community fork: workspace backlog

> [!IMPORTANT]
> This is the [`nikitosl/OpenHands` community
> fork](https://github.com/nikitosl/OpenHands) of
> [`OpenHands/OpenHands`](https://github.com/OpenHands/OpenHands). It is not an
> official OpenHands release. The fork-only features require running its `main`
> branch from source.

This fork is the Canvas component of the
[`nikitosl/agentic-harness`](https://github.com/nikitosl/agentic-harness)
multi-repository distribution. Its compatibility manifest links the tested
harness and optional
[`openhands-telegram`](https://github.com/nikitosl/openhands-telegram) bridge.

This fork adds a workspace backlog to Agent Canvas so a user can capture work,
send it to an agent, and follow its progress without leaving the conversation.
It also shows Claude and Codex subscription limits, answers Claude Code and
Codex questions in a form card, and makes conversation archiving a one-click
action.

### Changes from upstream

- **Workspace backlog in the conversation header.** Open the **Backlog** drawer
  for the active workspace, add tasks, inspect their details, or delete them.
- **Send work to an agent.** Start a new conversation for an item or send it to
  the current conversation. The item stays in the backlog and records every
  conversation that worked on it.
- **Agent-owned stages.** Items move through `backlog`, `developing`, `mr`,
  `deploying`, `testing`, and `done`. Canvas shows the current stage and its
  history, while the agent—not the UI—updates progress.
- **Links and artifacts.** Item details show related merge requests, pipelines,
  deploys, URLs, and workspace files recorded by the agent.
- **Workspace-local, reviewable storage.** The backlog is a JSON array at
  `.agent/backlog.json` in the selected working directory. Canvas preserves
  fields it does not recognize and re-reads the file before every write, so the
  agent, the user, and source control can safely share it.
- **Context tab.** Plan, Backlog, Run & safety, MCP servers, instructions,
  and subscription limits live on one **Context** tab next to **Files** and
  **Terminal**. Click it to open the panel and click it again to close it, as
  with any other tab. The header has no separate buttons to hide the
  conversation list or the Context panel.
- **Subscription limits.** The context popover under the chat input shows the
  Claude and Codex subscription windows: how much is used and when each resets.
- **Agent questions in a form card.** Claude Code's `AskUserQuestion` and
  Codex's `request_user_input` arrive as a card with options and a free-text
  answer. Option previews, such as a Definition of Done or a mockup, appear as
  text above the question and stay after the answer. The Agent Server must run
  with the `acp_questions` experimental feature.
- **Immediate conversation archive.** Selecting **Archive** archives and
  unpins the conversation immediately, without an extra confirmation dialog.
  Deletion still keeps its existing confirmation flow.

### Install and run this fork

**Prerequisites:** Node.js 24 or later, npm 11.12.1, and `uv`.

> [!WARNING]
> Agent question cards need a `respondToElicitation` method that
> `@openhands/typescript-client` has not released yet. Until it ships,
> `package.json` points the client at a local OpenHands Software Agent SDK
> checkout in `../software-agent-sdk` with that change, and `npm ci` fails
> without it.

```sh
git clone https://github.com/nikitosl/OpenHands.git
cd OpenHands
npm ci
npm run dev
```

When startup prints `Main UI: http://localhost:8000/`, open
[http://localhost:8000](http://localhost:8000). Configure an agent and working
directory as in the regular Agent Canvas first-time setup. Open a conversation,
select **Backlog** in its header, add an item, then choose **Send here** or
**Start new conversation**. The agent receives instructions to keep that
item's stage, history, links, and artifacts current in `.agent/backlog.json`.

To update an existing checkout:

```sh
git switch main
git pull --ff-only origin main
npm ci
```

### Working on this fork

- **One branch.** `main` holds every fork change and is the branch to build and
  run. Start each change from it on a short-lived branch and merge it back
  through a pull request in `nikitosl/OpenHands`; delete the branch afterwards.
- **Upstream is read-only.** Never push to `OpenHands/OpenHands` or open pull
  requests or issues there. In a fork `gh` targets the parent repository by
  default, so pass `-R nikitosl/OpenHands`.
- **No upstream merges.** The fork no longer takes changes from
  `OpenHands/OpenHands`; port a specific upstream fix by hand when needed.

OpenHands Agent Canvas turns your coding agents into a self-hosted, always-on engineering team. It's a developer control center for starting conversations and automating everyday tasks — like generating reports that publish to Slack or automatically decomposing GitHub issues into tasks.

It runs locally on your machine by default, but can connect to multiple “agent backends”, e.g. running agents in Docker containers, on VMs, or within your company infrastructure. You can optionally choose to run agents on OpenHands Cloud or OpenHands Enterprise infrastructure.

Agent Canvas runs the open source OpenHands agent out-of-the-box, but can use third-party agents such as Claude Code, Codex, Gemini CLI, Pi, and OpenCode.

|                                                                                                                      |                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [**Self-host your way**](https://docs.openhands.dev/openhands/usage/agent-canvas/backend-setup/vm)                   | Run agents locally, in Docker, on VMs, or anywhere you can run an agent server backend                                                   |
| [**Switch between different backends**](https://docs.openhands.dev/openhands/usage/agent-canvas/backends)            | Switch between local, remote, and cloud agents without losing focus                                                                      |
| [**Create automations**](https://docs.openhands.dev/openhands/usage/agent-canvas/prebuilt-automations)               | Create automations and workflows that integrate with Slack, GitHub, Linear, and more. Run on a schedule or in response to webhook events |
| [**Integrate with the tools you use**](https://docs.openhands.dev/openhands/usage/agent-canvas/prebuilt-automations) | Connect your automations with third-party services like Slack, GitHub, Notion, and more to automate workflows                            |
| [**Bring your own model**](https://docs.openhands.dev/openhands/usage/settings/llm-settings#llm-profiles)            | Use with any LLM                                                                                                                         |
| [**Use with any agent**](https://docs.openhands.dev/openhands/usage/agent-canvas/acp-agents)                         | Use with OpenHands, Claude Code, Codex, Gemini, Pi, OpenCode, or any agent with Agent-Client Protocol (ACP).                             |

If you have questions or feedback, please open a GitHub issue or join the [#proj-agent-canvas channel in Slack](https://openhands.dev/joinslack).

## Network access

Local (`npm run dev`) listeners bind **loopback only** (`127.0.0.1`) so the auto-injected session key is not reachable from other machines on the network. To listen on all interfaces, pass `--host 0.0.0.0` (or set `OH_BIND_HOST`); the session key is then **not** injected and the UI uses the same API-key entry screen as `--public`. A loopback listener answers only to loopback `Host` and `Origin` names (DNS-rebinding protection); to reach it through ngrok or a reverse proxy that forwards its public hostname, list that hostname in `OH_ALLOWED_HOSTS` (comma-separated, e.g. `OH_ALLOWED_HOSTS=abc.ngrok.app`).

# Architecture

Agent Canvas is powered by the [OpenHands Agent Server](https://github.com/OpenHands/software-agent-sdk/tree/main/openhands-agent-server/openhands/agent_server), a REST API for running multiple agents on a single machine. Each Agent Server runs on a single host/port; the Agent Canvas can connect to multiple Agent Servers and easily flip between them.

You can run an Agent Server anywhere:

- Directly on your laptop (be careful!)
- On a dedicated machine like a Mac Mini
- On a virtual machine in the cloud
- Inside OpenHands Cloud (our commercial offering)

The Agent Server is often paired with an [Automation Server](https://github.com/OpenHands/automation), which lets you set up agents that run on a schedule or in response to events.

<img width="1456" height="1258" alt="image" src="https://github.com/user-attachments/assets/cb6de6f5-ac30-4d04-a76a-b5c259f0c163" />

### Repository boundaries

Agent Canvas is part of a multi-repository OpenHands system. Changes should go to the repository that owns the behavior:

| Repository                                                                        | Responsibility                                                                                            |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`OpenHands/OpenHands`](https://github.com/OpenHands/OpenHands)                   | Agent Canvas frontend, user-facing control center, backend selection, and local-stack orchestration.      |
| [`OpenHands/software-agent-sdk`](https://github.com/OpenHands/software-agent-sdk) | Python SDK, Agent Server, agents, tools, conversations, workspaces, events, and the canonical server API. |
| [`OpenHands/typescript-client`](https://github.com/OpenHands/typescript-client)   | Browser-compatible TypeScript client for the Agent Server API.                                            |
| [`OpenHands/automation`](https://github.com/OpenHands/automation)                 | Automation definitions, scheduling, webhooks, run history, and dispatching.                               |

The Agent Server API is implemented by the SDK and consumed through the TypeScript client by Agent Canvas. The automation service decides when work runs and dispatches conversations to the Agent Server/SDK, which decides what runs. See [`AGENTS.md`](./AGENTS.md) for contributor-specific boundaries and the required custom code-review guide.

## More documentation

- [Documentation index](./docs/README.md)
- [Architecture overview](./docs/architecture.md)
- [Development guide](./docs/DEVELOPMENT.md), including [embedding Canvas components in a host app](./docs/DEVELOPMENT.md#css-isolation-and-host-app-customization) (load `@openhands/agent-canvas/styles.css` once next to the component imports)
- [Self-hosting guide](./docs/SELF_HOSTING.md)
