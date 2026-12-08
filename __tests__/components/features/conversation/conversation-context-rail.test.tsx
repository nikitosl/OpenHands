import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ContextRail,
  GlobalInstructionsContent,
  McpGatewayList,
  PlanChecklist,
  SubscriptionLimitsList,
  type ContextRailBlock,
} from "#/components/features/conversation/conversation-context-rail";

const blocks: ContextRailBlock[] = [
  {
    id: "plan",
    title: "Plan",
    summary: "Current step",
    content: <p>Plan content</p>,
    defaultOpen: true,
  },
  {
    id: "backlog",
    title: "Backlog",
    summary: "Two open",
    content: <p>Backlog content</p>,
  },
];

describe("ContextRail", () => {
  it("collapses blocks and reorders them from the block header", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <ContextRail label="Context" blocks={blocks} />,
    );

    const rail = screen.getByTestId("conversation-context-rail-blocks");
    expect(screen.getByRole("heading", { name: "Context" })).toBeVisible();
    expect(screen.getByTestId("conversation-context-rail")).toHaveAttribute(
      "data-layout",
      "mono",
    );
    expect(screen.queryByText("520 px")).not.toBeInTheDocument();
    expect(screen.getByTestId("context-rail-block-plan")).toHaveClass(
      "bg-canvas-base",
    );
    expect(
      within(rail).getAllByTestId(/context-rail-block-/)[0],
    ).toHaveAttribute("data-block-id", "plan");

    await user.click(screen.getByText("Plan"));
    expect(screen.queryByText("Plan content")).not.toBeVisible();

    rerender(<ContextRail label="Context" blocks={[...blocks]} />);
    expect(screen.queryByText("Plan content")).not.toBeVisible();

    screen.getByText("Backlog").closest("summary")?.focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");

    expect(
      within(rail).getAllByTestId(/context-rail-block-/)[0],
    ).toHaveAttribute("data-block-id", "backlog");
    expect(screen.queryByTestId("context-rail-drag-grip")).toBeNull();
  });
});

describe("PlanChecklist", () => {
  it("shows the session plan with done, current and planned steps", () => {
    render(
      <PlanChecklist
        entries={[
          {
            content: "Find the data source",
            status: "completed",
            priority: "high",
          },
          { content: "Wire the list", status: "in_progress", priority: "high" },
          { content: "Open PR", status: "pending", priority: "low" },
        ]}
      />,
    );

    expect(screen.getByTestId("plan-progress")).toHaveTextContent(
      "CONVERSATION$PLAN_PROGRESS",
    );
    const items = screen.getAllByTestId(/plan-entry-/);
    expect(items.map((item) => item.dataset.status)).toEqual([
      "completed",
      "in_progress",
      "pending",
    ]);
    expect(within(items[0]).getByText("Find the data source")).toHaveClass(
      "line-through",
    );
    expect(within(items[1]).getByText("Wire the list")).toHaveClass(
      "font-semibold",
    );
  });

  it("is empty until the agent makes a plan", () => {
    render(<PlanChecklist entries={[]} />);

    expect(screen.getByText("CONVERSATION$PLAN_EMPTY")).toBeVisible();
    expect(screen.queryAllByTestId(/plan-entry-/)).toHaveLength(0);
  });
});

describe("McpGatewayList", () => {
  const servers = [
    { name: "webwiki", status: "connected" as const },
    { name: "knowledge-base", status: "expired" as const },
    { name: "site-watch", status: "login_required" as const },
    { name: "cian", status: "local" as const },
  ];

  it("shows each server with its status and a reconnect action", async () => {
    const user = userEvent.setup();
    const onReconnect = vi.fn();
    const onCheckAll = vi.fn();
    render(
      <McpGatewayList
        servers={servers}
        isLoading={false}
        reconnecting={null}
        onReconnect={onReconnect}
        onCheckAll={onCheckAll}
      />,
    );

    const row = screen.getByTestId("mcp-server-site-watch");
    expect(row).toHaveAttribute("data-status", "login_required");
    expect(row).toHaveTextContent("CONVERSATION$MCP_STATUS_LOGIN_REQUIRED");
    await user.click(
      within(row).getByRole("button", { name: /CONVERSATION\$MCP_RECONNECT/ }),
    );
    expect(onReconnect).toHaveBeenCalledWith("site-watch");

    expect(
      within(screen.getByTestId("mcp-server-cian")).queryByRole("button"),
    ).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "CONVERSATION$MCP_CHECK_ALL" }),
    );
    expect(onCheckAll).toHaveBeenCalledOnce();
  });

  it("says when no servers are configured", () => {
    render(
      <McpGatewayList
        servers={[]}
        isLoading={false}
        reconnecting={null}
        onReconnect={vi.fn()}
        onCheckAll={vi.fn()}
      />,
    );

    expect(screen.getByText("COMMON$NO_RESULTS")).toBeVisible();
  });
});

describe("GlobalInstructionsContent", () => {
  it("shows the agent's global rules file with its path", () => {
    render(
      <GlobalInstructionsContent
        path="~/.claude/CLAUDE.md"
        text={"# Global conventions\n\nTalk in Russian."}
      />,
    );

    expect(screen.getByText("~/.claude/CLAUDE.md")).toBeVisible();
    expect(screen.getByText(/Talk in Russian/)).toBeVisible();
  });

  it("names the missing file", () => {
    render(<GlobalInstructionsContent path="~/.codex/AGENTS.md" text={null} />);

    expect(
      screen.getByText("CONVERSATION$GLOBAL_INSTRUCTIONS_MISSING"),
    ).toBeVisible();
  });

  it("explains agents without a global rules file", () => {
    render(<GlobalInstructionsContent path={null} text={null} />);

    expect(
      screen.getByText("CONVERSATION$GLOBAL_INSTRUCTIONS_UNSUPPORTED"),
    ).toBeVisible();
  });
});

describe("SubscriptionLimitsList", () => {
  const now = Date.now();

  it("shows the context fill and every limit window with its own bar", () => {
    render(
      <SubscriptionLimitsList
        now={now}
        contextUsage={{ perTurnToken: 84_000, contextWindow: 200_000 }}
        providers={[
          {
            id: "claude",
            plan: "team",
            error: null,
            windows: [
              { kind: "five_hour", usedPercent: 2, resetsAt: now + 3_600_000 },
              {
                kind: "weekly_all_models",
                usedPercent: 95,
                resetsAt: now + 86_400_000,
              },
            ],
          },
          {
            id: "codex",
            plan: null,
            error: null,
            windows: [
              { kind: "weekly", usedPercent: 75, resetsAt: now + 1000 },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByText("CONVERSATION$CONTEXT_WINDOW")).toBeVisible();
    expect(screen.getByText("84k / 200k")).toBeVisible();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_FIVE_HOUR"),
    ).toBeVisible();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY_ALL_MODELS"),
    ).toBeVisible();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_WEEKLY"),
    ).toBeVisible();

    const bars = screen.getAllByTestId(/-bar-fill$/);
    expect(bars.map((bar) => bar.className)).toEqual([
      expect.stringContaining("bg-status-success"),
      expect.stringContaining("bg-status-success"),
      expect.stringContaining("bg-status-error"),
      expect.stringContaining("bg-feedback-warning"),
    ]);
  });

  it("explains why a provider has no numbers", () => {
    render(
      <SubscriptionLimitsList
        now={now}
        contextUsage={null}
        providers={[
          { id: "claude", plan: null, error: "rate_limited", windows: [] },
          { id: "codex", plan: null, error: "expired", windows: [] },
        ]}
      />,
    );

    expect(screen.queryByText("CONVERSATION$CONTEXT_WINDOW")).toBeNull();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_RATE_LIMITED"),
    ).toBeVisible();
    expect(
      screen.getByText("CONVERSATION$SUBSCRIPTION_LIMITS_EXPIRED"),
    ).toBeVisible();
  });
});
