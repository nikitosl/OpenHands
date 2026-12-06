import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  ContextRail,
  PlanRailContent,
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

describe("PlanRailContent", () => {
  it("keeps live progress visible next to the durable handoff", () => {
    render(
      <PlanRailContent
        livePlan="# Live plan\n\nRunning the full test suite"
        handoffText="# Handoff\n\nNext: verify Mono"
        handoffPath=".agent/tasks/fix/handoff.md"
        running
        updatedAt={Date.now() - 8_000}
      />,
    );

    expect(screen.getByTestId("plan-live-content")).toHaveTextContent(
      "Running the full test suite",
    );
    expect(screen.getByTestId("plan-handoff-content")).toHaveTextContent(
      "Next: verify Mono",
    );
    expect(screen.getByTestId("plan-freshness")).toBeVisible();
  });

  it("shows the handoff alone when no live planning stream exists", () => {
    render(
      <PlanRailContent
        livePlan={null}
        handoffText="# Handoff\n\nCurrent state"
        handoffPath=".agent/tasks/fix/handoff.md"
        running={false}
        updatedAt={Date.now()}
      />,
    );

    expect(screen.queryByTestId("plan-live-content")).not.toBeInTheDocument();
    expect(screen.getByTestId("plan-handoff-content")).toHaveTextContent(
      "Current state",
    );
  });
});
