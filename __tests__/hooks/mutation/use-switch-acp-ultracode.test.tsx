import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { useSwitchAcpUltracode } from "#/hooks/mutation/use-switch-acp-ultracode";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";

vi.mock(
  "#/api/conversation-service/agent-server-conversation-service.api",
  () => ({ default: { switchAcpUltracode: vi.fn() } }),
);

vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  default: {
    listProfiles: vi.fn(),
    getProfile: vi.fn(),
    saveProfile: vi.fn(),
  },
}));

vi.mock("#/api/settings-service/settings-service.api", () => ({
  default: { saveSettings: vi.fn(), invalidateCache: vi.fn() },
}));

const ACTIVE_CLAUDE_PROFILE = {
  id: "id-claude",
  name: "claude",
  revision: 3,
  agent_kind: "acp",
  acp_server: "claude-code",
  acp_model: "opus[1m]",
};

describe("useSwitchAcpUltracode", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(AgentProfilesService.listProfiles).mockResolvedValue({
      profiles: [{ id: "id-claude", name: "claude", agent_kind: "acp" }],
      active_agent_profile_id: "id-claude",
    } as never);
    vi.mocked(AgentProfilesService.getProfile).mockResolvedValue({
      profile: ACTIVE_CLAUDE_PROFILE,
    } as never);
  });

  it("switches dynamic workflows live and keeps the choice for new sessions", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    const { result } = renderHook(() => useSwitchAcpUltracode(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    });

    result.current.mutate({ conversationId: "conv-1", enabled: true });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(
      AgentServerConversationService.switchAcpUltracode,
    ).toHaveBeenCalledWith("conv-1", true);
    expect(AgentProfilesService.saveProfile).toHaveBeenCalledWith("claude", {
      agent_kind: "acp",
      acp_server: "claude-code",
      acp_model: "opus[1m]",
      acp_ultracode: true,
    });
  });
});
