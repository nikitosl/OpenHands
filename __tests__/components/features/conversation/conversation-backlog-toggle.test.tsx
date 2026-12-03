import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ConversationBacklogToggle } from "#/components/features/conversation/conversation-backlog-toggle";
import { BacklogFormatError, type BacklogItem } from "#/api/backlog-service";
import { useConversationStore } from "#/stores/conversation-store";

const {
  loadBacklog,
  addBacklogItem,
  removeBacklogItem,
  send,
  createConversation,
  conversationState,
  backendState,
  archivedState,
  toasts,
} = vi.hoisted(() => ({
  loadBacklog: vi.fn(),
  addBacklogItem: vi.fn(),
  removeBacklogItem: vi.fn(),
  send: vi.fn(),
  createConversation: vi.fn(),
  conversationState: { value: null as Record<string, unknown> | null },
  backendState: { kind: "local" },
  archivedState: { value: false },
  toasts: { success: vi.fn(), successWithLink: vi.fn(), error: vi.fn() },
}));

vi.mock("#/api/backlog-service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("#/api/backlog-service")>()),
  loadBacklog,
  addBacklogItem,
  removeBacklogItem,
}));

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => ({ data: conversationState.value }),
}));

vi.mock("#/hooks/use-is-archived-conversation", () => ({
  useIsArchivedConversation: () => archivedState.value,
}));

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => ({
    backend: { id: "backend-1", kind: backendState.kind },
    orgId: null,
  }),
}));

vi.mock("#/hooks/use-send-message", () => ({
  useSendMessage: () => ({ send }),
}));

vi.mock("#/hooks/mutation/use-create-conversation", () => ({
  useCreateConversation: () => ({ mutateAsync: createConversation }),
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: toasts.success,
  displaySuccessToastWithLink: toasts.successWithLink,
  displayApiErrorToast: toasts.error,
}));

const ITEM: BacklogItem = {
  id: "a1",
  title: "Fix login",
  description: "Users see 500",
  created_at: "2026-12-03T10:00:00.000Z",
};
const OTHER: BacklogItem = {
  id: "b2",
  title: "Write docs",
  description: "",
  created_at: "2026-12-02T10:00:00.000Z",
};

async function openPanel(navigate = vi.fn()) {
  const user = userEvent.setup();
  renderWithProviders(<ConversationBacklogToggle />, {
    navigation: { navigate },
  });
  await user.click(await screen.findByTestId("conversation-backlog-toggle"));
  return user;
}

describe("ConversationBacklogToggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    conversationState.value = {
      id: "conv-1",
      selected_workspace: "/repo",
      workspace: { working_dir: "/tmp/worktrees/conv-1/repo" },
    };
    backendState.kind = "local";
    archivedState.value = false;
    loadBacklog.mockResolvedValue([ITEM, OTHER]);
    removeBacklogItem.mockResolvedValue([OTHER]);
    send.mockResolvedValue({ queued: false });
    createConversation.mockResolvedValue({ conversation_id: "conv-2" });
    useConversationStore.setState({ messageToSend: null });
  });

  it("shows the item count for the conversation's selected workspace", async () => {
    renderWithProviders(<ConversationBacklogToggle />);

    const toggle = await screen.findByTestId("conversation-backlog-toggle");
    await waitFor(() => expect(toggle).toHaveTextContent("2"));
    expect(loadBacklog).toHaveBeenCalledWith("/repo");
  });

  it("falls back to the workspace working dir", async () => {
    conversationState.value = {
      id: "conv-1",
      workspace: { working_dir: "/work" },
    };

    renderWithProviders(<ConversationBacklogToggle />);

    await screen.findByTestId("conversation-backlog-toggle");
    expect(loadBacklog).toHaveBeenCalledWith("/work");
  });

  it.each([
    [
      "the conversation has no workspace",
      () => {
        conversationState.value = { id: "conv-1" };
      },
    ],
    [
      "the backend is cloud",
      () => {
        backendState.kind = "cloud";
      },
    ],
  ])("is hidden when %s", (_label, arrange) => {
    arrange();

    renderWithProviders(<ConversationBacklogToggle />);

    expect(
      screen.queryByTestId("conversation-backlog-toggle"),
    ).not.toBeInTheDocument();
    expect(loadBacklog).not.toHaveBeenCalled();
  });

  it("lists items with the file location", async () => {
    await openPanel();

    expect(await screen.findByText("Fix login")).toBeInTheDocument();
    expect(screen.getByText("Users see 500")).toBeInTheDocument();
    expect(screen.getByText("Write docs")).toBeInTheDocument();
    expect(screen.getByText("/repo/.agent/backlog.json")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    loadBacklog.mockResolvedValue([]);

    await openPanel();

    expect(
      await screen.findByText("CONVERSATION$BACKLOG_EMPTY"),
    ).toBeInTheDocument();
  });

  it("shows a read error and retries", async () => {
    loadBacklog.mockRejectedValueOnce(
      new BacklogFormatError(".agent/backlog.json is not valid JSON."),
    );

    const user = await openPanel();

    expect(
      await screen.findByText(".agent/backlog.json is not valid JSON."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("backlog-add-submit")).toBeDisabled();

    await user.click(screen.getByText("CONVERSATION$BACKLOG_RETRY"));

    expect(await screen.findByText("Fix login")).toBeInTheDocument();
  });

  it("adds an item from one field: first line is the title, the rest is the description", async () => {
    addBacklogItem.mockResolvedValue([
      { ...ITEM, id: "n1", title: "New task", description: "Step 1\nStep 2" },
      ITEM,
      OTHER,
    ]);
    const user = await openPanel();

    await user.type(
      screen.getByTestId("backlog-new-task"),
      "New task{Enter}Step 1{Enter}Step 2",
    );
    await user.click(screen.getByTestId("backlog-add-submit"));

    expect(addBacklogItem).toHaveBeenCalledWith("/repo", {
      title: "New task",
      description: "Step 1\nStep 2",
    });
    expect(await screen.findByText("New task")).toBeInTheDocument();
    expect(screen.getByTestId("backlog-new-task")).toHaveValue("");
  });

  it.each(["Control", "Meta"])(
    "adds an item with %s+Enter",
    async (modifier) => {
      addBacklogItem.mockResolvedValue([ITEM, OTHER]);
      const user = await openPanel();

      await user.type(
        screen.getByTestId("backlog-new-task"),
        `Quick task{${modifier}>}{Enter}{/${modifier}}`,
      );

      expect(addBacklogItem).toHaveBeenCalledWith("/repo", {
        title: "Quick task",
        description: "",
      });
    },
  );

  it("requires a title", async () => {
    const user = await openPanel();

    await user.type(screen.getByTestId("backlog-new-task"), "   ");
    await user.click(screen.getByTestId("backlog-add-submit"));

    expect(
      screen.getByText("CONVERSATION$BACKLOG_TITLE_REQUIRED"),
    ).toBeInTheDocument();
    expect(addBacklogItem).not.toHaveBeenCalled();
  });

  it("deletes an item only after confirmation", async () => {
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-delete-a1"));
    await user.click(screen.getByText("BUTTON$CANCEL"));
    expect(removeBacklogItem).not.toHaveBeenCalled();

    await user.click(screen.getByTestId("backlog-delete-a1"));
    await user.click(screen.getByTestId("backlog-delete-confirm-a1"));

    expect(removeBacklogItem).toHaveBeenCalledWith("/repo", "a1");
    await waitFor(() =>
      expect(screen.queryByText("Fix login")).not.toBeInTheDocument(),
    );
  });

  it("sends an item to this conversation and removes it", async () => {
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-here-a1"));

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "message",
        args: expect.objectContaining({
          content: "Fix login\n\nUsers see 500",
        }),
      }),
    );
    await waitFor(() =>
      expect(removeBacklogItem).toHaveBeenCalledWith("/repo", "a1"),
    );
    expect(toasts.success).toHaveBeenCalledWith(
      "CONVERSATION$BACKLOG_SENT_HERE",
    );
  });

  it("keeps the item when sending fails", async () => {
    send.mockRejectedValue(new Error("socket closed"));
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-here-a1"));

    await waitFor(() => expect(toasts.error).toHaveBeenCalled());
    expect(removeBacklogItem).not.toHaveBeenCalled();
  });

  it("inserts an item into the composer without removing it", async () => {
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-options-a1"));
    await user.click(screen.getByTestId("backlog-insert-a1"));

    expect(useConversationStore.getState().messageToSend?.text).toBe(
      "Fix login\n\nUsers see 500",
    );
    expect(removeBacklogItem).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("conversation-backlog-panel"),
    ).not.toBeInTheDocument();
  });

  it("starts a new conversation in the same workspace and removes the item", async () => {
    const navigate = vi.fn();
    const user = await openPanel(navigate);
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-new-a1"));

    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "Fix login\n\nUsers see 500",
        workingDir: "/repo",
      }),
    );
    await waitFor(() =>
      expect(removeBacklogItem).toHaveBeenCalledWith("/repo", "a1"),
    );
    expect(toasts.successWithLink).toHaveBeenCalledWith(
      "CONVERSATION$BACKLOG_SENT_NEW",
      "CONVERSATION$OPEN_CREATED",
      "/conversations/conv-2",
      expect.any(Function),
    );

    toasts.successWithLink.mock.calls[0][3]();
    expect(navigate).toHaveBeenCalledWith("/conversations/conv-2");
  });

  it("only allows new conversations from an archived conversation", async () => {
    archivedState.value = true;

    await openPanel();
    await screen.findByText("Fix login");

    expect(screen.getByTestId("backlog-send-here-a1")).toBeDisabled();
    expect(screen.getByTestId("backlog-send-options-a1")).toBeDisabled();
    expect(screen.getByTestId("backlog-send-new-a1")).toBeEnabled();
  });

  it("closes on Escape", async () => {
    const user = await openPanel();
    expect(
      screen.getByTestId("conversation-backlog-panel"),
    ).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(
      screen.queryByTestId("conversation-backlog-panel"),
    ).not.toBeInTheDocument();
  });
});
