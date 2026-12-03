import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  parseSubscriptionLimits,
  SUBSCRIPTION_LIMITS_COMMAND,
} from "#/utils/subscription-limits";

// Fake credentials assembled at runtime; the command must never echo them.
const FAKE_CLAUDE_TOKEN = ["sk", "ant", "oat01", "x".repeat(40)].join("-");
const FAKE_CODEX_TOKEN = ["fake", "codex", "token", "y".repeat(40)].join("-");

function runCommand(setup: (home: string, bin: string) => void) {
  const home = mkdtempSync(join(tmpdir(), "limits-home-"));
  const bin = join(home, "bin");
  mkdirSync(bin);
  setup(home, bin);
  return execFileSync("bash", ["-c", SUBSCRIPTION_LIMITS_COMMAND], {
    encoding: "utf8",
    env: {
      HOME: home,
      PATH: `${bin}:${dirname(process.execPath)}:/usr/bin:/bin`,
      // A closed local port: every request fails fast without leaving the host.
      HTTPS_PROXY: "http://127.0.0.1:9",
    },
    timeout: 30_000,
  });
}

function writeFakeSecurity(bin: string, secret: string) {
  const path = join(bin, "security");
  const value = Buffer.from(`\u0007"claudeAiOauth":${secret}}`).toString("hex");
  writeFileSync(path, `#!/bin/sh\necho ${value}\n`);
  chmodSync(path, 0o755);
}

describe("SUBSCRIPTION_LIMITS_COMMAND", () => {
  it("reports not_signed_in for both providers without credentials", () => {
    const stdout = runCommand((_home, bin) => {
      writeFileSync(join(bin, "security"), "#!/bin/sh\nexit 44\n");
      chmodSync(join(bin, "security"), 0o755);
    });

    expect(parseSubscriptionLimits(stdout).map((p) => p.error)).toEqual([
      "not_signed_in",
      "not_signed_in",
    ]);
  });

  it("never prints credentials when requests fail", () => {
    const stdout = runCommand((home, bin) => {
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
    });

    expect(stdout).not.toContain(FAKE_CLAUDE_TOKEN);
    expect(stdout).not.toContain(FAKE_CODEX_TOKEN);
    expect(parseSubscriptionLimits(stdout).map((p) => p.error)).toEqual([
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
