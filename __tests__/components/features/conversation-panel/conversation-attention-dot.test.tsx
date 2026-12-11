import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ConversationAttentionDot } from "#/components/features/conversation-panel/conversation-attention-dot";
import { useConversationReadStore } from "#/stores/conversation-read-store";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";
import { I18nKey } from "#/i18n/declaration";

const UPDATED_AT = "2026-12-05T10:00:00.000Z";

describe("ConversationAttentionDot", () => {
  beforeEach(() => {
    useConversationReadStore.setState({ seenUpdates: {}, markedUnread: {} });
  });

  it.each([
    [
      ExecutionStatus.ERROR,
      "attention",
      "bg-attention-dot",
      I18nKey.PROJECTS$GROUP_NEEDS_YOU,
    ],
    [
      ExecutionStatus.FINISHED,
      "unread",
      "bg-unread-dot",
      I18nKey.CONVERSATION_PANEL$STATUS_UNREAD,
    ],
    [ExecutionStatus.RUNNING, "working", "bg-contrast", I18nKey.COMMON$WORKING],
  ] as const)(
    "renders the named %s indicator",
    (executionStatus, testId, colorClass, label) => {
      render(
        <ConversationAttentionDot
          conversationId="conv-1"
          executionStatus={executionStatus}
          updatedAt={UPDATED_AT}
        />,
      );

      const indicator = screen.getByRole("img", { name: label });
      expect(indicator).toHaveAttribute(
        "data-testid",
        `conversation-attention-${testId}`,
      );
      expect(indicator).toHaveClass(colorClass);
      expect(indicator).toHaveAttribute("title", label);
    },
  );

  it("omits the indicator when the completed session is already read", () => {
    useConversationReadStore.setState({
      seenUpdates: { "conv-1": UPDATED_AT },
    });

    const { container } = render(
      <ConversationAttentionDot
        conversationId="conv-1"
        executionStatus={ExecutionStatus.FINISHED}
        updatedAt={UPDATED_AT}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("shows a running session that waits for an answer as needing attention", () => {
    render(
      <ConversationAttentionDot
        conversationId="conv-1"
        executionStatus={ExecutionStatus.RUNNING}
        waitingForAnswer
        updatedAt={UPDATED_AT}
      />,
    );

    expect(screen.getByTestId("conversation-attention-attention")).toHaveClass(
      "bg-attention-dot",
    );
  });

  it("keeps a session marked unread green until the user opens it", () => {
    useConversationReadStore.setState({ markedUnread: { "conv-1": true } });
    const { rerender } = render(
      <ConversationAttentionDot
        conversationId="conv-1"
        executionStatus={ExecutionStatus.ERROR}
        updatedAt={UPDATED_AT}
      />,
    );

    expect(screen.getByTestId("conversation-attention-unread")).toHaveClass(
      "bg-unread-dot",
    );

    rerender(
      <ConversationAttentionDot
        conversationId="conv-1"
        executionStatus={ExecutionStatus.ERROR}
        updatedAt={UPDATED_AT}
        isActive
      />,
    );

    expect(useConversationReadStore.getState().markedUnread).toEqual({});
    expect(
      screen.getByTestId("conversation-attention-attention"),
    ).toBeVisible();
  });
});
