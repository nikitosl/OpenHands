import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFlushQueuedMessages } from "#/hooks/use-flush-queued-messages";
import { useConversationStateStore } from "#/stores/conversation-state-store";
import { useOptimisticUserMessageStore } from "#/stores/optimistic-user-message-store";
import { ExecutionStatus } from "#/types/agent-server/core/base/common";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock("#/hooks/use-send-message", () => ({
  useSendMessage: () => ({ send }),
}));

vi.mock("#/hooks/use-conversation-id", () => ({
  useOptionalConversationId: () => ({ conversationId: "conversation-1" }),
}));

const setStatus = (status: ExecutionStatus) =>
  act(() =>
    useConversationStateStore
      .getState()
      .setExecutionStatus("conversation-1", status),
  );

const queue = (text: string, imageUrls: string[] = []) => {
  const store = useOptimisticUserMessageStore.getState();
  const id = store.enqueuePendingMessage({
    conversationId: "conversation-1",
    text,
    imageUrls,
  });
  store.markPendingMessageQueued(id);
  return id;
};

const pending = () => useOptimisticUserMessageStore.getState().pendingMessages;

describe("useFlushQueuedMessages", () => {
  beforeEach(() => {
    send.mockResolvedValue({ queued: false });
    useConversationStateStore
      .getState()
      .setExecutionStatus("conversation-1", ExecutionStatus.RUNNING);
  });

  afterEach(() => {
    vi.clearAllMocks();
    useConversationStateStore.getState().reset();
    useOptimisticUserMessageStore.getState().clearPendingMessages();
  });

  it("keeps queued messages while the agent is running", () => {
    queue("Also update the changelog");
    renderHook(() => useFlushQueuedMessages());

    expect(send).not.toHaveBeenCalled();
    expect(pending()[0].status).toBe("queued");
  });

  it.each([
    ExecutionStatus.IDLE,
    ExecutionStatus.FINISHED,
    ExecutionStatus.PAUSED,
    ExecutionStatus.ERROR,
    ExecutionStatus.STUCK,
  ])("sends a queued message once the agent is %s", async (status) => {
    queue("Also update the changelog", ["data:image/png;base64,a"]);
    renderHook(() => useFlushQueuedMessages());

    setStatus(status);

    await waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "message",
        args: expect.objectContaining({
          content: "Also update the changelog",
          image_urls: ["data:image/png;base64,a"],
        }),
      }),
    );
    expect(pending()).toEqual([
      expect.objectContaining({
        text: "Also update the changelog",
        status: "sending",
      }),
    ]);
  });

  it("sends several queued messages together so the second does not interrupt the first", async () => {
    queue("First");
    queue("Second");
    renderHook(() => useFlushQueuedMessages());

    setStatus(ExecutionStatus.IDLE);

    await waitFor(() => expect(send).toHaveBeenCalledOnce());
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        args: expect.objectContaining({ content: "First\n\nSecond" }),
      }),
    );
    expect(pending()).toEqual([
      expect.objectContaining({ text: "First\n\nSecond", status: "sending" }),
    ]);
  });

  it("does not send a queued message the user cancelled", async () => {
    const id = queue("Never mind");
    renderHook(() => useFlushQueuedMessages());
    act(() =>
      useOptimisticUserMessageStore.getState().removePendingMessage(id),
    );

    setStatus(ExecutionStatus.IDLE);

    expect(send).not.toHaveBeenCalled();
  });

  it("marks the message failed when sending fails", async () => {
    send.mockRejectedValue(new Error("socket closed"));
    queue("Also update the changelog");
    renderHook(() => useFlushQueuedMessages());

    setStatus(ExecutionStatus.IDLE);

    await waitFor(() =>
      expect(pending()).toEqual([
        expect.objectContaining({
          status: "error",
          errorMessage: "socket closed",
        }),
      ]),
    );
  });
});
