import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ConversationBacklogToggle } from "#/components/features/conversation/conversation-backlog-toggle";
import { BacklogFormatError, type BacklogItem } from "#/api/backlog-service";
import { useConversationStore } from "#/stores/conversation-store";

const {
  loadBacklog,
  addBacklogItem,
  removeBacklogItem,
  attachBacklogConversation,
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
  attachBacklogConversation: vi.fn(),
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
  attachBacklogConversation,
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

const NOT_STARTED = {
  stage: "backlog",
  stage_history: [],
  conversations: [],
  links: [],
  artifacts: [],
};
const ITEM: BacklogItem = {
  id: "a1",
  title: "Fix login",
  description: "Users see 500",
  created_at: "2026-12-03T10:00:00.000Z",
  ...NOT_STARTED,
};
const OTHER: BacklogItem = {
  id: "b2",
  title: "Write docs",
  description: "",
  created_at: "2026-12-02T10:00:00.000Z",
  ...NOT_STARTED,
};
const IN_REVIEW: BacklogItem = {
  id: "c3",
  title: "Add reactions",
  description: "React to incoming messages",
  created_at: "2026-12-01T10:00:00.000Z",
  stage: "mr",
  stage_history: [
    { stage: "developing", at: "2026-12-01T11:00:00.000Z", by: "agent" },
    { stage: "mr", at: "2026-12-01T12:00:00.000Z", by: "agent" },
  ],
  conversations: [
    { id: "conv-7", title: "First try", started_at: "2026-12-01T11:00:00Z" },
    { id: "conv-8", title: "Reactions", started_at: "2026-12-01T11:30:00Z" },
  ],
  links: [{ kind: "MR", label: "!42 reactions", url: "https://git/mr/42" }],
  artifacts: [
    { label: "Test report", path: "reports/reactions.md" },
    { label: "Screenshot", url: "https://files/shot.png" },
  ],
};
const SHIPPED: BacklogItem = {
  ...IN_REVIEW,
  id: "d4",
  title: "Old feature",
  stage: "done",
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
      title: "Current chat",
      selected_workspace: "/repo",
      workspace: { working_dir: "/tmp/worktrees/conv-1/repo" },
    };
    backendState.kind = "local";
    archivedState.value = false;
    loadBacklog.mockResolvedValue([ITEM, OTHER]);
    removeBacklogItem.mockResolvedValue([OTHER]);
    attachBacklogConversation.mockResolvedValue([ITEM, OTHER]);
    send.mockResolvedValue({ queued: false });
    createConversation.mockResolvedValue({ conversation_id: "conv-2" });
    useConversationStore.setState({ messageToSend: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts the items that are not done for the conversation's selected workspace", async () => {
    loadBacklog.mockResolvedValue([ITEM, IN_REVIEW, SHIPPED]);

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
    expect(screen.getByText("Write docs")).toBeInTheDocument();
    expect(screen.getByText("/repo/.agent/backlog.json")).toBeInTheDocument();
  });

  it("groups items into in progress, backlog and a collapsed done section", async () => {
    loadBacklog.mockResolvedValue([
      ITEM,
      IN_REVIEW,
      SHIPPED,
      { ...OTHER, stage: "review" },
    ]);
    const user = await openPanel();

    const inProgress = await screen.findByTestId("backlog-group-in-progress");
    expect(within(inProgress).getByText("Add reactions")).toBeInTheDocument();
    expect(within(inProgress).getByText("review")).toBeInTheDocument();
    expect(within(inProgress).getByText("Write docs")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("backlog-group-backlog")).getByText(
        "Fix login",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText("Old feature")).not.toBeInTheDocument();

    await user.click(screen.getByTestId("backlog-group-done-toggle"));

    expect(screen.getByText("Old feature")).toBeInTheDocument();
  });

  it("links an in-progress item to its MR and latest conversation", async () => {
    loadBacklog.mockResolvedValue([IN_REVIEW]);
    const navigate = vi.fn();
    const user = await openPanel(navigate);

    const mrLink = await screen.findByRole("link", { name: /!42/ });
    expect(mrLink).toHaveAttribute("href", "https://git/mr/42");
    expect(mrLink).toHaveAttribute("target", "_blank");

    await user.click(screen.getByRole("button", { name: /Reactions/ }));

    expect(navigate).toHaveBeenCalledWith("/conversations/conv-8");
  });

  it("opens read-only details with conversations, links, artifacts and history", async () => {
    loadBacklog.mockResolvedValue([IN_REVIEW]);
    const navigate = vi.fn();
    const user = await openPanel(navigate);

    await user.click(await screen.findByTestId("backlog-item-c3"));

    const details = screen.getByTestId("conversation-backlog-details");
    expect(
      screen.queryByTestId("conversation-backlog-panel"),
    ).not.toBeInTheDocument();
    expect(
      within(details).getByText("React to incoming messages"),
    ).toBeInTheDocument();
    const current = within(details).getByTestId("backlog-stage-mr");
    expect(current).toHaveAttribute("aria-current", "step");
    expect(
      within(details).queryByRole("button", {
        name: "CONVERSATION$BACKLOG_STAGE_DONE",
      }),
    ).not.toBeInTheDocument();
    expect(
      within(details).getByRole("link", { name: /!42 reactions/ }),
    ).toHaveAttribute("href", "https://git/mr/42");
    expect(
      within(details).getByText("reports/reactions.md"),
    ).toBeInTheDocument();
    expect(
      within(details).getByRole("link", { name: /Screenshot/ }),
    ).toHaveAttribute("href", "https://files/shot.png");
    expect(
      within(details).getAllByTestId("backlog-history-entry"),
    ).toHaveLength(2);

    await user.click(
      within(details).getByRole("button", { name: /First try/ }),
    );
    expect(navigate).toHaveBeenCalledWith("/conversations/conv-7");
  });

  it("returns from details to the list", async () => {
    loadBacklog.mockResolvedValue([IN_REVIEW]);
    const user = await openPanel();

    await user.click(await screen.findByTestId("backlog-item-c3"));
    await user.click(screen.getByTestId("backlog-details-back"));

    expect(
      screen.queryByTestId("conversation-backlog-details"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-backlog-panel"),
    ).toBeInTheDocument();
  });

  it("returns to the list when the details are closed", async () => {
    loadBacklog.mockResolvedValue([IN_REVIEW]);
    const user = await openPanel();

    await user.click(await screen.findByTestId("backlog-item-c3"));
    await user.click(screen.getByRole("button", { name: "BUTTON$CLOSE" }));

    expect(
      screen.queryByTestId("conversation-backlog-details"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByTestId("conversation-backlog-panel"),
    ).toBeInTheDocument();
  });

  it("deletes an item from its details after confirmation", async () => {
    loadBacklog.mockResolvedValue([IN_REVIEW]);
    removeBacklogItem.mockResolvedValue([]);
    const user = await openPanel();

    await user.click(await screen.findByTestId("backlog-item-c3"));
    await user.click(screen.getByTestId("backlog-delete-c3"));
    await user.click(screen.getByTestId("backlog-delete-confirm-c3"));

    expect(removeBacklogItem).toHaveBeenCalledWith("/repo", "c3");
    await waitFor(() =>
      expect(
        screen.queryByTestId("conversation-backlog-details"),
      ).not.toBeInTheDocument(),
    );
  });

  it("re-reads the backlog every 10 seconds while open to pick up agent edits", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openPanel();
    await screen.findByText("Fix login");
    const calls = loadBacklog.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });

    expect(loadBacklog.mock.calls.length).toBeGreaterThan(calls);
  });

  it("shows the empty state", async () => {
    loadBacklog.mockResolvedValue([]);

    await openPanel();

    expect(
      await screen.findByText("CONVERSATION$BACKLOG_EMPTY"),
    ).toBeInTheDocument();
  });

  it("shows a read error and retries", async () => {
    loadBacklog.mockRejectedValue(
      new BacklogFormatError(".agent/backlog.json is not valid JSON."),
    );

    const user = await openPanel();

    expect(
      await screen.findByText(".agent/backlog.json is not valid JSON."),
    ).toBeInTheDocument();
    expect(screen.getByTestId("backlog-add-submit")).toBeDisabled();

    loadBacklog.mockResolvedValue([ITEM, OTHER]);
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

  it("keeps the unsent text when the panel is closed and reopened", async () => {
    const user = await openPanel();

    await user.type(screen.getByTestId("backlog-new-task"), "Half-typed task");
    await user.keyboard("{Escape}");
    await user.click(screen.getByTestId("conversation-backlog-toggle"));

    expect(screen.getByTestId("backlog-new-task")).toHaveValue(
      "Half-typed task",
    );
  });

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

  it("sends an item with tracking instructions to this conversation and keeps it", async () => {
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-here-a1"));

    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "message",
        args: expect.objectContaining({
          content: expect.stringMatching(
            /^Fix login\n\nUsers see 500\n[\s\S]*"a1"/,
          ),
        }),
      }),
    );
    await waitFor(() =>
      expect(attachBacklogConversation).toHaveBeenCalledWith("/repo", "a1", {
        id: "conv-1",
        title: "Current chat",
      }),
    );
    expect(removeBacklogItem).not.toHaveBeenCalled();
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
    expect(attachBacklogConversation).not.toHaveBeenCalled();
  });

  it("inserts an item into the composer without removing it", async () => {
    const user = await openPanel();
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-options-a1"));
    await user.click(screen.getByTestId("backlog-insert-a1"));

    expect(useConversationStore.getState().messageToSend?.text).toMatch(
      /^Fix login\n\nUsers see 500\n[\s\S]*"a1"/,
    );
    expect(attachBacklogConversation).not.toHaveBeenCalled();
    expect(
      screen.queryByTestId("conversation-backlog-panel"),
    ).not.toBeInTheDocument();
  });

  it("starts a new conversation in the same workspace and keeps the item", async () => {
    const navigate = vi.fn();
    const user = await openPanel(navigate);
    await screen.findByText("Fix login");

    await user.click(screen.getByTestId("backlog-send-new-a1"));

    expect(createConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.stringMatching(/^Fix login\n\nUsers see 500\n/),
        workingDir: "/repo",
      }),
    );
    await waitFor(() =>
      expect(attachBacklogConversation).toHaveBeenCalledWith("/repo", "a1", {
        id: "conv-2",
      }),
    );
    expect(removeBacklogItem).not.toHaveBeenCalled();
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
