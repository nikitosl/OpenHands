import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import { QueuedMessagesShelf } from "#/components/features/chat/queued-messages-shelf";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { useConversationStore } from "#/stores/conversation-store";
import { I18nKey } from "#/i18n/declaration";
import {
  getConversationState,
  setConversationState,
} from "#/utils/conversation-local-storage";

const mockSend = vi.fn();
vi.mock("#/hooks/use-send-message", () => ({
  useSendMessage: () => ({ send: mockSend }),
}));

vi.mock("#/hooks/use-conversation-id", () => ({
  useOptionalConversationId: () => ({ conversationId: "conv-active" }),
}));

const queue = (text: string, conversationId = "conv-active") => {
  const store = useOptimisticUserMessageStore.getState();
  const id = store.enqueuePendingMessage({ conversationId, text });
  store.markPendingMessageQueued(id);
  return id;
};

const pending = () => useOptimisticUserMessageStore.getState().pendingMessages;

describe("QueuedMessagesShelf", () => {
  beforeEach(() => {
    mockSend.mockReset();
    useConversationStore.setState({ messageRestoreIfEmpty: null });
  });

  afterEach(() => {
    useOptimisticUserMessageStore.getState().clearPendingMessages();
    localStorage.clear();
  });

  it("renders nothing without queued messages", () => {
    useOptimisticUserMessageStore.getState().enqueuePendingMessage({
      conversationId: "conv-active",
      text: "already sending",
    });

    const { container } = renderWithProviders(<QueuedMessagesShelf />);

    expect(container).toBeEmptyDOMElement();
  });

  it("lists this conversation's queued messages in order with a count", () => {
    queue("Update the changelog");
    queue("Keep the public API");
    queue("Other chat", "conv-other");

    renderWithProviders(<QueuedMessagesShelf />);

    const shelf = screen.getByTestId("queued-messages-shelf");
    expect(shelf).toHaveTextContent(
      `${I18nKey.CHAT_INTERFACE$QUEUE_TITLE} · 2`,
    );
    expect(shelf).toHaveTextContent(I18nKey.CHAT_INTERFACE$MESSAGE_QUEUED);
    const rows = within(shelf).getAllByTestId("queued-message");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Update the changelog"),
      expect.stringContaining("Keep the public API"),
    ]);
  });

  it("sends a message right away on Send now, interrupting the agent", async () => {
    mockSend.mockResolvedValue({ queued: false });
    queue("Do it now");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent
      .setup()
      .click(screen.getByTestId("queued-message-send-now"));

    expect(mockSend).toHaveBeenCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({ content: "Do it now" }),
      }),
      { interrupt: true },
    );
    expect(pending()[0].status).toBe("sending");
  });

  it("marks the message failed when Send now fails", async () => {
    mockSend.mockRejectedValue(new Error("socket closed"));
    queue("Do it now");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent
      .setup()
      .click(screen.getByTestId("queued-message-send-now"));

    expect(pending()[0]).toEqual(
      expect.objectContaining({
        status: "error",
        errorMessage: "socket closed",
      }),
    );
  });

  it("moves the text back to the composer on edit", async () => {
    queue("Edit me");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: I18nKey.BUTTON$EDIT }));

    expect(pending()).toHaveLength(0);
    expect(useConversationStore.getState().messageRestoreIfEmpty).toEqual(
      expect.objectContaining({ text: "Edit me" }),
    );
  });

  it("keeps the edited text as the draft so leaving the chat does not lose it", async () => {
    queue("Edit me");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: I18nKey.BUTTON$EDIT }));

    expect(getConversationState("conv-active").draftMessage).toBe("Edit me");
  });

  it("does not replace a draft already in the composer on edit", async () => {
    setConversationState("conv-active", { draftMessage: "Typed text" });
    queue("Edit me");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: I18nKey.BUTTON$EDIT }));

    expect(getConversationState("conv-active").draftMessage).toBe("Typed text");
  });

  it("removes a message from the queue", async () => {
    queue("Never mind");
    renderWithProviders(<QueuedMessagesShelf />);

    await userEvent.setup().click(
      screen.getByRole("button", {
        name: I18nKey.CHAT_INTERFACE$QUEUE_REMOVE,
      }),
    );

    expect(pending()).toHaveLength(0);
    expect(
      screen.queryByTestId("queued-messages-shelf"),
    ).not.toBeInTheDocument();
  });
});
