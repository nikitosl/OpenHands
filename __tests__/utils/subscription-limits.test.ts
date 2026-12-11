import { describe, expect, it } from "vitest";
import {
  formatPeriod,
  formatPlanName,
  formatResetTime,
  getLimitErrorKey,
  keepLastKnownLimits,
  parseSubscriptionLimits,
  SUBSCRIPTION_LIMITS_COMMAND,
  type ProviderLimits,
} from "#/utils/subscription-limits";
import { I18nKey } from "#/i18n/declaration";

describe("parseSubscriptionLimits", () => {
  it("reads provider windows from the script output", () => {
    const stdout = JSON.stringify({
      providers: [
        {
          id: "claude",
          plan: "team",
          windows: [
            { kind: "five_hour", usedPercent: 14, resetsAt: 1_796_910_600_000 },
            {
              kind: "weekly_all_models",
              usedPercent: 50.5,
              resetsAt: 1_797_210_000_000,
            },
          ],
        },
        { id: "codex", error: "not_signed_in" },
      ],
    });

    expect(parseSubscriptionLimits(stdout)).toEqual([
      {
        id: "claude",
        plan: "team",
        error: null,
        windows: [
          { kind: "five_hour", usedPercent: 14, resetsAt: 1_796_910_600_000 },
          {
            kind: "weekly_all_models",
            usedPercent: 50.5,
            resetsAt: 1_797_210_000_000,
          },
        ],
      },
      { id: "codex", plan: null, error: "not_signed_in", windows: [] },
      { id: "opencode", plan: null, error: "unavailable", windows: [] },
    ]);
  });

  it("drops windows of unknown kinds or with malformed values", () => {
    const stdout = JSON.stringify({
      providers: [
        {
          id: "codex",
          plan: "plus",
          windows: [
            { kind: "monthly", usedPercent: 3, resetsAt: 1 },
            { kind: "weekly", usedPercent: "3", resetsAt: 1 },
            { kind: "weekly", usedPercent: 3, resetsAt: 1_797_000_000_000 },
          ],
        },
      ],
    });

    expect(parseSubscriptionLimits(stdout)[1].windows).toEqual([
      { kind: "weekly", usedPercent: 3, resetsAt: 1_797_000_000_000 },
    ]);
  });

  it("marks both providers unavailable when the output is not JSON", () => {
    expect(parseSubscriptionLimits("bash: node: command not found")).toEqual([
      { id: "claude", plan: null, error: "unavailable", windows: [] },
      { id: "codex", plan: null, error: "unavailable", windows: [] },
      { id: "opencode", plan: null, error: "unavailable", windows: [] },
    ]);
  });

  it("reads OpenCode request and token windows with their period", () => {
    const stdout = JSON.stringify({
      providers: [
        {
          id: "opencode",
          plan: "bifrost",
          windows: [
            { kind: "requests", period: 3600, usedPercent: 0.1, resetsAt: 5 },
            { kind: "tokens", period: 30, usedPercent: 94, resetsAt: 6 },
            { kind: "tokens", usedPercent: 94, resetsAt: 6 },
          ],
        },
      ],
    });

    expect(parseSubscriptionLimits(stdout)[2]).toEqual({
      id: "opencode",
      plan: "bifrost",
      error: null,
      windows: [
        { kind: "requests", period: 3600, usedPercent: 0.1, resetsAt: 5 },
        { kind: "tokens", period: 30, usedPercent: 94, resetsAt: 6 },
      ],
    });
  });

  it("marks a provider missing from the output as unavailable", () => {
    const stdout = JSON.stringify({
      providers: [{ id: "claude", plan: "max", windows: [] }],
    });

    expect(parseSubscriptionLimits(stdout)[1]).toEqual({
      id: "codex",
      plan: null,
      error: "unavailable",
      windows: [],
    });
  });
});

describe("SUBSCRIPTION_LIMITS_COMMAND", () => {
  // The Claude usage endpoint answers 429 with Retry-After: 300 after a few
  // quick calls; the UI must tell that apart from a broken sign-in.
  it("reports a 429 answer as rate_limited", () => {
    expect(SUBSCRIPTION_LIMITS_COMMAND).toContain(
      'response.status === 429) throw new LimitError("rate_limited")',
    );
  });
});

describe("keepLastKnownLimits", () => {
  const known: ProviderLimits = {
    id: "claude",
    plan: "team",
    error: null,
    windows: [{ kind: "five_hour", usedPercent: 2, resetsAt: 1 }],
  };
  const codex: ProviderLimits = {
    id: "codex",
    plan: null,
    error: null,
    windows: [{ kind: "weekly", usedPercent: 17, resetsAt: 2 }],
  };

  it.each(["rate_limited", "network", "http_error"])(
    "keeps the last known windows after a %s re-check",
    (error) => {
      const next: ProviderLimits[] = [
        { id: "claude", plan: null, error, windows: [] },
        codex,
      ];

      expect(keepLastKnownLimits(next, [known, codex])).toEqual([known, codex]);
    },
  );

  it("shows errors that need the user, and errors with nothing known", () => {
    const expired: ProviderLimits = {
      id: "claude",
      plan: null,
      error: "expired",
      windows: [],
    };
    const limited: ProviderLimits = { ...expired, error: "rate_limited" };

    expect(keepLastKnownLimits([expired, codex], [known, codex])[0]).toEqual(
      expired,
    );
    expect(keepLastKnownLimits([limited, codex], undefined)[0]).toEqual(
      limited,
    );
  });
});

describe("getLimitErrorKey", () => {
  it.each([
    ["not_signed_in", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_SIGN_IN],
    ["expired", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_EXPIRED],
    ["rate_limited", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_RATE_LIMITED],
    ["no_key", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_NO_KEY],
    ["network", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE],
    ["unavailable", I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE],
  ])("maps %s to its message", (error, key) => {
    expect(getLimitErrorKey(error)).toBe(key);
  });
});

describe("formatPlanName", () => {
  it.each([
    ["team", "Team"],
    ["max", "Max"],
    ["self_serve_business_prolite", "Business"],
    ["plus", "Plus"],
    ["pro", "Pro"],
    ["enterprise", "Enterprise"],
    ["bifrost", "Bifrost"],
  ])("formats %s as %s", (raw, expected) => {
    expect(formatPlanName(raw)).toBe(expected);
  });

  it("returns null for unknown or missing plans", () => {
    expect(formatPlanName("mystery_tier")).toBeNull();
    expect(formatPlanName(null)).toBeNull();
  });
});

describe("formatResetTime", () => {
  const now = new Date(2026, 11, 3, 15, 0).getTime();

  it("shows only the time for a reset later today", () => {
    expect(
      formatResetTime(new Date(2026, 11, 3, 19, 50).getTime(), now, "en-US"),
    ).toBe("19:50");
  });

  it("shows weekday and time for a reset within a week", () => {
    expect(
      formatResetTime(new Date(2026, 11, 8, 4, 0).getTime(), now, "en-US"),
    ).toBe("Tue 04:00");
  });

  // The usage API reports resets a few hundred milliseconds either side of
  // the minute, so 19:49:59.8 must read as 19:50, as in Claude's own UI.
  it("rounds the reset time to the nearest minute", () => {
    expect(
      formatResetTime(
        new Date(2026, 11, 3, 19, 49, 59, 800).getTime(),
        now,
        "en-US",
      ),
    ).toBe("19:50");
  });

  it("shows the date for a later reset", () => {
    expect(
      formatResetTime(new Date(2026, 11, 20, 4, 0).getTime(), now, "en-US"),
    ).toBe("Dec 20");
  });
});

describe("formatPeriod", () => {
  it.each([
    [3600, "hour"],
    [30, "30 seconds"],
    [300, "5 minutes"],
    [86400, "day"],
    [90, "90 seconds"],
  ])("formats %i seconds as %s", (seconds, expected) => {
    expect(formatPeriod(seconds, "en-US")).toBe(expected);
  });
});
