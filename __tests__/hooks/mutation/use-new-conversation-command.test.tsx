import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import { useNewConversationCommand } from "#/hooks/mutation/use-new-conversation-command";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";
import { removeStoredConversationMetadata } from "#/api/conversation-metadata-store";

const mockNavigate = vi.fn();

vi.mock("#/context/navigation-context", () => ({
  useNavigation: () => ({
    currentPath: "/conversations/conv-123",
    conversationId: "conv-123",
    isNavigating: false,
    navigate: mockNavigate,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

const { mockToast } = vi.hoisted(() => {
  const mockToast = Object.assign(vi.fn(), {
    loading: vi.fn(),
    dismiss: vi.fn(),
  });
  return { mockToast };
});

vi.mock("react-hot-toast", () => ({
  default: mockToast,
}));

vi.mock("#/utils/custom-toast-handlers", () => ({
  displaySuccessToast: vi.fn(),
  displayErrorToast: vi.fn(),
  TOAST_OPTIONS: { position: "top-right" },
}));

vi.mock("#/hooks/query/use-settings", () => ({
  useSettings: () => ({
    data: { email: "user@example.com", user_consents_to_analytics: true },
  }),
}));

const mockConversation = {
  id: "conv-123",
  title: "Test Conversation",
  selected_repository: null,
  selected_branch: null,
  git_provider: null,
  sandbox_id: "sandbox-abc",
  conversation_version: "V1" as const,
};

vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => ({
    data: mockConversation,
  }),
}));

function makeStartTask(overrides: Record<string, unknown> = {}) {
  return {
    id: "task-789",
    created_by_user_id: null,
    status: "READY",
    detail: null,
    app_conversation_id: "new-conv-999",
    agent_server_url: "http://agent-server.local",
    request: {
      initial_message: null,
      processors: [],
      llm_model: null,
      selected_repository: null,
      selected_branch: null,
      git_provider: null,
      suggested_task: null,
      title: null,
      trigger: null,
      pr_number: [],
      parent_conversation_id: null,
      agent_type: "default",
    },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

/** Every launch runs a saved ACP profile; this one is active. */
const ACTIVE_ACP_PROFILE = {
  id: "acp-1",
  name: "claude",
  agent_kind: "acp",
  revision: 1,
  llm_profile_ref: null,
  mcp_server_refs: null,
};

describe("useNewConversationCommand", () => {
  let queryClient: QueryClient;
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AgentProfilesService, "listProfiles").mockResolvedValue({
      profiles: [ACTIVE_ACP_PROFILE],
      active_agent_profile_id: ACTIVE_ACP_PROFILE.id,
    } as never);
    vi.spyOn(AgentProfilesService, "getProfile").mockResolvedValue({
      name: ACTIVE_ACP_PROFILE.name,
      profile: { ...ACTIVE_ACP_PROFILE, acp_server: "claude-code" },
    } as never);
    queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    removeStoredConversationMetadata("new-conv-999");
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  it("calls createConversation and navigates on success", async () => {
    const readyTask = makeStartTask();
    const createSpy = vi
      .spyOn(AgentServerConversationService, "createConversation")
      .mockResolvedValue(readyTask as never);

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });

    await result.current.mutateAsync();

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalled();
      expect(mockNavigate).toHaveBeenCalledWith("/conversations/new-conv-999");
    });
  });

  it("throws when the start task ends in ERROR", async () => {
    const errorTask = makeStartTask({
      status: "ERROR",
      detail: "Setup failed",
      app_conversation_id: null,
    });

    vi.spyOn(
      AgentServerConversationService,
      "createConversation",
    ).mockResolvedValue(errorTask as never);

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });

    await expect(result.current.mutateAsync()).rejects.toThrow("Setup failed");
  });

  it("navigates to the start task id when no conversation id is reported", async () => {
    const workingTask = makeStartTask({
      status: "WORKING",
      detail: null,
      app_conversation_id: null,
    });

    vi.spyOn(
      AgentServerConversationService,
      "createConversation",
    ).mockResolvedValue(workingTask as never);

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });

    await result.current.mutateAsync();

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/conversations/task-789");
    });
  });

  it("invalidates conversation list queries on success", async () => {
    const readyTask = makeStartTask();

    vi.spyOn(
      AgentServerConversationService,
      "createConversation",
    ).mockResolvedValue(readyTask as never);

    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });

    await result.current.mutateAsync();

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ["user", "conversations"],
      });
      expect(invalidateSpy).toHaveBeenCalledWith({
        queryKey: ["v1-batch-get-app-conversations"],
      });
    });
  });

  it("launches the active agent profile rather than the global settings", async () => {
    const createSpy = vi
      .spyOn(AgentServerConversationService, "createConversation")
      .mockResolvedValue(makeStartTask() as never);

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });
    await result.current.mutateAsync();

    // /new is not a sub-conversation, so only the profile travels.
    expect(createSpy).toHaveBeenCalledWith({
      agentProfileId: "acp-1",
      agentProfileKind: "acp",
      acpServer: "claude-code",
    });
  });

  it("shows a loading toast and dismisses it on success", async () => {
    const readyTask = makeStartTask();

    vi.spyOn(
      AgentServerConversationService,
      "createConversation",
    ).mockResolvedValue(readyTask as never);

    const { result } = renderHook(() => useNewConversationCommand(), {
      wrapper,
    });

    await result.current.mutateAsync();

    await waitFor(() => {
      expect(mockToast.loading).toHaveBeenCalledWith(
        "CONVERSATION$CLEARING",
        expect.objectContaining({ id: "clear-conversation" }),
      );
      expect(mockToast.dismiss).toHaveBeenCalledWith("clear-conversation");
    });
  });
});
