import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  setupConversationPanelTest,
  createMockConversation,
  renderConversationPanel,
} from "./conversation-panel-test-utils";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { useConversationPanelPreferencesStore } from "#/stores/conversation-panel-preferences-store";
import { nestSubConversations } from "#/components/features/conversation-panel/conversation-panel-list-helpers";
import { ExecutionStatus } from "#/types/agent-server/core";

const mockStopConversationMutate = vi.fn();
vi.mock("#/hooks/mutation/use-unified-stop-conversation", () => ({
  useUnifiedPauseConversation: () => ({ mutate: mockStopConversationMutate }),
}));
vi.mock("#/hooks/query/use-resolved-workspaces", () => ({
  useResolvedWorkspaces: () => ({
    workspaces: [
      { id: "ws-empty", name: "Empty Workspace", path: "/workspace/empty" },
    ],
    parents: [],
    isLoading: false,
    isError: false,
    error: null,
  }),
}));
vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: vi.fn(),
  displayErrorToast: vi.fn(),
  TOAST_OPTIONS: {},
}));

describe("nestSubConversations (unit)", () => {
  it("attaches children to their parent and removes them from the top level", () => {
    const parent = createMockConversation({ id: "parent-1" });
    const child = createMockConversation({
      id: "child-1",
      parent_conversation_id: "parent-1",
    });
    const rows = nestSubConversations([parent, child], "updated");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.conversation.id).toBe("parent-1");
    expect(rows[0]?.children.map((c) => c.conversation.id)).toEqual([
      "child-1",
    ]);
  });

  it("nests grandchildren under their child parent instead of dropping them", () => {
    const parent = createMockConversation({ id: "parent-1" });
    const child = createMockConversation({
      id: "child-1",
      parent_conversation_id: "parent-1",
    });
    const grandchild = createMockConversation({
      id: "grandchild-1",
      parent_conversation_id: "child-1",
    });

    const rows = nestSubConversations([parent, child, grandchild], "updated");

    expect(rows).toHaveLength(1);
    expect(rows[0]?.conversation.id).toBe("parent-1");
    expect(rows[0]?.children).toHaveLength(1);
    expect(rows[0]?.children[0]?.conversation.id).toBe("child-1");
    expect(rows[0]?.children[0]?.children[0]?.conversation.id).toBe(
      "grandchild-1",
    );
  });

  it("keeps an orphan child (parent not in the list) as a top-level row", () => {
    const orphan = createMockConversation({
      id: "orphan",
      parent_conversation_id: "unloaded-parent",
    });
    const standalone = createMockConversation({ id: "standalone" });
    const rows = nestSubConversations([orphan, standalone], "updated");
    expect(rows.map((r) => r.conversation.id)).toEqual([
      "orphan",
      "standalone",
    ]);
    expect(rows.every((r) => r.children.length === 0)).toBe(true);
  });

  it("sorts nested children by the requested field while keeping top-level order", () => {
    const parent = createMockConversation({
      id: "p",
      created_at: "2026-01-01T12:00:00.000Z",
      updated_at: "2026-01-01T12:00:00.000Z",
    });
    const older = createMockConversation({
      id: "older-child",
      parent_conversation_id: "p",
      created_at: "2026-01-01T10:00:00.000Z",
      updated_at: "2026-01-01T10:00:00.000Z",
    });
    const newer = createMockConversation({
      id: "newer-child",
      parent_conversation_id: "p",
      created_at: "2026-01-01T11:00:00.000Z",
      updated_at: "2026-01-01T11:00:00.000Z",
    });
    const rows = nestSubConversations([newer, parent, older], "created");
    expect(rows.map((r) => r.conversation.id)).toEqual(["p"]);
    const parentRow = rows.find((r) => r.conversation.id === "p");
    expect(parentRow?.children.map((c) => c.conversation.id)).toEqual([
      "newer-child",
      "older-child",
    ]);
  });

  it("treats conversations without the field (older agent-server) as flat", () => {
    const plain = createMockConversation({ id: "plain" });
    const rows = nestSubConversations([plain], "updated");
    expect(rows).toHaveLength(1);
    expect(rows[0]?.children).toEqual([]);
  });
});

describe("ConversationPanel sub-conversation nesting (chronological)", () => {
  setupConversationPanelTest();

  beforeEach(async () => {
    const parent = createMockConversation({
      id: "parent-conv",
      title: "Parent Conversation",
    });
    const child = createMockConversation({
      id: "child-conv",
      title: "Child Conversation",
      parent_conversation_id: "parent-conv",
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [parent, child],
      next_page_id: null,
    });
    renderConversationPanel();
    await screen.findByText("Parent Conversation");
  });

  it("hides the child from the flat list and shows a toggle on the parent", async () => {
    // Child is nested: it must not render as its own top-level card.
    const cards = screen.getAllByTestId("conversation-card");
    expect(cards).toHaveLength(1);

    expect(
      screen.queryByTestId("conversation-sub-conversations-toggle-parent-conv"),
    ).toBeNull();
  });

  it("expands to reveal the nested child row", async () => {
    const user = userEvent.setup();
    const toggle = screen.getByText("Parent Conversation");
    await user.click(toggle);

    const nested = await screen.findByTestId(
      "conversation-sub-conversations-parent-conv",
    );
    const row = within(nested).getByTestId("sub-conversation-row");
    expect(row).toHaveAttribute("data-conversation-id", "child-conv");
  });

  it("keeps the full conversation card and actions on nested rows", async () => {
    const user = userEvent.setup();
    await user.click(screen.getByText("Parent Conversation"));

    const nested = await screen.findByTestId(
      "conversation-sub-conversations-parent-conv",
    );
    const row = within(nested).getByTestId("sub-conversation-row");
    expect(within(row).getByTestId("conversation-card")).toBeInTheDocument();
    expect(within(row).getByTestId("ellipsis-button")).toBeInTheDocument();
  });
});

describe("ConversationPanel sub-conversation parent row controls", () => {
  setupConversationPanelTest();
  const navigate = vi.fn();

  beforeEach(async () => {
    navigate.mockClear();
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [
        createMockConversation({ id: "parent-conv", title: "Parent" }),
        createMockConversation({
          id: "running-child",
          title: "Running Child",
          parent_conversation_id: "parent-conv",
          execution_status: ExecutionStatus.RUNNING,
        }),
        createMockConversation({
          id: "failed-child",
          title: "Failed Child",
          parent_conversation_id: "parent-conv",
          execution_status: ExecutionStatus.ERROR,
        }),
      ],
      next_page_id: null,
    });
    renderConversationPanel({ navigation: { navigate } });
    await screen.findByText("Parent");
  });

  const parentCard = () =>
    screen
      .getAllByTestId("conversation-card")
      .find((card) => within(card).queryByText("Parent"))!;

  it("has no expand chevron: the parent row itself toggles its children", () => {
    expect(
      screen.queryByTestId("conversation-sub-conversations-toggle-parent-conv"),
    ).toBeNull();
    expect(
      screen.queryByTestId("conversation-sub-conversations-parent-conv"),
    ).toBeNull();
  });

  it("shows one status dot per child, in child order, only while collapsed", async () => {
    const user = userEvent.setup();
    const dots = within(parentCard()).getByTestId(
      "conversation-subtask-dots-parent-conv",
    );
    const childDots = within(dots).getAllByTestId("conversation-subtask-dot");
    expect(childDots.map((dot) => dot.dataset.conversationId)).toEqual([
      "running-child",
      "failed-child",
    ]);
    // Same states the child rows' own dots show: working, needs attention.
    expect(childDots.map((dot) => dot.dataset.status)).toEqual([
      "working",
      "attention",
    ]);

    await user.click(within(parentCard()).getByText("Parent"));

    expect(
      await screen.findByTestId("conversation-sub-conversations-parent-conv"),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId("conversation-subtask-dots-parent-conv"),
    ).toBeNull();
  });

  it("opens an unopened parent and expands its children", async () => {
    const user = userEvent.setup();
    await user.click(within(parentCard()).getByText("Parent"));

    expect(
      await screen.findByTestId("conversation-sub-conversations-parent-conv"),
    ).toBeInTheDocument();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(String(navigate.mock.calls[0][0])).toContain("parent-conv");
  });
});

describe("ConversationPanel sub-conversation open parent row", () => {
  setupConversationPanelTest();
  const navigate = vi.fn();

  beforeEach(async () => {
    navigate.mockClear();
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [
        createMockConversation({ id: "parent-conv", title: "Parent" }),
        createMockConversation({
          id: "child-conv",
          title: "Child",
          parent_conversation_id: "parent-conv",
        }),
      ],
      next_page_id: null,
    });
    renderConversationPanel({
      navigation: { navigate, conversationId: "parent-conv" },
    });
    await screen.findByText("Parent");
  });

  it("stays on the open parent and toggles its children", async () => {
    const user = userEvent.setup();
    await user.click(screen.getByText("Parent"));
    expect(
      await screen.findByTestId("conversation-sub-conversations-parent-conv"),
    ).toBeInTheDocument();

    await user.click(screen.getByText("Parent"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("conversation-sub-conversations-parent-conv"),
      ).toBeNull(),
    );
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("ConversationPanel sub-conversation nesting (grandchildren)", () => {
  setupConversationPanelTest();

  beforeEach(async () => {
    const parent = createMockConversation({
      id: "parent-conv",
      title: "Parent Conversation",
    });
    const child = createMockConversation({
      id: "child-conv",
      title: "Child Conversation",
      parent_conversation_id: "parent-conv",
    });
    const grandchild = createMockConversation({
      id: "grandchild-conv",
      title: "Grandchild Conversation",
      parent_conversation_id: "child-conv",
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [parent, child, grandchild],
      next_page_id: null,
    });
    renderConversationPanel();
    await screen.findByText("Parent Conversation");
  });

  it("reveals a grandchild only after expanding its parent child", async () => {
    const user = userEvent.setup();
    await user.click(screen.getByText("Parent Conversation"));

    const parentRegion = await screen.findByTestId(
      "conversation-sub-conversations-parent-conv",
    );
    expect(
      within(parentRegion).getByTestId("sub-conversation-row"),
    ).toHaveAttribute("data-conversation-id", "child-conv");
    expect(screen.queryByText("Grandchild Conversation")).toBeNull();

    await user.click(within(parentRegion).getByText("Child Conversation"));

    const childRegion = await screen.findByTestId(
      "conversation-sub-conversations-child-conv",
    );
    expect(
      within(childRegion).getByTestId("sub-conversation-row"),
    ).toHaveAttribute("data-conversation-id", "grandchild-conv");
  });
});

describe("ConversationPanel sub-conversation nesting (grouped folders)", () => {
  setupConversationPanelTest();

  beforeEach(async () => {
    useConversationPanelPreferencesStore.setState({
      organizeMode: "grouped",
      groupFolderOrder: [],
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [
        createMockConversation({
          id: "parent-conv",
          title: "Parent Conversation",
          selected_workspace: "/workspace/shared",
        }),
        createMockConversation({
          id: "child-conv",
          title: "Child Conversation",
          parent_conversation_id: "parent-conv",
          selected_workspace: "/workspace/shared",
        }),
      ],
      next_page_id: null,
    });
    renderConversationPanel();
    await screen.findByText("Parent Conversation");
  });

  it("nests the child inside its workspace folder", async () => {
    const folder = await screen.findByTestId(
      "thread-folder-ws--workspace-shared",
    );
    const cards = within(folder).getAllByTestId("conversation-card");
    expect(cards).toHaveLength(1);

    within(folder).getByText("Parent Conversation");
    expect(
      screen.queryByTestId("conversation-sub-conversations-parent-conv"),
    ).toBeNull();
  });

  it("keeps a registered workspace folder that was empty before nesting", async () => {
    expect(
      await screen.findByTestId("thread-folder-ws--workspace-empty"),
    ).toBeInTheDocument();
  });
});

describe("ConversationPanel sub-conversation nesting (cross-folder grouped)", () => {
  setupConversationPanelTest();

  beforeEach(async () => {
    useConversationPanelPreferencesStore.setState({
      organizeMode: "grouped",
      groupFolderOrder: [],
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [
        createMockConversation({
          id: "parent-conv",
          title: "Parent Conversation",
          selected_workspace: "/workspace/alpha",
        }),
        createMockConversation({
          id: "child-conv",
          title: "Child Conversation",
          parent_conversation_id: "parent-conv",
          selected_workspace: "/workspace/beta",
        }),
        createMockConversation({
          id: "grandchild-conv",
          title: "Grandchild Conversation",
          parent_conversation_id: "child-conv",
          selected_workspace: "/workspace/gamma",
        }),
      ],
      next_page_id: null,
    });
    renderConversationPanel();
    await screen.findByText("Parent Conversation");
  });

  it("moves a child out of its own folder and under its parent", async () => {
    const user = userEvent.setup();
    // The child's folder would otherwise contain only the child, so it must
    // disappear rather than render a folder with no top-level rows.
    expect(screen.queryByTestId("thread-folder-ws--workspace-beta")).toBeNull();
    expect(
      screen.queryByTestId("thread-folder-ws--workspace-gamma"),
    ).toBeNull();

    const folder = await screen.findByTestId(
      "thread-folder-ws--workspace-alpha",
    );
    expect(within(folder).getAllByTestId("conversation-card")).toHaveLength(1);

    await user.click(within(folder).getByText("Parent Conversation"));

    const nested = await screen.findByTestId(
      "conversation-sub-conversations-parent-conv",
    );
    expect(within(nested).getByTestId("sub-conversation-row")).toHaveAttribute(
      "data-conversation-id",
      "child-conv",
    );
  });

  it("nests a grandchild from a third folder under its child parent", async () => {
    const user = userEvent.setup();
    const folder = await screen.findByTestId(
      "thread-folder-ws--workspace-alpha",
    );

    await user.click(within(folder).getByText("Parent Conversation"));
    const parentRegion = await screen.findByTestId(
      "conversation-sub-conversations-parent-conv",
    );

    await user.click(within(parentRegion).getByText("Child Conversation"));
    const childRegion = await screen.findByTestId(
      "conversation-sub-conversations-child-conv",
    );
    expect(
      within(childRegion).getByTestId("sub-conversation-row"),
    ).toHaveAttribute("data-conversation-id", "grandchild-conv");
  });
});

describe("ConversationPanel sub-conversation nesting (active child preview)", () => {
  setupConversationPanelTest();

  beforeEach(async () => {
    useConversationPanelPreferencesStore.setState({
      organizeMode: "grouped",
      groupFolderOrder: [],
    });
    // Root is older than the six unrelated rows, so the five-row preview
    // would drop it if only the active child id were force-included.
    const unrelated = Array.from({ length: 6 }, (_, index) =>
      createMockConversation({
        id: `other-${index}`,
        title: `Other Conversation ${index}`,
        selected_workspace: "/workspace/shared",
      }),
    );
    const root = createMockConversation({
      id: "root-conv",
      title: "Root Parent",
      selected_workspace: "/workspace/shared",
    });
    const activeChild = createMockConversation({
      id: "active-child",
      title: "Active Child",
      parent_conversation_id: "root-conv",
      selected_workspace: "/workspace/shared",
    });
    vi.spyOn(
      AgentServerConversationService,
      "searchConversations",
    ).mockResolvedValue({
      items: [...unrelated, root, activeChild],
      next_page_id: null,
    });
    renderConversationPanel({
      navigation: { conversationId: "active-child" },
    });
    await screen.findByText("Other Conversation 0");
  });

  it("keeps the root ancestor of the active child in the folder preview", async () => {
    const folder = await screen.findByTestId(
      "thread-folder-ws--workspace-shared",
    );
    expect(within(folder).getByText("Root Parent")).toBeInTheDocument();

    const row = await within(folder).findByTestId("sub-conversation-row");
    expect(row).toHaveAttribute("data-conversation-id", "active-child");
  });
});
