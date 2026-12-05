import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeftPanelToggle } from "#/components/features/conversation/left-panel-toggle";
import { useSidebarStore } from "#/stores/sidebar-store";

vi.mock("#/hooks/use-breakpoint", () => ({ useBreakpoint: () => false }));

describe("LeftPanelToggle", () => {
  beforeEach(() => {
    useSidebarStore.setState({ hidden: false });
  });

  it("fully hides and restores the left panel", async () => {
    const user = userEvent.setup();
    render(<LeftPanelToggle />);

    const toggle = screen.getByTestId("left-panel-toggle");
    expect(toggle).toHaveAttribute("aria-pressed", "true");

    await user.click(toggle);
    expect(useSidebarStore.getState().hidden).toBe(true);
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(useSidebarStore.getState().hidden).toBe(false);
  });
});
