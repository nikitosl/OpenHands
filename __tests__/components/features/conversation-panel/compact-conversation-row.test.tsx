import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "test-utils";
import { CompactConversationRow } from "#/components/features/conversation-panel/compact-conversation-row";
import { useConversationReadStore } from "#/stores/conversation-read-store";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";

const UPDATED_AT = "2026-12-05T10:00:00.000Z";
const TITLE = "Session";

const renderRow = (
  props: Partial<React.ComponentProps<typeof CompactConversationRow>>,
) =>
  renderWithProviders(
    <CompactConversationRow
      conversationId="conv-1"
      title={TITLE}
      selectedRepository={null}
      lastUpdatedAt={UPDATED_AT}
      {...props}
    />,
  );

const row = () => screen.getByTestId("compact-conversation-row");

describe("CompactConversationRow", () => {
  beforeEach(() => {
    useConversationReadStore.setState({ seenUpdates: {}, markedUnread: {} });
  });

  it("shows the same dot as the expanded sidebar", () => {
    renderRow({ executionStatus: ExecutionStatus.FINISHED });
    expect(
      within(row()).getByTestId("conversation-attention-unread"),
    ).toBeInTheDocument();
  });

  it("shows a running session that waits for an answer as needing you", () => {
    renderRow({
      executionStatus: ExecutionStatus.RUNNING,
      waitingForAnswer: true,
    });
    expect(
      within(row()).getByTestId("conversation-attention-attention"),
    ).toBeInTheDocument();
  });

  it.each([ExecutionStatus.IDLE, ExecutionStatus.PAUSED])(
    "keeps a neutral marker for a %s session that asks for nothing",
    (executionStatus) => {
      renderRow({ executionStatus });
      expect(
        within(row()).getByTestId("conversation-attention-none"),
      ).toBeInTheDocument();
    },
  );

  it("keeps the red error mark when the sandbox failed", () => {
    renderRow({
      executionStatus: ExecutionStatus.RUNNING,
      sandboxStatus: "ERROR",
    });
    expect(
      within(row()).getByTestId("conversation-status-error"),
    ).toBeInTheDocument();
  });
});
