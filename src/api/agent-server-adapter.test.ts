import { describe, expect, it, vi } from "vitest";
import { CANVAS_UI_CLIENT_TOOL_NAME } from "#/constants/canvas-ui";
import { LAUNCH_CHILD_CONVERSATION_TOOL_NAME } from "#/constants/child-conversation";
import { REQUEST_SECRET_TOOL_NAME } from "#/constants/secret-request";
import { DEFAULT_SETTINGS } from "#/services/settings";
import type { Settings } from "#/types/settings";
import {
  ACP_SERVER_TAG_KEY,
  AGENT_CANVAS_SOURCE,
  CLIENT_SOURCE_TAG_KEY,
  CONVERSATION_TITLE_PROMPT,
  buildStartConversationRequest,
  buildStartPlanningConversationRequest,
  buildPlanningConversationRequest,
  toConversationPage,
} from "./agent-server-adapter";
import SettingsService from "./settings-service/settings-service.api";
import AgentProfilesService from "./agent-profiles-service/agent-profiles-service.api";

vi.mock("./settings-service/settings-service.api", () => ({
  default: { getSettingsForConversation: vi.fn() },
}));
vi.mock("./secrets-service", () => ({
  SecretsService: { getSecrets: vi.fn().mockResolvedValue([]) },
}));
vi.mock("./agent-profiles-service/agent-profiles-service.api", () => ({
  default: { listProfiles: vi.fn(), getProfile: vi.fn() },
}));
vi.mock("./profiles-service/profiles-service.api", () => ({
  default: { getProfile: vi.fn() },
}));

function makeSettings(agentSettings: Settings["agent_settings"]): Settings {
  return {
    ...DEFAULT_SETTINGS,
    agent_settings: agentSettings,
    conversation_settings: {
      confirmation_mode: false,
      security_analyzer: null,
      max_iterations: 20,
    },
  };
}

describe("buildStartConversationRequest", () => {
  it("asks the title model for a semantic title of at most three words", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
    });

    expect(payload.autotitle).toBe(true);
    expect(payload.prompt).toBe(CONVERSATION_TITLE_PROMPT);
    expect(payload.prompt).toContain("one to three words");
    expect(payload.prompt).toContain("Do not copy or truncate");
  });

  it("asks for an ACP title without a title model (the agent's own CLI makes it)", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "acp" }),
      agentProfileId: "profile-acp",
      agentProfileKind: "acp",
    });

    expect(payload.autotitle).toBe(true);
    expect(payload.prompt).toBe(CONVERSATION_TITLE_PROMPT);
  });

  it("generates an ACP title when a dedicated title model is available", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "acp" }),
      agentProfileId: "profile-acp",
      agentProfileKind: "acp",
      titleLlmProfile: "Titles",
    });

    expect(payload.autotitle).toBe(true);
    expect(payload.prompt).toBe(CONVERSATION_TITLE_PROMPT);
  });

  it("starts the planner with the selected ACP profile in plan mode", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/workspace/project",
      parentConversationId: "parent-1",
      initialMessage: "Design the fix",
    });
    expect(payload).toMatchObject({
      agent_profile_id: "parent-acp",
      agent_launch_additions: {
        acp_session_mode: "plan",
        system_message_suffix_append: expect.stringContaining("PLAN.md"),
      },
    });
    expect(payload).not.toHaveProperty("agent");
    expect(payload.initial_message).toBeDefined();
  });

  it("links the local planner to its parent server-side so the relationship survives storage loss", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/workspace/project",
      parentConversationId: "parent-1",
    });

    // The agent-server derives the parent's `sub_conversation_ids` from this,
    // which is what makes the planner recoverable without localStorage.
    expect(payload.parent_conversation_id).toBe("parent-1");
  });

  it("requests DockerExecutionWorkspace for the planner on Docker execution servers", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/workspace",
      parentConversationId: "parent-1",
      executionRuntime: "docker",
    });

    expect(payload.workspace).toEqual({
      kind: "DockerExecutionWorkspace",
      working_dir: "/workspace",
    });
  });

  it("defaults the planner to LocalWorkspace when executionRuntime is not docker", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/host/workspace/project",
      parentConversationId: "parent-1",
    });

    expect(payload.workspace).toEqual({
      kind: "LocalWorkspace",
      working_dir: "/host/workspace/project",
    });
  });

  it("defaults the planner's max_iterations to 500 when not provided", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/workspace/project",
      parentConversationId: "parent-1",
    });

    expect(payload.max_iterations).toBe(500);
  });

  it("uses the caller-provided max_iterations instead of the hardcoded default", () => {
    const payload = buildStartPlanningConversationRequest({
      agentProfileId: "parent-acp",
      workingDir: "/workspace/project",
      parentConversationId: "parent-1",
      maxIterations: 250,
    });

    expect(payload.max_iterations).toBe(250);
  });

  it("omits local planner helper conversations from paginated conversation results", () => {
    const page = toConversationPage({
      items: [
        {
          id: "main-1",
          created_at: "2024-01-01T00:00:00.000Z",
          updated_at: "2024-01-01T00:00:00.000Z",
          execution_status: "idle",
          tags: {},
        },
        {
          id: "plan-1",
          created_at: "2024-01-01T00:00:00.000Z",
          updated_at: "2024-01-01T00:00:00.000Z",
          execution_status: "idle",
          tags: { plannerparent: "main-1" },
        },
      ],
    });

    expect(page.items.map((item) => item.id)).toEqual(["main-1"]);
  });

  it("loads a catalog skill the opening slash command invokes", () => {
    // An automation card fills the chat input with the skill's own command
    // (`findAutomationCommand`), and most of the catalog's slash commands
    // belong to skills a profile does not select — without this the card
    // would silently do nothing.
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
      query: "/standup-digest:setup",
    });

    expect(
      payload.agent_launch_additions?.skills?.map((skill) => skill.name),
    ).toEqual(["slack-standup-digest"]);
  });
  it("does not admit a skill named mid-sentence rather than invoked", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
      query: "tell me what /standup-digest:setup would do",
    });

    expect(payload.agent_launch_additions).toBeUndefined();
  });

  it("sends the enabled catalog skills to an ACP agent, which has no profile skill selection", () => {
    const payload = buildStartConversationRequest({
      settings: {
        ...makeSettings({ agent_kind: "acp" }),
        enabled_skills: ["openhands-automation", "github"],
        disabled_skills: ["github"],
      },
      agentProfileId: "profile-acp",
      agentProfileKind: "acp",
    });

    expect(
      payload.agent_launch_additions?.skills?.map((skill) => skill.name),
    ).toEqual(["openhands-automation"]);
  });

  it("sends no skills to an ACP agent when none are enabled", () => {
    const payload = buildStartConversationRequest({
      settings: { ...makeSettings({ agent_kind: "acp" }), enabled_skills: [] },
      agentProfileId: "profile-acp",
      agentProfileKind: "acp",
    });

    expect(payload.agent_launch_additions).toBeUndefined();
  });

  it("does not send the enabled catalog to an OpenHands profile, which selects its own", () => {
    const payload = buildStartConversationRequest({
      settings: {
        ...makeSettings({ agent_kind: "openhands" }),
        enabled_skills: ["openhands-automation"],
      },
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
    });

    expect(payload.agent_launch_additions).toBeUndefined();
  });
});

describe("buildStartConversationRequest — execution runtime", () => {
  it("requests DockerExecutionWorkspace from Docker execution servers", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      workingDir: "/host/workspace",
      executionRuntime: "docker",
    });

    expect(payload.workspace).toEqual({
      kind: "DockerExecutionWorkspace",
      working_dir: "/workspace",
    });
    expect(payload.worktree).toBe(false);
  });

  it("keeps LocalWorkspace for local and older servers", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      workingDir: "/host/workspace",
    });

    expect(payload.workspace).toEqual({
      kind: "LocalWorkspace",
      working_dir: "/host/workspace",
    });
  });
});

describe("buildPlanningConversationRequest", () => {
  it("uses the active ACP profile for a parent without a saved selection and rejects stale selections", async () => {
    vi.mocked(AgentProfilesService.listProfiles).mockResolvedValue({
      active_agent_profile_id: "active",
      profiles: [
        { id: "active", name: "agent", agent_kind: "acp", revision: 1 },
      ],
    } as Awaited<ReturnType<typeof AgentProfilesService.listProfiles>>);
    vi.mocked(SettingsService.getSettingsForConversation).mockResolvedValue({
      agentSettings: {},
      conversationSettings: { max_iterations: 245 },
      secretsEncrypted: false,
      skillEnablement: {},
    } as Awaited<
      ReturnType<typeof SettingsService.getSettingsForConversation>
    >);
    const options = { workingDir: "/tmp/work", parentConversationId: "parent" };
    expect(await buildPlanningConversationRequest(options)).toMatchObject({
      agent_profile_id: "active",
      max_iterations: 245,
    });
    await expect(
      buildPlanningConversationRequest({
        ...options,
        parentAgentProfileId: "gone",
      }),
    ).rejects.toThrow("ACP");
  });
});

describe("buildStartConversationRequest — agentProfileId path", () => {
  it("sends agent_profile_id and omits agent_settings (mutually exclusive)", () => {
    const settings = makeSettings({
      agent_kind: "openhands",
      llm: { model: "litellm_proxy/openai/gpt-5.5", api_key: "sk-test" },
    });

    const payload = buildStartConversationRequest({
      settings,
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
    });

    expect(payload.agent_profile_id).toBe("profile-xyz");
    expect(payload.agent_settings).toBeUndefined();
    expect(payload.agent_launch_additions).toBeUndefined();
    expect(payload.client_tools.map((tool) => tool.name)).toEqual([
      CANVAS_UI_CLIENT_TOOL_NAME,
      LAUNCH_CHILD_CONVERSATION_TOOL_NAME,
      REQUEST_SECRET_TOOL_NAME,
    ]);
  });

  it("carries a per-launch LLM override", () => {
    const payload = buildStartConversationRequest({
      settings: makeSettings({ agent_kind: "openhands" }),
      agentProfileId: "profile-xyz",
      agentProfileKind: "openhands",
      llmProfileOverride: "fast",
    });

    expect(payload.agent_launch_additions).toEqual({
      llm_profile_ref: "fast",
    });
  });
  it("stamps the launched ACP profile's server as the ACP server tag", () => {
    const tagsFor = (
      agentProfileKind: "acp" | "openhands",
      acpServer?: string,
    ) =>
      buildStartConversationRequest({
        // Global settings name another ACP server; the profile decides.
        settings: makeSettings({ agent_kind: "acp", acp_server: "codex" }),
        agentProfileId: "profile-xyz",
        agentProfileKind,
        acpServer,
      }).tags;

    expect(tagsFor("acp", "claude-code")).toEqual({
      [ACP_SERVER_TAG_KEY]: "claude-code",
      [CLIENT_SOURCE_TAG_KEY]: AGENT_CANVAS_SOURCE,
    });
    expect(tagsFor("openhands")).toEqual({
      [CLIENT_SOURCE_TAG_KEY]: AGENT_CANVAS_SOURCE,
    });
  });
});
