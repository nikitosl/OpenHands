import type { BacklogItem } from "#/api/backlog-service";
import type { OpenHandsEvent } from "#/types/agent-server/core";
import type { ACPPlanEntry } from "#/types/agent-server/core/events/acp-plan-event";
import { isACPPlanEvent } from "#/types/agent-server/type-guards";

/** The session's current plan: the newest list the agent sent, or none. */
export const getSessionPlan = (events: OpenHandsEvent[]): ACPPlanEntry[] =>
  events.filter(isACPPlanEvent).at(-1)?.entries ?? [];

export interface TaskStatePaths {
  planPath: string | null;
  handoffPath: string | null;
}

const normalizeConversationId = (id: string) =>
  id.toLowerCase().replaceAll("-", "");

const artifactPath = (item: BacklogItem, filename: string) =>
  item.artifacts.find((artifact) => artifact.path?.endsWith(`/${filename}`))
    ?.path ?? null;

/** Finds durable task state for the current conversation, then workspace fallback. */
export function getTaskStatePaths(
  backlog: BacklogItem[],
  conversationId: string | undefined,
  workspaceFiles: string[],
): TaskStatePaths {
  const normalizedId = normalizeConversationId(conversationId ?? "");
  const attachedItem = normalizedId
    ? backlog.find((item) =>
        item.conversations.some(
          (conversation) =>
            normalizeConversationId(conversation.id) === normalizedId,
        ),
      )
    : undefined;

  if (attachedItem) {
    return {
      planPath: artifactPath(attachedItem, "plan.md"),
      handoffPath: artifactPath(attachedItem, "handoff.md"),
    };
  }

  const taskDirectories = workspaceFiles.flatMap((path) => {
    const match = path.match(/^(\.agent\/tasks\/[^/]+)\/(?:plan|handoff)\.md$/);
    return match ? [match[1]] : [];
  });
  const latestDirectory = taskDirectories.at(-1);

  return {
    planPath:
      latestDirectory && workspaceFiles.includes(`${latestDirectory}/plan.md`)
        ? `${latestDirectory}/plan.md`
        : null,
    handoffPath:
      latestDirectory &&
      workspaceFiles.includes(`${latestDirectory}/handoff.md`)
        ? `${latestDirectory}/handoff.md`
        : null,
  };
}
