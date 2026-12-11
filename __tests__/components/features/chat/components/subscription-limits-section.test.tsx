import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import type { ProviderLimits } from "#/utils/subscription-limits";

const queryState: {
  data: ProviderLimits[] | undefined;
  fetchedAt: number;
  isLoading: boolean;
  enabled: boolean;
} = { data: undefined, fetchedAt: Date.now(), isLoading: false, enabled: true };

vi.mock("#/hooks/query/use-subscription-limits", () => ({
  useSubscriptionLimits: () => queryState,
}));

// eslint-disable-next-line import/first
import { SubscriptionLimitsSection } from "#/components/features/chat/components/subscription-limits-section";

const CLAUDE: ProviderLimits = {
  id: "claude",
  plan: "team",
  error: null,
  windows: [
    { kind: "five_hour", usedPercent: 14, resetsAt: Date.now() + 3_600_000 },
    {
      kind: "weekly_all_models",
      usedPercent: 95,
      resetsAt: Date.now() + 86_400_000,
    },
  ],
};

const burst = (usedPercent: number, resetsAt: number): ProviderLimits => ({
  id: "opencode",
  plan: "bifrost",
  error: null,
  windows: [{ kind: "tokens", period: 30, usedPercent, resetsAt }],
});

describe("SubscriptionLimitsSection", () => {
  afterEach(() => {
    queryState.data = undefined;
    queryState.isLoading = false;
    queryState.enabled = true;
  });

  it("renders nothing when limits are disabled (cloud backend)", () => {
    queryState.enabled = false;
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(
      screen.queryByTestId("subscription-limits-section"),
    ).not.toBeInTheDocument();
  });

  it("shows skeletons while loading", () => {
    queryState.isLoading = true;
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(
      screen.getAllByTestId("subscription-limits-skeleton").length,
    ).toBeGreaterThan(0);
  });

  it("shows each window with label, percent and tone", () => {
    queryState.data = [
      CLAUDE,
      {
        id: "codex",
        plan: "self_serve_business_prolite",
        error: null,
        windows: [
          { kind: "weekly", usedPercent: 0, resetsAt: Date.now() + 1000 },
        ],
      },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByText("Claude · Team")).toBeInTheDocument();
    expect(screen.getByText("Codex · Business")).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_FIVE_HOUR"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY_ALL_MODELS"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY"),
    ).toBeInTheDocument();

    const bars = screen.getAllByTestId("subscription-limit-bar-fill");
    expect(bars[0]).toHaveClass("bg-status-success");
    expect(bars[1]).toHaveClass("bg-status-error");
    expect(
      screen.getAllByTestId("subscription-limit-value")[1],
    ).toHaveTextContent("95%");
  });

  it("keeps one provider when the other is unavailable", () => {
    queryState.data = [
      CLAUDE,
      { id: "codex", plan: null, error: "not_signed_in", windows: [] },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByText("Claude · Team")).toBeInTheDocument();
    expect(screen.getByText("Codex")).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_SIGN_IN"),
    ).toBeInTheDocument();
  });

  it("tells an expired sign-in and a rate limit apart", () => {
    queryState.data = [
      { id: "claude", plan: null, error: "expired", windows: [] },
      { id: "codex", plan: null, error: "rate_limited", windows: [] },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_EXPIRED"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_RATE_LIMITED"),
    ).toBeInTheDocument();
  });

  it("shows a generic message for other errors", () => {
    queryState.data = [
      { id: "claude", plan: null, error: "network", windows: [] },
      { id: "codex", plan: null, error: "unavailable", windows: [] },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(
      screen.getAllByText("CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE"),
    ).toHaveLength(2);
  });

  it("shows OpenCode request and token limits from Bifrost", () => {
    queryState.data = [
      CLAUDE,
      {
        id: "opencode",
        plan: "bifrost",
        error: null,
        windows: [
          {
            kind: "requests",
            period: 3600,
            usedPercent: 3,
            resetsAt: Date.now() + 1000,
          },
          {
            kind: "tokens",
            period: 30,
            usedPercent: 94,
            resetsAt: Date.now() + 1000,
          },
        ],
      },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByText("OpenCode · Bifrost")).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_REQUESTS"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_TOKENS"),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId("subscription-limit-bar-fill")[3]).toHaveClass(
      "bg-status-error",
    );
  });

  it("renders same-length windows from different Bifrost sources", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const hourlyTokens = {
      kind: "tokens" as const,
      period: 3600,
      usedPercent: 10,
      resetsAt: Date.now() + 1000,
    };
    queryState.data = [
      {
        id: "opencode",
        plan: "bifrost",
        error: null,
        windows: [hourlyTokens, { ...hourlyTokens, usedPercent: 20 }],
      },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(
      screen.getAllByText("CONVERSATION$SUBSCRIPTION_LIMITS_TOKENS"),
    ).toHaveLength(2);
    expect(errors.mock.calls.flat().map(String).join(" ")).not.toContain(
      "same key",
    );
    errors.mockRestore();
  });

  // Bifrost checks a limit before the request, so one large request can
  // leave the counter above the maximum.
  it("shows an overspent window as full, not above 100%", () => {
    queryState.data = [burst(208, Date.now() + 20_000)];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByTestId("subscription-limit-value")).toHaveTextContent(
      "· 100%",
    );
  });

  it("shows a window whose reset has passed as empty", () => {
    queryState.data = [burst(208, Date.now() - 1000)];
    renderWithProviders(<SubscriptionLimitsSection />);

    const value = screen.getByTestId("subscription-limit-value");
    expect(value).toHaveTextContent(/^0%$/);
    expect(value).toHaveClass("text-muted");
    expect(
      screen
        .getByTestId("subscription-limit-bar-fill")
        .style.getPropertyValue("--limit-fill-width"),
    ).toBe("0%");
  });

  // Limits refresh every five minutes; a 30-second window must not keep a
  // stale number while the popover stays open.
  it("empties a window when its reset time passes while open", () => {
    vi.useFakeTimers();
    try {
      queryState.fetchedAt = Date.now();
      queryState.data = [burst(80, Date.now() + 2000)];
      renderWithProviders(<SubscriptionLimitsSection />);
      expect(screen.getByTestId("subscription-limit-value")).toHaveTextContent(
        "80%",
      );

      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(screen.getByTestId("subscription-limit-value")).toHaveTextContent(
        /^0%$/,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks for the Bifrost key when OpenCode has none", () => {
    queryState.data = [
      CLAUDE,
      { id: "opencode", plan: null, error: "no_key", windows: [] },
    ];
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByText("OpenCode")).toBeInTheDocument();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_NO_KEY"),
    ).toBeInTheDocument();
  });

  it("shows a skeleton for OpenCode while loading", () => {
    queryState.isLoading = true;
    renderWithProviders(<SubscriptionLimitsSection />);

    expect(screen.getByText("OpenCode")).toBeInTheDocument();
  });
});
