import { getAcpProviderDisplayName } from "#/constants/acp-providers";
import { getAgentShortCode } from "#/utils/agent-short-code";

interface ConversationAgentTagProps {
  agentKind: "openhands" | "acp" | null | undefined;
  acpServer: string | null | undefined;
}

/** Tiny grey code (cd / cx / oc) naming the agent that runs a conversation. */
export function ConversationAgentTag({
  agentKind,
  acpServer,
}: ConversationAgentTagProps) {
  const code = getAgentShortCode(agentKind, acpServer);
  if (!code) return null;
  return (
    <span
      data-testid="conversation-agent-tag"
      title={getAcpProviderDisplayName(acpServer) ?? undefined}
      className="w-5 shrink-0 rounded-sm bg-surface-raised text-center text-2xs leading-4 text-muted"
    >
      {code}
    </span>
  );
}
