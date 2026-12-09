import { assertActiveEnvironment } from "#/utils/assert-active-environment";
import { getActiveBackend } from "#/api/backend-registry/active-store";
import type { QueryClient } from "@tanstack/react-query";
import AgentProfilesService, {
  type AgentProfileListResponse,
} from "#/api/agent-profiles-service/agent-profiles-service.api";
import AgentServerConversationService, {
  type CreateConversationOptions,
} from "#/api/conversation-service/agent-server-conversation-service.api";
import type { AppConversationStartTask } from "#/api/conversation-service/agent-server-conversation-service.types";
import AutomationService from "#/api/automation-service/automation-service.api";
import {
  AGENT_PROFILES_QUERY_KEYS,
  AGENT_PROFILES_RETRY_OPTIONS,
  SETUP_QUERY_KEYS,
} from "#/hooks/query/query-keys";
import type { DeploymentCapabilities } from "#/manifests/types";
import i18n from "#/i18n";
import { I18nKey } from "#/i18n/declaration";

export interface ConversationLaunch {
  agentProfileId: string;
  agentProfileKind: "acp";
  acpServer?: string;
}

export interface ResolveConversationLaunchOptions {
  queryClient: QueryClient;
  backendId: string;
  orgId: string | null | undefined;
  /** An explicit profile pick; omitted launches the active profile. */
  agentProfileId?: string;
  /** The LLM profile to run, such as a parent conversation's current model. */
  llmProfile?: string | null;
}

/** Decide which agent profile and LLM a new conversation launches with. */
export async function resolveConversationLaunch(
  options: ResolveConversationLaunchOptions,
): Promise<ConversationLaunch> {
  const { queryClient, backendId, orgId, agentProfileId } = options;
  // Await the list from the shared query cache: a send fired before the home
  // query resolves must still launch from the active profile.
  const agentProfiles: AgentProfileListResponse =
    await queryClient.ensureQueryData({
      queryKey: [...AGENT_PROFILES_QUERY_KEYS.all, backendId, orgId],
      queryFn: AgentProfilesService.listProfiles,
      ...AGENT_PROFILES_RETRY_OPTIONS,
      // A failure here rejects the launch, which reports it.
      meta: { disableToast: true },
    });

  const requestedAgentProfileId =
    agentProfileId ?? agentProfiles.active_agent_profile_id ?? undefined;
  const profile = agentProfiles.profiles.find(
    (p) => p.id === requestedAgentProfileId,
  );
  if (!profile?.id || profile.agent_kind !== "acp") {
    throw new Error(i18n.t(I18nKey.CONVERSATION$NO_ACTIVE_AGENT_PROFILE));
  }
  const detail = await queryClient
    .fetchQuery({
      queryKey: AGENT_PROFILES_QUERY_KEYS.detail(
        backendId,
        orgId,
        profile.name,
      ),
      queryFn: () => AgentProfilesService.getProfile(profile.name),
      ...AGENT_PROFILES_RETRY_OPTIONS,
      meta: { disableToast: true },
    })
    .catch(() => null);
  return {
    agentProfileId: profile.id,
    agentProfileKind: "acp",
    acpServer:
      detail?.profile.agent_kind === "acp"
        ? detail.profile.acp_server
        : undefined,
  };
}

/**
 * What the automation service supports, for the setup assistant's form tool.
 * Shares the setup form's query, so an answer it already holds is reused. A
 * deployment that cannot be asked still gets its conversation.
 */
async function resolveAutomationSetupCapabilities({
  queryClient,
  backendId,
  orgId,
}: ResolveConversationLaunchOptions): Promise<DeploymentCapabilities | null> {
  return queryClient
    .ensureQueryData({
      queryKey: [...SETUP_QUERY_KEYS.capabilities(), backendId, orgId],
      queryFn: () => AutomationService.getCapabilities(),
      retry: false,
      staleTime: 1000 * 60 * 5,
      meta: { disableToast: true },
    })
    .catch(() => null);
}

/** Create a conversation from the resolved launch and record the LLM it runs. */
export async function launchConversation(
  { agentProfileId, llmProfile, ...context }: ResolveConversationLaunchOptions,
  options: CreateConversationOptions,
): Promise<AppConversationStartTask> {
  const requestedEnvironment = getActiveBackend();
  const launch = await resolveConversationLaunch({
    ...context,
    agentProfileId,
    llmProfile,
  });
  const setupCapabilities = options.automationSetup
    ? {
        automationSetupCapabilities:
          await resolveAutomationSetupCapabilities(context),
      }
    : {};
  assertActiveEnvironment(requestedEnvironment);
  return AgentServerConversationService.createConversation({
    ...options,
    ...setupCapabilities,
    ...launch,
  });
}
