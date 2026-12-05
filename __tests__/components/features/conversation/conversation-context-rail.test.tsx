import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  ContextRail,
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
