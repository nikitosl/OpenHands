import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";
import SettingsService from "#/api/settings-service/settings-service.api";
import { useSaveAgentProfile } from "#/hooks/mutation/use-save-agent-profile";
import { displayErrorToast } from "#/utils/custom-toast-handlers";

vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  __esModule: true,
  default: {
    saveProfile: vi.fn(),
    listProfiles: vi.fn(),
    getProfile: vi.fn(),
  },
}));
vi.mock("#/api/settings-service/settings-service.api", () => ({
  __esModule: true,
  default: { saveSettings: vi.fn(), invalidateCache: vi.fn() },
}));

const useActiveBackendMock = vi.hoisted(() => vi.fn());
vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => useActiveBackendMock(),
}));

// The sync chain re-reads the registry before each call so a backend or org
// switch mid-flight can abandon the write; drive it from the same values the
// context mock reports.
const getActiveBackendMock = vi.hoisted(() => vi.fn());
vi.mock("#/api/backend-registry/active-store", () => ({
  getActiveBackend: () => getActiveBackendMock(),
}));
vi.mock("#/utils/custom-toast-handlers", () => ({
  displayErrorToast: vi.fn(),
}));

const useBackend = (kind: "local" | "local") => {
  const active = { backend: { id: "bk-1", kind }, orgId: null };
  useActiveBackendMock.mockReturnValue(active);
  getActiveBackendMock.mockReturnValue(active);
};

const acpSummary = {
  id: "prof-acp",
  name: "claude",
  agent_kind: "acp",
  revision: 2,
  llm_profile_ref: null,
  mcp_server_refs: null,
};

const openHandsSummary = {
  id: "prof-oh",
  name: "default",
  agent_kind: "openhands",
  revision: 1,
  llm_profile_ref: "llm",
  mcp_server_refs: null,
};

const acpDetail = {
  name: "claude",
  profile: {
    agent_kind: "acp",
    id: "prof-acp",
    name: "claude",
    revision: 3,
    mcp_server_refs: null,
    acp_server: "claude-code",
    acp_model: "claude-x",
    acp_session_mode: null,
    acp_prompt_timeout: 60,
    acp_command: null,
    acp_args: null,
  },
};

const openHandsDetail = {
  name: "default",
  profile: {
    agent_kind: "openhands",
    id: "prof-oh",
    name: "default",
    revision: 1,
    mcp_server_refs: null,
    llm_profile_ref: "llm",
  },
};

const renderSaveHook = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const { result } = renderHook(() => useSaveAgentProfile(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return { result };
};

const save = async (input: { name: string; profile: unknown }) => {
  const { result } = renderSaveHook();
  result.current.mutate(input as never);
  await waitFor(() => expect(result.current.isPending).toBe(false));
  return { result };
};

describe("useSaveAgentProfile agent-kind sync (#18883)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBackend("local");
  });

  it("on local, saving the active profile does not write agent_settings", async () => {
    useBackend("local");
    vi.mocked(AgentProfilesService.saveProfile).mockResolvedValue({
      name: "claude",
      message: "saved",
    });
    vi.mocked(AgentProfilesService.listProfiles).mockResolvedValue({
      profiles: [acpDetail.name === "claude" ? acpSummary : openHandsSummary],
      active_agent_profile_id: "prof-acp",
    } as never);

    await save({
      name: "claude",
      profile: { agent_kind: "acp", acp_server: "claude-code" },
    });

    expect(AgentProfilesService.saveProfile).toHaveBeenCalledOnce();
    expect(AgentProfilesService.listProfiles).not.toHaveBeenCalled();
    expect(SettingsService.saveSettings).not.toHaveBeenCalled();
  });
});
