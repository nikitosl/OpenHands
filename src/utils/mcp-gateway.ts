export type McpGatewayStatus =
  | "connected"
  | "expired"
  | "login_required"
  | "unreachable"
  | "running"
  | "not_starting";

/** Service servers run as local processes inside each agent: no login. */
export const isMcpServiceStatus = (status: McpGatewayStatus) =>
  status === "running" || status === "not_starting";

export interface McpGatewayServer {
  name: string;
  status: McpGatewayStatus;
}

const STATUSES: McpGatewayStatus[] = [
  "connected",
  "expired",
  "login_required",
  "unreachable",
  "running",
  "not_starting",
];

// Shared by both scripts: the cross-agent MCP gateway is declared in the
// harness's common Rulesync manifests. Tool-specific sections are deliberately
// ignored. Remote servers sit behind mcp-remote, whose OAuth tokens live in
// `~/.mcp-auth/mcp-remote-v1/<md5(url)>_tokens.json` and are shared by every
// agent on the machine.
const SERVER_HELPERS = String.raw`
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
};
const harnessRoot = process.env.AGENTIC_HARNESS_DIR ||
  join(homedir(), "Documents", "programs", "agentic-harness");
const sharedServers = readJson(join(harnessRoot, ".rulesync", "mcp.json"))
  ?.mcpServers ?? {};
const localServers = readJson(join(harnessRoot, ".rulesync-local", "mcp.json"))
  ?.mcpServers ?? {};
const servers = { ...sharedServers, ...localServers };
const remoteOf = (server) => {
  const args = Array.isArray(server?.args) ? server.args : [];
  const index = args.findIndex((arg) => /^mcp-remote(@|$)/.test(arg));
  if (index === -1) return null;
  const rest = args.slice(index + 1);
  const url = rest.find((arg) => /^https?:\/\//.test(arg));
  return url ? { pkg: args[index], rest, url } : null;
};
`;

// Runs on the local Agent Server. Prints one JSON line per server with its
// name and status only: tokens stay inside the script, and every failure
// reduces to a status. Tokens are never refreshed here because rotating them
// would invalidate the ones mcp-remote holds. A service server (any other
// stdio server) is started on its own, asked to `initialize` and stopped:
// that answers whether it starts, with no tool call and so no side effects.
const STATUS_SCRIPT = String.raw`
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
const TIMEOUT_MS = 8000;
const SERVICE_TIMEOUT_MS = 15000;
const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "agent-canvas", version: "1" },
  },
};
const probeService = (server) =>
  new Promise((resolve) => {
    let child;
    let settled = false;
    const finish = (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
      resolve(status);
    };
    const timer = setTimeout(() => finish("not_starting"), SERVICE_TIMEOUT_MS);
    try {
      child = spawn(server.command, server.args ?? [], {
        detached: true,
        stdio: ["pipe", "pipe", "ignore"],
      });
    } catch {
      finish("not_starting");
      return;
    }
    child.on("error", () => finish("not_starting"));
    child.on("exit", () => finish("not_starting"));
    child.stdin.on("error", () => {});
    createInterface({ input: child.stdout }).on("line", (line) => {
      try {
        if (JSON.parse(line).id === 1) finish("running");
      } catch {}
    });
    child.stdin.write(JSON.stringify(initialize) + "\n");
  });
const statusOf = async (server) => {
  const remote = remoteOf(server);
  if (!remote) {
    return typeof server?.command === "string"
      ? probeService(server)
      : "not_starting";
  }
  const hash = createHash("md5").update(remote.url).digest("hex");
  const tokens = readJson(
    join(homedir(), ".mcp-auth", "mcp-remote-v1", hash + "_tokens.json"),
  );
  if (!tokens?.access_token) return "login_required";
  try {
    const response = await fetch(remote.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: "Bearer " + tokens.access_token,
      },
      body: JSON.stringify(initialize),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await response.body?.cancel();
    if (response.ok) return "connected";
    if (response.status === 401 || response.status === 403) {
      return tokens.refresh_token ? "expired" : "login_required";
    }
    return "unreachable";
  } catch {
    return "unreachable";
  }
};
const results = await Promise.all(
  Object.entries(servers).map(async ([name, server]) => ({
    name,
    status: await statusOf(server),
  })),
);
for (const result of results) console.log(JSON.stringify(result));
`;

const nodeCommand = (script: string) =>
  [
    "NODE_USE_ENV_PROXY=1 node --no-warnings --input-type=module <<'OH_MCP_GATEWAY'",
    script.trim(),
    "OH_MCP_GATEWAY",
  ].join("\n");

export const MCP_GATEWAY_STATUS_COMMAND = nodeCommand(
  `${SERVER_HELPERS}\n${STATUS_SCRIPT}`,
);

/**
 * Start mcp-remote's own login for one server in the background: it opens
 * the browser for OAuth and stores the shared tokens. Prints `started`, or
 * `unknown` for a server that is not behind mcp-remote.
 */
export const buildMcpGatewayReconnectCommand = (name: string) =>
  nodeCommand(String.raw`
import { spawn } from "node:child_process";
${SERVER_HELPERS}
const name = ${JSON.stringify(name)};
const remote = Object.hasOwn(servers, name) ? remoteOf(servers[name]) : null;
if (remote) {
  spawn("npx", ["-y", "-p", remote.pkg, "mcp-remote-client", ...remote.rest], {
    detached: true,
    stdio: "ignore",
  }).unref();
}
console.log(remote ? "started" : "unknown");
`);

export const parseMcpGatewayStatus = (stdout: string): McpGatewayServer[] =>
  stdout.split("\n").flatMap((line) => {
    try {
      const value = JSON.parse(line) as Partial<McpGatewayServer>;
      return typeof value.name === "string" &&
        STATUSES.includes(value.status as McpGatewayStatus)
        ? [{ name: value.name, status: value.status as McpGatewayStatus }]
        : [];
    } catch {
      return [];
    }
  });
