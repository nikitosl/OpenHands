import { describe, expect, it, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { EventMessage } from "#/components/conversation-events/chat/event-message";
import { useAgentState } from "#/hooks/use-agent-state";
import { AgentState } from "#/types/agent-state";
import { MessageEvent } from "#/types/agent-server/core";
import { renderWithProviders } from "test-utils";

vi.mock("#/hooks/query/use-config", () => ({
  useConfig: () => ({
    data: {},
  }),
}));

vi.mock("#/hooks/use-agent-state");

vi.mock("#/hooks/use-conversation-id", () => ({
  useOptionalConversationId: () => ({ conversationId: "lead-conversation" }),
  useConversationId: () => ({ conversationId: "lead-conversation" }),
}));

const CHILD_ID = "11111111-2222-3333-4444-555555555555";

// Posted by the agent-server into the lead when a delegated child's run ends
// (`_report_run_to_parent`, `[subtask] {json}\n\n<final response>`).
const subtaskReport = (
  header: Record<string, unknown>,
  finalResponse: string,
  sender: string | null = `conversation:${CHILD_ID.replace(/-/g, "")}`,
): MessageEvent => ({
  id: "subtask-report-1",
  timestamp: "2026-12-10T12:00:00.000Z",
  source: "user",
  sender,
  llm_message: {
    role: "user",
    content: [
      {
        type: "text",
        text: `[subtask] ${JSON.stringify(header)}\n\n${finalResponse}`,
      },
    ],
  },
  activated_skills: [],
  extended_content: [],
});

const HEADER = {
  conversation_id: CHILD_ID,
  title: "Review #1",
  agent: "codex",
  status: "finished",
};

const renderEvent = (event: MessageEvent) =>
  renderWithProviders(
    <EventMessage
      event={event}
      isLastMessage={false}
      isInLast10Actions={false}
    />,
  );

describe("EventMessage - subtask results", () => {
  beforeEach(() => {
    vi.mocked(useAgentState).mockReturnValue({
      curAgentState: AgentState.INIT,
    });
  });

  it("shows a subtask's result as a card with its title, agent, status, result and link", () => {
    renderEvent(
      subtaskReport(
        HEADER,
        "Verdict: changes needed.\n1. Commas are not escaped.",
      ),
    );

    const card = screen.getByTestId("subtask-result-card");
    expect(card).toHaveTextContent("Review #1");
    expect(card).toHaveTextContent("cx");
    expect(card).toHaveTextContent("Commas are not escaped.");
    expect(card).not.toHaveTextContent("[subtask]");
    expect(card).not.toHaveTextContent("conversation_id");
    expect(screen.getByTestId("subtask-result-status")).toHaveAttribute(
      "data-status",
      "finished",
    );
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      `/conversations/${CHILD_ID}`,
    );
  });

  it("names OpenCode and Claude Code by their short codes", () => {
    renderEvent(subtaskReport({ ...HEADER, agent: "opencode" }, "Done."));
    expect(screen.getByTestId("subtask-result-card")).toHaveTextContent("oc");
  });

  it("keeps the status the run ended in", () => {
    renderEvent(subtaskReport({ ...HEADER, status: "error" }, ""));
    expect(screen.getByTestId("subtask-result-status")).toHaveAttribute(
      "data-status",
      "error",
    );
  });

  it("renders a user's own message that merely starts with [subtask] as a normal message", () => {
    renderEvent(subtaskReport(HEADER, "Done.", null));
    expect(screen.queryByTestId("subtask-result-card")).not.toBeInTheDocument();
  });

  it("renders a malformed report as a normal message", () => {
    const event = subtaskReport(HEADER, "Done.");
    event.llm_message.content = [
      { type: "text", text: "[subtask] not json\n\nDone." },
    ];
    renderEvent(event);
    expect(screen.queryByTestId("subtask-result-card")).not.toBeInTheDocument();
  });
});
