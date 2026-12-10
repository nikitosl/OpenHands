import {
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  ContextRail,
  GlobalInstructionsContent,
  InstructionsContent,
  McpGatewayList,
  PlanChecklist,
  PlanContent,
  SubscriptionLimitsContent,
  SubscriptionLimitsList,
  type ContextRailBlock,
} from "#/components/features/conversation/conversation-context-rail";

/** jsdom has no DragEvent, so the pointer position is set on the event by hand. */
function dragAt(
  type: "dragOver" | "drop",
  element: HTMLElement,
  clientY: number,
  dataTransfer: object,
) {
  const event = createEvent[type](element, { dataTransfer });
  Object.defineProperty(event, "clientY", { value: clientY });
  fireEvent(element, event);
}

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
    expect(
      screen.queryByTestId("context-rail-drag-grip"),
    ).not.toBeInTheDocument();
  });

  it("drags a block by its header and shows the insertion line", () => {
    localStorage.clear();
    render(<ContextRail label="Context" blocks={blocks} />);
    const rail = screen.getByTestId("conversation-context-rail-blocks");
    const header = screen.getByText("Plan").closest("summary")!;
    const target = screen.getByTestId("context-rail-block-backlog");
    vi.spyOn(target, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 100, width: 300, height: 40 }),
    );
    const dataTransfer = {
      setData: vi.fn(),
      effectAllowed: "",
      dropEffect: "",
    };

    fireEvent.dragStart(header, { dataTransfer });
    dragAt("dragOver", target, 130, dataTransfer);
    expect(target).toHaveClass("shadow-insert-after");
    dragAt("drop", target, 130, dataTransfer);

    expect(
      within(rail)
        .getAllByTestId(/context-rail-block-/)
        .map((block) => block.dataset.blockId),
    ).toEqual(["backlog", "plan"]);
    expect(target).not.toHaveClass("shadow-insert-after");
  });

  it("keeps the user's order across conversations and appends new blocks", async () => {
    localStorage.clear();
    const user = userEvent.setup();
    const first = render(<ContextRail label="Context" blocks={blocks} />);

    screen.getByText("Backlog").closest("summary")?.focus();
    await user.keyboard("{Alt>}{ArrowUp}{/Alt}");
    first.unmount();

    render(
      <ContextRail
        label="Context"
        blocks={[
          ...blocks,
          { id: "limits", title: "Limits", content: <p>Limits content</p> },
        ]}
      />,
    );

    expect(
      screen
        .getAllByTestId(/context-rail-block-/)
        .map((block) => block.dataset.blockId),
    ).toEqual(["backlog", "plan", "limits"]);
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

describe("PlanContent", () => {
  it("shows the durable plan and handoff when the agent sent no live plan", () => {
    render(
      <PlanContent
        entries={[]}
        planPath=".agent/tasks/context/plan.md"
        planText="# Plan\n\n1. Repair MCP"
        handoffPath=".agent/tasks/context/handoff.md"
        handoffText="# Handoff\n\nNext: verify Context"
      />,
    );

    expect(screen.getByText(".agent/tasks/context/plan.md")).toBeVisible();
    expect(screen.getByText(/Repair MCP/)).toBeVisible();
    expect(screen.getByText(".agent/tasks/context/handoff.md")).toBeVisible();
    expect(screen.getByText(/Next: verify Context/)).toBeVisible();
    expect(screen.queryByText("CONVERSATION$PLAN_EMPTY")).toBeNull();
  });

  it("prefers the live checklist over durable files", () => {
    render(
      <PlanContent
        entries={[
          { content: "Live step", status: "in_progress", priority: "high" },
        ]}
        planPath=".agent/tasks/context/plan.md"
        planText="Old durable plan"
        handoffPath={null}
        handoffText={null}
      />,
    );

    expect(screen.getByText("Live step")).toBeVisible();
    expect(screen.queryByText("Old durable plan")).toBeNull();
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
        error={false}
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
    const onCheckAll = vi.fn();
    render(
      <McpGatewayList
        servers={[]}
        isLoading={false}
        reconnecting={null}
        onReconnect={vi.fn()}
        onCheckAll={onCheckAll}
        error={false}
      />,
    );

    expect(screen.getByText("COMMON$NO_RESULTS")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "CONVERSATION$MCP_CHECK_ALL" }),
    ).toBeVisible();
  });

  it("keeps refresh available when the gateway check fails", () => {
    render(
      <McpGatewayList
        servers={[]}
        isLoading={false}
        reconnecting={null}
        onReconnect={vi.fn()}
        onCheckAll={vi.fn()}
        error
      />,
    );

    expect(screen.getByText("COMMON$FETCH_ERROR")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "CONVERSATION$MCP_CHECK_ALL" }),
    ).toBeVisible();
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

describe("InstructionsContent", () => {
  it("defaults to project-only additions and exposes both full files", async () => {
    const user = userEvent.setup();
    render(
      <InstructionsContent
        globalPath="~/.codex/AGENTS.md"
        globalText="# Shared\n\nTalk in Russian."
        projectPath="AGENTS.md"
        projectText="# Shared\n\nTalk in Russian.\n\n# Project\n\nRun tests."
      />,
    );

    expect(screen.getByText(/Run tests/)).toBeVisible();
    expect(screen.queryByText(/Talk in Russian/)).toBeNull();

    await user.click(
      screen.getByRole("button", { name: "CONVERSATION$PROJECT_INSTRUCTIONS" }),
    );
    expect(screen.getByText(/Talk in Russian/)).toBeVisible();
    expect(screen.getByText("AGENTS.md")).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "CONVERSATION$GLOBAL_INSTRUCTIONS" }),
    );
    expect(screen.getByText("~/.codex/AGENTS.md")).toBeVisible();
  });
});

describe("SubscriptionLimitsList", () => {
  const now = Date.now();

  it("shows the context fill and every limit window with its own bar", () => {
    render(
      <SubscriptionLimitsList
        now={Date.now()}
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

describe("SubscriptionLimitsContent", () => {
  it("shows context usage even when subscription limits are unavailable", () => {
    render(
      <SubscriptionLimitsContent
        providers={undefined}
        contextUsage={{ perTurnToken: 50_000, contextWindow: 200_000 }}
        now={Date.now()}
      />,
    );

    expect(screen.getByText("50k / 200k")).toBeVisible();
    expect(screen.getByText("25%")).toBeVisible();
    expect(
      screen.queryByText("CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE"),
    ).toBeNull();
  });
});
