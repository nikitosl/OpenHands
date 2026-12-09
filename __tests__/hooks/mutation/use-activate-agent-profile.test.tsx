import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AgentProfilesService from "#/api/agent-profiles-service/agent-profiles-service.api";
import SettingsService from "#/api/settings-service/settings-service.api";
import { useActivateAgentProfile } from "#/hooks/mutation/use-activate-agent-profile";
import { displayErrorToast } from "#/utils/custom-toast-handlers";

vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  __esModule: true,
  default: {
    activateProfile: vi.fn(),
    listProfiles: vi.fn(),
    getProfile: vi.fn(),
  },
}));
vi.mock("#/api/settings-service/settings-service.api", () => ({
  __esModule: true,
  default: { saveSettings: vi.fn(), invalidateCache: vi.fn() },
}));
vi.mock("#/utils/custom-toast-handlers", () => ({
  displayErrorToast: vi.fn(),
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

const useBackend = (kind: "local" | "local") => {
  const active = { backend: { id: "bk-1", kind }, orgId: null };
  useActiveBackendMock.mockReturnValue(active);
  getActiveBackendMock.mockReturnValue(active);
};

const openHandsSummary = {
  id: "prof-oh",
  name: "default",
  agent_kind: "openhands",
  revision: 1,
  llm_profile_ref: "llm",
  mcp_server_refs: null,
};

const acpSummary = {
  id: "prof-acp",
  name: "claude",
  agent_kind: "acp",
  revision: 2,
  llm_profile_ref: null,
  mcp_server_refs: null,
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

const acpDetail = {
  name: "claude",
  profile: {
    agent_kind: "acp",
    id: "prof-acp",
    name: "claude",
    revision: 2,
    mcp_server_refs: null,
    acp_server: "claude-code",
    acp_model: "claude-x",
    acp_session_mode: null,
    acp_prompt_timeout: 60,
    acp_command: null,
    acp_args: null,
  },
};

const activateResponse = {
  id: "prof-oh",
  message: "Profile activated",
  agent_settings_applied: false,
};

const renderActivateHook = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const { result } = renderHook(() => useActivateAgentProfile(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  return { result, invalidateSpy };
};

const activate = async (profileId: string) => {
  const { result, invalidateSpy } = renderActivateHook();
  result.current.mutate(profileId);
  await waitFor(() => expect(result.current.isPending).toBe(false));
  return { result, invalidateSpy };
};

describe("useActivateAgentProfile agent-kind sync (#18883)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useBackend("local");
  });

  it("on local, activation does not write agent_settings", async () => {
    useBackend("local");
    vi.mocked(AgentProfilesService.activateProfile).mockResolvedValue(
      activateResponse,
    );

    await activate("prof-oh");

    expect(AgentProfilesService.activateProfile).toHaveBeenCalledWith(
      "prof-oh",
    );
    expect(AgentProfilesService.listProfiles).not.toHaveBeenCalled();
    expect(AgentProfilesService.getProfile).not.toHaveBeenCalled();
    expect(SettingsService.saveSettings).not.toHaveBeenCalled();
  });
});
