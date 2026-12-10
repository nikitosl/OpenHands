import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "test-utils";
import { ConversationBacklogRail } from "#/components/features/conversation/conversation-backlog-rail";
import { useBacklog } from "#/hooks/query/use-backlog";
import type { BacklogItem } from "#/api/backlog-service";
import { useConversationStore } from "#/stores/conversation-store";

const {
  loadBacklog,
  addBacklogItem,
  removeBacklogItem,
  attachBacklogConversation,
  updateBacklogItem,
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
  updateBacklogItem: vi.fn(),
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
  updateBacklogItem,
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

function RailHarness() {
  const backlog = useBacklog("/repo");
  return <ConversationBacklogRail workingDir="/repo" backlog={backlog} />;
}

describe("ConversationBacklogRail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    conversationState.value = { id: "conv-1", selected_workspace: "/repo" };
    archivedState.value = false;
    loadBacklog.mockResolvedValue([ITEM, IN_REVIEW, SHIPPED]);
    addBacklogItem.mockResolvedValue([ITEM, IN_REVIEW, SHIPPED, OTHER]);
    updateBacklogItem.mockResolvedValue([ITEM, IN_REVIEW, SHIPPED]);
    send.mockResolvedValue({ queued: false });
    useConversationStore.setState({ messageToSend: null });
  });

  it("shows the full backlog inline: add field, stage groups and send actions", async () => {
    renderWithProviders(<RailHarness />);

    const panel = await screen.findByTestId("conversation-backlog-panel");
    expect(panel).not.toHaveClass("absolute");
    expect(
      within(panel).queryByRole("button", { name: "BUTTON$CLOSE" }),
    ).toBeNull();
    expect(within(panel).getByTestId("backlog-new-task")).toBeInTheDocument();
    expect(await within(panel).findByText("Fix login")).toBeInTheDocument();
    expect(
      within(panel).getByTestId("backlog-group-backlog"),
    ).toBeInTheDocument();
    expect(within(panel).getByTestId("backlog-select-a1")).toBeInTheDocument();
    expect(
      within(panel).getByTestId("backlog-group-done-toggle"),
    ).toBeInTheDocument();
  });

  it("adds a task from the rail", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RailHarness />);

    await user.type(
      await screen.findByTestId("backlog-new-task"),
      "Write docs",
    );
    await user.click(screen.getByTestId("backlog-add-submit"));

    await waitFor(() =>
      expect(addBacklogItem).toHaveBeenCalledWith(
        "/repo",
        expect.objectContaining({ title: "Write docs" }),
      ),
    );
  });

  it("expands and collapses an item in place", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RailHarness />);

    await user.click(await screen.findByTestId("backlog-item-c3"));
    const details = screen.getByTestId("backlog-details-c3");
    expect(
      within(details).getByText("React to incoming messages"),
    ).toBeInTheDocument();
    expect(screen.queryByTestId("conversation-backlog-details")).toBeNull();

    await user.click(screen.getByTestId("backlog-item-c3"));
    expect(screen.queryByTestId("backlog-details-c3")).toBeNull();
  });

  it("attaches files to a new task and lets one be removed before adding", async () => {
    const user = userEvent.setup();
    const shot = new File(["png"], "shot.png", { type: "image/png" });
    const log = new File(["log"], "log.txt", { type: "text/plain" });
    renderWithProviders(<RailHarness />);

    await user.type(await screen.findByTestId("backlog-new-task"), "Fix export");
    await user.upload(screen.getByTestId("backlog-new-task-files"), [shot, log]);
    await user.click(
      screen.getByRole("button", {
        name: "CONVERSATION$BACKLOG_REMOVE_ATTACHMENT",
        description: "log.txt",
      }),
    );
    await user.click(screen.getByTestId("backlog-add-submit"));

    await waitFor(() =>
      expect(addBacklogItem).toHaveBeenCalledWith("/repo", {
        title: "Fix export",
        description: "",
        files: [shot],
      }),
    );
  });

  it("edits a queued item in place and attaches a file to it", async () => {
    const user = userEvent.setup();
    const csv = new File(["1,2"], "big.csv", { type: "text/csv" });
    loadBacklog.mockResolvedValue([
      { ...ITEM, artifacts: [{ label: "old.txt", path: "old.txt" }] },
      IN_REVIEW,
    ]);
    renderWithProviders(<RailHarness />);

    await user.click(await screen.findByTestId("backlog-item-a1"));
    const details = screen.getByTestId("backlog-details-a1");
    await user.click(within(details).getByRole("button", { name: "BUTTON$EDIT" }));
    const title = within(details).getByTestId("backlog-edit-title");
    await user.clear(title);
    await user.type(title, "Fix login on Safari");
    await user.click(
      within(details).getByRole("button", {
        name: "CONVERSATION$BACKLOG_REMOVE_ATTACHMENT",
        description: "old.txt",
      }),
    );
    await user.upload(within(details).getByTestId("backlog-edit-files"), csv);
    await user.click(within(details).getByRole("button", { name: "BUTTON$SAVE" }));

    await waitFor(() =>
      expect(updateBacklogItem).toHaveBeenCalledWith("/repo", "a1", {
        title: "Fix login on Safari",
        description: "Users see 500",
        artifacts: [],
        files: [csv],
      }),
    );
    expect(within(details).queryByTestId("backlog-edit-title")).toBeNull();
  });

  it("offers no editing once the agent has taken the item", async () => {
    const user = userEvent.setup();
    renderWithProviders(<RailHarness />);

    await user.click(await screen.findByTestId("backlog-item-c3"));

    expect(
      within(screen.getByTestId("backlog-details-c3")).queryByRole("button", {
        name: "BUTTON$EDIT",
      }),
    ).toBeNull();
  });
});
