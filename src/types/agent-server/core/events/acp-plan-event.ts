import { BaseEvent } from "../base/event";

/** One step of an ACP agent's plan (ACP ``PlanEntry``). */
export interface ACPPlanEntry {
  content: string;
  status: "pending" | "in_progress" | "completed";
  priority: "high" | "medium" | "low";
}

/**
 * ACPPlanEvent — the plan an ACP agent (Claude Code's todo list, Codex's
 * plan) keeps for the session. Each event carries the full current list and
 * replaces the previous one.
 */
export interface ACPPlanEvent extends BaseEvent {
  kind: "ACPPlanEvent";
  source: "agent";
  entries: ACPPlanEntry[];
}
