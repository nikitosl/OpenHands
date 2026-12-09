import * as activeStore from "#/api/backend-registry/active-store";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  launchConversation,
  resolveConversationLaunch,
} from "#/hooks/mutation/resolve-conversation-launch";
import AgentServerConversationService from "#/api/conversation-service/agent-server-conversation-service.api";
import AutomationService from "#/api/automation-service/automation-service.api";

const { listAgentProfiles, getAgentProfile } = vi.hoisted(() => ({
  listAgentProfiles: vi.fn(),
  getAgentProfile: vi.fn(),
}));

vi.mock("#/api/agent-profiles-service/agent-profiles-service.api", () => ({
  __esModule: true,
  default: { listProfiles: listAgentProfiles, getProfile: getAgentProfile },
  WELL_KNOWN_DEFAULT_AGENT_PROFILE_NAME: "default",
}));
const REVIEWER = {
  id: "profile-1",
  name: "reviewer",
  agent_kind: "openhands",
  revision: 1,
  llm_profile_ref: "slow",
  mcp_server_refs: null,
};
const CLAUDE = {
  id: "profile-2",
  name: "claude",
  agent_kind: "acp",
  revision: 1,
  llm_profile_ref: null,
  mcp_server_refs: null,
};

function arrange({
  activeId = null as string | null,
  detail = {} as Record<string, unknown>,
} = {}) {
  listAgentProfiles.mockResolvedValue({
    profiles: [REVIEWER, CLAUDE],
    active_agent_profile_id: activeId,
  });
  getAgentProfile.mockImplementation(async (name: string) => ({
    name,
    profile: {
      ...[REVIEWER, CLAUDE].find((p) => p.name === name),
      ...detail,
    },
  }));
}

function launch(
  options: {
    agentProfileId?: string;
    llmProfile?: string;
    isCloud?: boolean;
  } = {},
) {
  return resolveConversationLaunch({
    queryClient: new QueryClient(),
    backendId: "local-1",
    orgId: null,
    isCloud: false,
    ...options,
  });
}

describe("resolveConversationLaunch", () => {
  afterEach(() => vi.resetAllMocks());

  it.each(["profile-1", "missing"])(
    "rejects a missing or archived agent profile %s",
    async (agentProfileId) => {
      arrange({ activeId: "profile-2" });
      await expect(launch({ agentProfileId })).rejects.toThrow(
        "CONVERSATION$NO_ACTIVE_AGENT_PROFILE",
      );
    },
  );

  it("refuses a local launch when no profile is active", async () => {
    arrange();

    await expect(launch()).rejects.toThrow(
      "CONVERSATION$NO_ACTIVE_AGENT_PROFILE",
    );
  });

  it("reports the ACP profile's server for the conversation tag", async () => {
    arrange({ activeId: "profile-2", detail: { acp_server: "claude-code" } });

    await expect(launch()).resolves.toMatchObject({
      agentProfileId: "profile-2",
      agentProfileKind: "acp",
      acpServer: "claude-code",
    });
  });

  it("still launches the profile when its detail cannot be read", async () => {
    arrange({ activeId: "profile-2" });
    getAgentProfile.mockRejectedValue(new Error("boom"));

    await expect(launch()).resolves.toMatchObject({
      agentProfileId: "profile-2",
    });
  });
});

describe("launchConversation", () => {
  afterEach(() => vi.restoreAllMocks());

  it("does not create in a different environment after awaiting profiles", async () => {
    arrange({ activeId: "profile-2" });
    const original = activeStore.getActiveBackend();
    const active = vi
      .spyOn(activeStore, "getActiveBackend")
      .mockReturnValue(original);
    let finish!: (value: {
      profiles: (typeof CLAUDE)[];
      active_agent_profile_id: "profile-2";
    }) => void;
    listAgentProfiles.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const create = vi.spyOn(
      AgentServerConversationService,
      "createConversation",
    );
    const result = launchConversation(
      {
        queryClient: new QueryClient(),
        backendId: original.backend.id,
        orgId: original.orgId,
      },
      {},
    );
    active.mockReturnValue({ ...original, orgId: "different-org" });
    finish({ profiles: [CLAUDE], active_agent_profile_id: "profile-2" });
    await expect(result).rejects.toThrow(
      "CONVERSATION$START_ENVIRONMENT_CHANGED",
    );
    expect(create).not.toHaveBeenCalled();
  });

  describe("automation setup conversations", () => {
    const DATA_CENTER_CAPABILITIES = {
      ready: true,
      triggerKinds: ["cron", "event"],
      eventSources: ["bitbucket_data_center", "jira_dc"],
      eventTypes: [],
      eventTypesBySource: {
        bitbucket_data_center: ["pr:opened"],
        jira_dc: ["jira:issue_updated"],
      },
      triggers: {},
      features: [],
    };

    function arrangeAutomationSetupLaunch() {
      arrange({ activeId: "profile-2" });
      const active = activeStore.getActiveBackend();
      const create = vi
        .spyOn(AgentServerConversationService, "createConversation")
        .mockResolvedValue({ id: "task-1" } as never);
      const getCapabilities = vi.spyOn(AutomationService, "getCapabilities");
      const context = {
        queryClient: new QueryClient(),
        backendId: active.backend.id,
        orgId: active.orgId,
      };
      return { create, getCapabilities, context };
    }

    it("tells the setup assistant what the automation service supports", async () => {
      const { create, getCapabilities, context } =
        arrangeAutomationSetupLaunch();
      getCapabilities.mockResolvedValue(DATA_CENTER_CAPABILITIES);

      await launchConversation(context, {
        initialUserMsg: "Review every pull request in ENG/payments",
        automationSetup: true,
      });

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          automationSetup: true,
          automationSetupCapabilities: DATA_CENTER_CAPABILITIES,
        }),
      );
    });

    it("still starts the setup conversation when the service cannot be asked", async () => {
      const { create, getCapabilities, context } =
        arrangeAutomationSetupLaunch();
      getCapabilities.mockRejectedValue(new Error("404"));

      await launchConversation(context, { automationSetup: true });

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ automationSetupCapabilities: null }),
      );
    });

    it("does not ask the automation service for an ordinary conversation", async () => {
      const { create, getCapabilities, context } =
        arrangeAutomationSetupLaunch();

      await launchConversation(context, { initialUserMsg: "Hello" });

      expect(getCapabilities).not.toHaveBeenCalled();
      expect(create).toHaveBeenCalledWith(
        expect.not.objectContaining({
          automationSetupCapabilities: expect.anything(),
        }),
      );
    });
  });
});
