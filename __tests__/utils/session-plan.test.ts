import { describe, expect, it } from "vitest";
import type { OpenHandsEvent } from "#/types/agent-server/core";
import { getSessionPlan, getTaskStatePaths } from "#/utils/session-plan";

const planEvent = (id: string, content: string, status: string) =>
  ({
    id,
    timestamp: "2026-12-07T10:00:00",
    source: "agent",
    kind: "ACPPlanEvent",
    entries: [{ content, status, priority: "medium" }],
  }) as unknown as OpenHandsEvent;

describe("getSessionPlan", () => {
  it("uses the latest plan the agent sent", () => {
    const events = [
      planEvent("1", "Draft", "pending"),
      {
        id: "2",
        kind: "MessageEvent",
        source: "agent",
      } as unknown as OpenHandsEvent,
      planEvent("3", "Draft", "completed"),
    ];

    expect(getSessionPlan(events)).toEqual([
      { content: "Draft", status: "completed", priority: "medium" },
    ]);
  });

  it("is empty in a session without a plan", () => {
    expect(getSessionPlan([])).toEqual([]);
  });
});

describe("getTaskStatePaths", () => {
  it("uses plan and handoff artifacts attached to the current conversation", () => {
    expect(
      getTaskStatePaths(
        [
          {
            id: "task",
            title: "Task",
            description: "",
            created_at: "",
            stage: "developing",
            stage_history: [],
            conversations: [
              { id: "40ca8ca9632441dc", title: "", started_at: "" },
            ],
            links: [],
            artifacts: [
              { label: "Plan", path: ".agent/tasks/context/plan.md" },
              { label: "Handoff", path: ".agent/tasks/context/handoff.md" },
            ],
          },
        ],
        "40ca8ca9-6324-41dc",
        [],
      ),
    ).toEqual({
      planPath: ".agent/tasks/context/plan.md",
      handoffPath: ".agent/tasks/context/handoff.md",
    });
  });

  it("falls back to the latest durable task files when no card is attached", () => {
    expect(
      getTaskStatePaths([], "conversation", [
        ".agent/tasks/older/plan.md",
        ".agent/tasks/newer/plan.md",
        ".agent/tasks/newer/handoff.md",
      ]),
    ).toEqual({
      planPath: ".agent/tasks/newer/plan.md",
      handoffPath: ".agent/tasks/newer/handoff.md",
    });
  });
});
