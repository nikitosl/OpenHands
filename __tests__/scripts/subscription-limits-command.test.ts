import { spawn, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  parseSubscriptionLimits,
  SUBSCRIPTION_LIMITS_COMMAND,
} from "#/utils/subscription-limits";

// Fake credentials assembled at runtime; the command must never echo them.
const FAKE_CLAUDE_TOKEN = ["sk", "ant", "oat01", "x".repeat(40)].join("-");
const FAKE_CODEX_TOKEN = ["fake", "codex", "token", "y".repeat(40)].join("-");
const FAKE_BIFROST_KEY = ["sk", "bf", "z".repeat(36)].join("-");
// JSONC stripping must leave commas, braces and slashes inside strings alone.
const FAKE_LITERAL_KEY = ["sk", "bf", "q,}//w/*e*/", "r".repeat(20)].join("-");
const SECRETS = [
  FAKE_CLAUDE_TOKEN,
  FAKE_CODEX_TOKEN,
  FAKE_BIFROST_KEY,
  FAKE_LITERAL_KEY,
];

function runCommand(
  setup: (home: string, bin: string) => void,
  env: Record<string, string> = {},
) {
  const home = mkdtempSync(join(tmpdir(), "limits-home-"));
  const bin = join(home, "bin");
  mkdirSync(bin);
  setup(home, bin);
  const result = spawnSync("bash", ["-c", SUBSCRIPTION_LIMITS_COMMAND], {
    encoding: "utf8",
    env: {
      HOME: home,
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
      // A closed local port: every request fails fast without leaving the host.
      HTTPS_PROXY: "http://127.0.0.1:9",
      HTTP_PROXY: "http://127.0.0.1:9",
      ...env,
    },
    timeout: 30_000,
  });
  for (const secret of SECRETS) {
    expect(result.stdout).not.toContain(secret);
    expect(result.stderr).not.toContain(secret);
  }
  return result.stdout;
}

function writeFakeSecurity(bin: string, secret: string) {
  const path = join(bin, "security");
  const value = Buffer.from(`\u0007"claudeAiOauth":${secret}}`).toString("hex");
  writeFileSync(path, `#!/bin/sh\necho ${value}\n`);
  chmodSync(path, 0o755);
}

function writeOpencodeConfig(
  home: string,
  baseURL: string,
  apiKey = "{env:TEST_BIFROST_VK}",
) {
  const dir = join(home, ".config", "opencode");
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "opencode.jsonc"),
    `{
  // Bifrost gateway
  "provider": {
    "bifrost": {
      "options": { "baseURL": "${baseURL}/v1", "apiKey": ${JSON.stringify(apiKey)} },
    },
  },
  "model": "bifrost/vllm/qwen4-35b-a3b",
}`,
  );
}

// Serves a fixed Bifrost quota answer from a separate process, because the
// command under test blocks this one.
const servers: ReturnType<typeof spawn>[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.kill()));

function startQuotaServer(
  quota: unknown,
  key = FAKE_BIFROST_KEY,
): Promise<string> {
  const server = spawn(process.execPath, [
    "-e",
    `require("node:http").createServer((req, res) => {
      const ok = req.url === "/api/governance/virtual-keys/quota" &&
        req.headers["x-bf-vk"] === ${JSON.stringify(key)};
      res.writeHead(ok ? 200 : 401, { "Content-Type": "application/json" });
      res.end(ok ? ${JSON.stringify(JSON.stringify(quota))} : "{}");
    }).listen(0, "127.0.0.1", function () { console.log(this.address().port); });`,
  ]);
  servers.push(server);
  return new Promise((resolve) => {
    server.stdout.once("data", (port) =>
      resolve(`http://127.0.0.1:${String(port).trim()}`),
    );
  });
}

describe("SUBSCRIPTION_LIMITS_COMMAND", () => {
  it("reports missing sign-ins and a missing OpenCode key", () => {
    const stdout = runCommand((_home, bin) => {
      writeFileSync(join(bin, "security"), "#!/bin/sh\nexit 44\n");
      chmodSync(join(bin, "security"), 0o755);
    });

    expect(parseSubscriptionLimits(stdout).map((p) => p.error)).toEqual([
      "not_signed_in",
      "not_signed_in",
      "no_key",
    ]);
  });

  it("never prints credentials when requests fail", () => {
    const stdout = runCommand(
      (home, bin) => {
        writeFakeSecurity(
          bin,
          JSON.stringify({
            accessToken: FAKE_CLAUDE_TOKEN,
            expiresAt: Date.now() + 3_600_000,
            subscriptionType: "team",
          }),
        );
        mkdirSync(join(home, ".codex"));
        writeFileSync(
          join(home, ".codex", "auth.json"),
          JSON.stringify({
            tokens: { access_token: FAKE_CODEX_TOKEN, account_id: "acct" },
          }),
        );
        writeOpencodeConfig(home, "https://bifrost.invalid");
      },
      { TEST_BIFROST_VK: FAKE_BIFROST_KEY },
    );

    expect(stdout).not.toContain(FAKE_CLAUDE_TOKEN);
    expect(stdout).not.toContain(FAKE_CODEX_TOKEN);
    expect(stdout).not.toContain(FAKE_BIFROST_KEY);
    expect(parseSubscriptionLimits(stdout).map((p) => p.error)).toEqual([
      "network",
      "network",
      "network",
    ]);
  });

  it("reports an expired Claude token without calling the API", () => {
    const stdout = runCommand((_home, bin) => {
      writeFakeSecurity(
        bin,
        JSON.stringify({
          accessToken: FAKE_CLAUDE_TOKEN,
          expiresAt: Date.now() - 1000,
        }),
      );
    });

    expect(stdout).not.toContain(FAKE_CLAUDE_TOKEN);
    expect(parseSubscriptionLimits(stdout)[0].error).toBe("expired");
  });
});

describe("OpenCode limits from Bifrost", () => {
  it("shows the key's and the model provider's limits that have a maximum", async () => {
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const url = await startQuotaServer({
      virtual_key_name: "someone",
      rate_limit: {
        request_max_limit: 40_000_000,
        request_reset_duration: "1h",
        request_current_usage: 400_000,
        request_last_reset: iso(now - 600_000),
        token_max_limit: 1_000_000_000,
        token_reset_duration: "1Q",
        token_current_usage: 100_000_000,
        token_last_reset: iso(now - 86_400_000),
      },
      model_configs: [
        {
          model_name: "qwen3.8-27b",
          provider: "vllm",
          rate_limit: {
            token_max_limit: 15_000_000,
            token_reset_duration: "1h",
            token_current_usage: 15_000_000,
            token_last_reset: iso(now),
          },
        },
        {
          model_name: "qwen4-35b-a3b",
          provider: "vllm",
          rate_limit: {
            token_max_limit: 15_000_000,
            token_reset_duration: "1h",
            token_current_usage: 1_500_000,
            token_last_reset: iso(now - 60_000),
          },
        },
      ],
      provider_configs: [
        {
          provider: "vllm",
          rate_limit: {
            token_max_limit: 500_000,
            token_reset_duration: "30s",
            token_current_usage: 470_000,
            token_last_reset: iso(now - 70_000),
            request_current_usage: 228,
          },
        },
      ],
    });

    const stdout = runCommand((home) => writeOpencodeConfig(home, url), {
      TEST_BIFROST_VK: FAKE_BIFROST_KEY,
      NO_PROXY: "127.0.0.1",
    });
    const opencode = parseSubscriptionLimits(stdout)[2];

    expect(stdout).not.toContain(FAKE_BIFROST_KEY);
    expect(opencode).toMatchObject({
      id: "opencode",
      plan: "bifrost",
      error: null,
    });
    expect(opencode.windows).toHaveLength(4);
    expect(opencode.windows[0]).toMatchObject({
      kind: "requests",
      period: 3600,
      usedPercent: 1,
    });
    expect(opencode.windows[0].resetsAt).toBe(now - 600_000 + 3_600_000);
    expect(opencode.windows[1]).toMatchObject({
      kind: "tokens",
      period: 90 * 86_400,
      usedPercent: 10,
    });
    expect(opencode.windows[2]).toMatchObject({
      kind: "tokens",
      period: 3600,
      usedPercent: 10,
    });
    // The 30-second window has passed: Bifrost resets it on the next request.
    expect(opencode.windows[3]).toMatchObject({
      kind: "tokens",
      period: 30,
      usedPercent: 0,
    });
    expect(opencode.windows[3].resetsAt).toBeGreaterThan(now);
  });
});

it("sends a literal key from the config unchanged", async () => {
  const url = await startQuotaServer({ rate_limit: null }, FAKE_LITERAL_KEY);

  const stdout = runCommand(
    (home) => writeOpencodeConfig(home, url, FAKE_LITERAL_KEY),
    { NO_PROXY: "127.0.0.1" },
  );

  expect(parseSubscriptionLimits(stdout)[2]).toMatchObject({
    id: "opencode",
    error: null,
    windows: [],
  });
});
