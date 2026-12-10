import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  setupConversationPanelTest,
  createMockConversation,
  renderConversationPanel,
} from "./conversation-panel-test-utils";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { ExecutionStatus } from "#/types/agent-server/core";
import { withConversationTagFlags } from "#/utils/conversation-tag-flags";
import { useConversationPanelPreferencesStore } from "#/stores/conversation-panel-preferences-store";

const { translate } = vi.hoisted(() => ({ translate: (key: string) => key }));
vi.mock("react-i18next", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-i18next")>()),
  useTranslation: () => ({
    t: translate,
    i18n: { language: "en", exists: () => false },
  }),
}));
vi.mock("#/hooks/mutation/use-unified-stop-conversation", () => ({
  useUnifiedPauseConversation: () => ({ mutate: vi.fn() }),
}));
vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: vi.fn(),
  displayErrorToast: vi.fn(),
  TOAST_OPTIONS: {},
}));

const serveConversations = (items: AppConversation[]) => {
  vi.spyOn(
    AgentServerConversationService,
    "searchConversations",
  ).mockResolvedValue({ items, next_page_id: null });
  // Stateful fake so the settle-refetch sees what was written.
  vi.spyOn(
    AgentServerConversationService,
    "updateConversationTagFlags",
  ).mockImplementation(async (conversationId, _currentTags, changes) => {
    const target = items.find(
      (conversation) => conversation.id === conversationId,
    )!;
    target.tags = withConversationTagFlags(target.tags, changes);
    return target;
  });
};

const cardWithTitle = (title: string) =>
  screen
    .getAllByTestId("conversation-card")
    .find((card) => within(card).queryByText(title))!;

const openMenuAndClick = async (
  user: ReturnType<typeof userEvent.setup>,
  title: string,
  action: "archive-button" | "unarchive-button",
) => {
  await user.click(within(cardWithTitle(title)).getByTestId("ellipsis-button"));
  await user.click(screen.getByTestId(action));
};

const archivedIds = () =>
  vi
    .mocked(AgentServerConversationService.updateConversationTagFlags)
    .mock.calls.filter(([, , changes]) => changes.archived === true)
    .map(([conversationId]) => conversationId);

describe("ConversationPanel archiving a conversation with subtasks", () => {
  setupConversationPanelTest();

  it("refuses to archive while a subtask is busy and lists the busy subtasks", async () => {
    const user = userEvent.setup();
    serveConversations([
      createMockConversation({ id: "parent", title: "Parent" }),
      createMockConversation({
        id: "running",
        title: "Running Child",
        parent_conversation_id: "parent",
        execution_status: ExecutionStatus.RUNNING,
        agent_kind: "acp",
        acp_server: "codex",
      }),
      createMockConversation({
        id: "done",
        title: "Done Child",
        parent_conversation_id: "parent",
        execution_status: ExecutionStatus.FINISHED,
      }),
      createMockConversation({
        id: "asking",
        title: "Asking Grandchild",
        parent_conversation_id: "done",
        execution_status: ExecutionStatus.IDLE,
        waiting_for_answer: true,
        agent_kind: "acp",
        acp_server: "opencode",
      }),
    ]);
    renderConversationPanel();
    await screen.findByText("Parent");

    await openMenuAndClick(user, "Parent", "archive-button");

    const modal = await screen.findByTestId("archive-blocked-modal");
    const subtasks = within(modal).getAllByTestId("archive-blocked-subtask");
    expect(subtasks.map((row) => row.dataset.conversationId)).toEqual([
      "running",
      "asking",
    ]);
    expect(subtasks[0]).toHaveTextContent("Running Child");
    expect(subtasks[0]).toHaveTextContent("cx");
    expect(subtasks[0]).toHaveTextContent("AGENT_STATUS$RUNNING_TASK");
    expect(subtasks[1]).toHaveTextContent("oc");
    expect(subtasks[1]).toHaveTextContent("PROJECTS$GROUP_NEEDS_YOU");
    expect(
      AgentServerConversationService.updateConversationTagFlags,
    ).not.toHaveBeenCalled();

    await user.click(within(modal).getByTestId("archive-blocked-ok"));
    expect(screen.queryByTestId("archive-blocked-modal")).toBeNull();
    expect(screen.getByText("Parent")).toBeInTheDocument();
  });

  it("archives the parent together with every descendant when none is busy", async () => {
    const user = userEvent.setup();
    serveConversations([
      createMockConversation({ id: "parent", title: "Parent" }),
      createMockConversation({
        id: "child",
        title: "Child",
        parent_conversation_id: "parent",
      }),
      createMockConversation({
        id: "grandchild",
        title: "Grandchild",
        parent_conversation_id: "child",
        execution_status: ExecutionStatus.PAUSED,
      }),
      createMockConversation({ id: "other", title: "Other" }),
    ]);
    renderConversationPanel();
    await screen.findByText("Parent");

    await openMenuAndClick(user, "Parent", "archive-button");

    await waitFor(() =>
      expect(archivedIds().sort()).toEqual(["child", "grandchild", "parent"]),
    );
    expect(screen.queryByTestId("archive-blocked-modal")).toBeNull();
    await waitFor(() => expect(screen.queryByText("Parent")).toBeNull());
    expect(screen.getByText("Other")).toBeInTheDocument();
  });

  it("archives only the child when a child is archived on its own", async () => {
    const user = userEvent.setup();
    serveConversations([
      createMockConversation({ id: "parent", title: "Parent" }),
      createMockConversation({
        id: "child",
        title: "Child",
        parent_conversation_id: "parent",
      }),
      createMockConversation({
        id: "sibling",
        title: "Sibling",
        parent_conversation_id: "parent",
        execution_status: ExecutionStatus.RUNNING,
      }),
    ]);
    renderConversationPanel();
    await screen.findByText("Parent");
    await user.click(
      screen.getByTestId("conversation-sub-conversations-toggle-parent"),
    );
    await screen.findByText("Child");

    await openMenuAndClick(user, "Child", "archive-button");

    await waitFor(() => expect(archivedIds()).toEqual(["child"]));
    expect(screen.queryByTestId("archive-blocked-modal")).toBeNull();
  });

  it("unarchives the parent together with its archived descendants", async () => {
    const user = userEvent.setup();
    useConversationPanelPreferencesStore.setState({
      showArchivedConversations: true,
    });
    serveConversations([
      createMockConversation({
        id: "parent",
        title: "Parent",
        tags: { archived: "true" },
      }),
      createMockConversation({
        id: "child",
        title: "Child",
        parent_conversation_id: "parent",
        tags: { archived: "true" },
      }),
      createMockConversation({
        id: "grandchild",
        title: "Grandchild",
        parent_conversation_id: "child",
        tags: { archived: "true" },
      }),
    ]);
    renderConversationPanel();
    await screen.findByText("Parent");

    await openMenuAndClick(user, "Parent", "unarchive-button");

    await waitFor(() =>
      expect(
        vi
          .mocked(AgentServerConversationService.updateConversationTagFlags)
          .mock.calls.filter(([, , changes]) => changes.archived === false)
          .map(([conversationId]) => conversationId)
          .sort(),
      ).toEqual(["child", "grandchild", "parent"]),
    );
  });
});
