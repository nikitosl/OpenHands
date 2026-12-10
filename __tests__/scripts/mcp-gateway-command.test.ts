import { execFileSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMcpGatewayReconnectCommand,
  MCP_GATEWAY_STATUS_COMMAND,
  parseMcpGatewayStatus,
} from "#/utils/mcp-gateway";

// Fake credential assembled at runtime; the command must never echo it.
const FAKE_TOKEN = ["fake", "mcp", "token", "z".repeat(32)].join("-");
// A closed local port: every request fails fast without leaving the host.
const CLOSED_URL = "http://127.0.0.1:9/mcp";
const NO_TOKEN_URL = "http://127.0.0.1:9/other";

function makeHome() {
  const home = mkdtempSync(join(tmpdir(), "mcp-gateway-home-"));
  const bin = join(home, "bin");
  const harness = join(home, "harness");
  mkdirSync(bin);
  mkdirSync(join(harness, ".rulesync-local"), { recursive: true });
  // Answers `initialize` like a real stdio MCP server, then stays up.
  const fakeServer = join(bin, "fake-mcp.mjs");
  writeFileSync(
    fakeServer,
    `import readline from "node:readline";
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  const { id } = JSON.parse(line);
  console.log(JSON.stringify({ jsonrpc: "2.0", id, result: {} }));
});
setInterval(() => {}, 1000);
`,
  );
  writeFileSync(
    join(harness, ".rulesync-local", "mcp.json"),
    JSON.stringify({
      mcpServers: {
        local: { type: "stdio", command: "node", args: [fakeServer] },
        broken: { type: "stdio", command: "false" },
        "with-token": {
          type: "stdio",
          command: "npx",
          args: [
            "-y",
            "mcp-remote@0.17.4",
            CLOSED_URL,
            "8080",
            "--callback-path",
            "/callback",
          ],
        },
        "no-token": {
          type: "stdio",
          command: "npx",
          args: ["-y", "mcp-remote@0.17.4", NO_TOKEN_URL],
        },
      },
    }),
  );
  const auth = join(home, ".mcp-auth", "mcp-remote-v1");
  mkdirSync(auth, { recursive: true });
  const hash = createHash("md5").update(CLOSED_URL).digest("hex");
  writeFileSync(
    join(auth, `${hash}_tokens.json`),
    JSON.stringify({ access_token: FAKE_TOKEN }),
  );
  return { home, bin, harness };
}

function makeGatewayHome() {
  const home = mkdtempSync(join(tmpdir(), "mcp-gateway-manifest-"));
  const harness = join(home, "harness");
  mkdirSync(join(harness, ".rulesync"), { recursive: true });
  mkdirSync(join(harness, ".rulesync-local"), { recursive: true });
  writeFileSync(
    join(harness, ".rulesync", "mcp.json"),
    JSON.stringify({
      mcpServers: {
        public: {
          type: "stdio",
          command: "npx",
          args: ["-y", "mcp-remote@0.17.4", NO_TOKEN_URL],
        },
      },
      codexcli: {
        mcpServers: {
          "codex-only": { type: "stdio", command: "local-command" },
        },
      },
    }),
  );
  writeFileSync(
    join(harness, ".rulesync-local", "mcp.json"),
    JSON.stringify({
      mcpServers: {
        private: {
          type: "stdio",
          command: "npx",
          args: ["-y", "mcp-remote@0.17.4", CLOSED_URL],
        },
      },
    }),
  );
  return { home, harness };
}

function run(command: string, home: string, bin: string, harness: string) {
  return execFileSync("bash", ["-c", command], {
    encoding: "utf8",
    env: {
      HOME: home,
      AGENTIC_HARNESS_DIR: harness,
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
    },
    timeout: 30_000,
  });
}

function runGateway(command: string, home: string, harness: string) {
  return execFileSync("bash", ["-c", command], {
    encoding: "utf8",
    env: {
      HOME: home,
      AGENTIC_HARNESS_DIR: harness,
      PATH: `${dirname(process.execPath)}:/usr/bin:/bin`,
    },
    timeout: 30_000,
  });
}

describe("MCP_GATEWAY_STATUS_COMMAND", () => {
  it("reads only the shared gateway manifests, independent of agent configs", () => {
    const { home, harness } = makeGatewayHome();
    writeFileSync(
      join(home, ".claude.json"),
      JSON.stringify({
        mcpServers: {
          "claude-only": { type: "stdio", command: "local-command" },
        },
      }),
    );

    const stdout = runGateway(MCP_GATEWAY_STATUS_COMMAND, home, harness);

    expect(parseMcpGatewayStatus(stdout)).toEqual([
      { name: "public", status: "login_required" },
      { name: "private", status: "login_required" },
    ]);
    expect(stdout).not.toContain("codex-only");
    expect(stdout).not.toContain("claude-only");
  });

  it("reports each configured server without printing credentials", () => {
    const { home, bin, harness } = makeHome();

    const stdout = run(MCP_GATEWAY_STATUS_COMMAND, home, bin, harness);

    expect(stdout).not.toContain(FAKE_TOKEN);
    expect(stdout).not.toContain("127.0.0.1");
    expect(parseMcpGatewayStatus(stdout)).toEqual([
      { name: "local", status: "running" },
      { name: "broken", status: "not_starting" },
      { name: "with-token", status: "unreachable" },
      { name: "no-token", status: "login_required" },
    ]);
  });

  it("reports nothing when the agent config is missing", () => {
    const home = mkdtempSync(join(tmpdir(), "mcp-gateway-empty-"));

    expect(
      parseMcpGatewayStatus(
        run(MCP_GATEWAY_STATUS_COMMAND, home, home, join(home, "harness")),
      ),
    ).toEqual([]);
  });
});

describe("buildMcpGatewayReconnectCommand", () => {
  it("reconnects a server from the shared gateway manifest", async () => {
    const { home, harness } = makeGatewayHome();
    const bin = join(home, "bin");
    mkdirSync(bin);
    const argsFile = join(home, "npx-args");
    writeFileSync(
      join(bin, "npx"),
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\n`,
    );
    chmodSync(join(bin, "npx"), 0o755);

    execFileSync("bash", ["-c", buildMcpGatewayReconnectCommand("private")], {
      encoding: "utf8",
      env: {
        HOME: home,
        AGENTIC_HARNESS_DIR: harness,
        PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
      },
      timeout: 30_000,
    });

    for (let i = 0; i < 50 && !existsSync(argsFile); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(readFileSync(argsFile, "utf8")).toContain(CLOSED_URL);
  });

  it("starts the mcp-remote login for that server with its own arguments", async () => {
    const { home, bin, harness } = makeHome();
    const argsFile = join(home, "npx-args");
    writeFileSync(
      join(bin, "npx"),
      `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\n`,
    );
    chmodSync(join(bin, "npx"), 0o755);

    const stdout = run(
      buildMcpGatewayReconnectCommand("with-token"),
      home,
      bin,
      harness,
    );

    expect(stdout.trim()).toBe("started");
    for (let i = 0; i < 50 && !existsSync(argsFile); i += 1) {
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
    }
    expect(readFileSync(argsFile, "utf8").trim().split("\n")).toEqual([
      "-y",
      "-p",
      "mcp-remote@0.17.4",
      "mcp-remote-client",
      CLOSED_URL,
      "8080",
      "--callback-path",
      "/callback",
    ]);
  });

  it("refuses servers that are not behind mcp-remote", () => {
    const { home, bin, harness } = makeHome();

    expect(
      run(buildMcpGatewayReconnectCommand("local"), home, bin, harness).trim(),
    ).toBe("unknown");
    expect(
      run(
        buildMcpGatewayReconnectCommand("x'; touch pwned; '"),
        home,
        bin,
        harness,
      ).trim(),
    ).toBe("unknown");
    expect(existsSync(join(home, "pwned"))).toBe(false);
  });
});

describe("parseMcpGatewayStatus", () => {
  it("drops malformed lines and unknown statuses", () => {
    expect(
      parseMcpGatewayStatus(
        'noise\n{"name":"a","status":"connected"}\n{"name":"b","status":"weird"}\n',
      ),
    ).toEqual([{ name: "a", status: "connected" }]);
  });
});
