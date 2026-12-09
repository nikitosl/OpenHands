# Agentic Harness UI

Agentic Harness UI is a local control center for ACP-compatible coding agents.
It connects to a local Agent Server and provides conversations, projects,
automations, skills, MCP configuration, Canvas extensions, and a workspace
backlog in one interface.

## Requirements

- macOS
- Node.js 24 or newer
- `uv` for launching the Python Agent Server and automation service

## Development

```bash
npm ci
npm run dev
```

The development launcher starts the local Agent Server, automation service, and
frontend. Runtime versions and ports are configured in `config/defaults.json`.

Useful alternatives:

```bash
npm run dev:frontend
npm run dev:static
npm run dev:minimal
```

## Checks

```bash
npm run typecheck
npm run lint
npm run build
```

Run focused Vitest files while developing. The complete suite is available with
`npm test`.

## CLI package

After building, start the packaged stack with:

```bash
npx agentic-harness-ui
```

Use `npx agentic-harness-ui --help` for launcher options.

## Repository boundaries

- This repository owns the browser UI and local-stack launchers.
- `agentic-harness-llm-adapter` owns the Agent Server and ACP adapter runtime.
- The TypeScript client remains the browser transport for the Agent Server API.
- The automation service owns schedules, webhooks, run history, and dispatch.

See [AGENTS.md](./AGENTS.md) for contributor workflow and verification rules.
