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
  mkdirSync(bin);
  writeFileSync(
    join(home, ".claude.json"),
    JSON.stringify({
      mcpServers: {
        local: { type: "stdio", command: "python", args: ["server.py"] },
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
  return { home, bin };
}

function run(command: string, home: string, bin: string) {
  return execFileSync("bash", ["-c", command], {
    encoding: "utf8",
    env: {
      HOME: home,
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
    },
    timeout: 30_000,
  });
}

describe("MCP_GATEWAY_STATUS_COMMAND", () => {
  it("reports each configured server without printing credentials", () => {
    const { home, bin } = makeHome();

    const stdout = run(MCP_GATEWAY_STATUS_COMMAND, home, bin);

    expect(stdout).not.toContain(FAKE_TOKEN);
    expect(stdout).not.toContain("127.0.0.1");
    expect(parseMcpGatewayStatus(stdout)).toEqual([
      { name: "local", status: "local" },
      { name: "with-token", status: "unreachable" },
      { name: "no-token", status: "login_required" },
    ]);
  });

  it("reports nothing when the agent config is missing", () => {
    const home = mkdtempSync(join(tmpdir(), "mcp-gateway-empty-"));

    expect(
      parseMcpGatewayStatus(run(MCP_GATEWAY_STATUS_COMMAND, home, home)),
    ).toEqual([]);
  });
});

describe("buildMcpGatewayReconnectCommand", () => {
  it("starts the mcp-remote login for that server with its own arguments", async () => {
    const { home, bin } = makeHome();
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
    const { home, bin } = makeHome();

    expect(
      run(buildMcpGatewayReconnectCommand("local"), home, bin).trim(),
    ).toBe("unknown");
    expect(
      run(
        buildMcpGatewayReconnectCommand("x'; touch pwned; '"),
        home,
        bin,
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
