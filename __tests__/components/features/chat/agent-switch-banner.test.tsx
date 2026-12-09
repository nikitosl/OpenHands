import { fireEvent, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithProviders } from "test-utils";
import { AgentSwitchBanner } from "#/components/features/chat/agent-switch-banner";
import { useAgentSwitchStore } from "#/stores/agent-switch-store";

describe("AgentSwitchBanner", () => {
  const skipWait = vi.fn();
  const cancel = vi.fn();

  beforeEach(() => {
    skipWait.mockReset();
    cancel.mockReset();
    useAgentSwitchStore.setState({
      pending: {
        conversationId: "conv-1",
        fromAgent: "Codex",
        toAgent: "Claude Code",
        skipWait,
        cancel,
      },
    });
  });

  it("lets the user stop waiting for the handoff or cancel the switch", () => {
    renderWithProviders(<AgentSwitchBanner conversationId="conv-1" />);

    fireEvent.click(screen.getByTestId("agent-switch-skip-wait"));
    fireEvent.click(screen.getByTestId("agent-switch-banner-cancel"));

    expect(skipWait).toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
  });

  it("stays hidden in other conversations", () => {
    renderWithProviders(<AgentSwitchBanner conversationId="conv-2" />);

    expect(screen.queryByTestId("agent-switch-banner")).not.toBeInTheDocument();
  });
});
