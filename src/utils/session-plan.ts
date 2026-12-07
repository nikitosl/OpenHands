import type { OpenHandsEvent } from "#/types/agent-server/core";
import type { ACPPlanEntry } from "#/types/agent-server/core/events/acp-plan-event";
import { isACPPlanEvent } from "#/types/agent-server/type-guards";

/** The session's current plan: the newest list the agent sent, or none. */
export const getSessionPlan = (events: OpenHandsEvent[]): ACPPlanEntry[] =>
  events.filter(isACPPlanEvent).at(-1)?.entries ?? [];
