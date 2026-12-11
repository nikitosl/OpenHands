import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "test-utils";
import { HttpError } from "@openhands/typescript-client";
import { HttpClient } from "@openhands/typescript-client/client/http-client";
import { Messages } from "#/components/conversation-events/chat/messages";
import { shouldRenderEvent } from "#/components/conversation-events/chat/event-content-helpers/should-render-event";
import { useEventStore } from "#/stores/use-event-store";
import type {
  ACPElicitationRequestEvent,
  ACPElicitationResponseEvent,
} from "#/types/agent-server/core";

const singleQuestion: ACPElicitationRequestEvent = {
  id: "question-1",
  timestamp: "2026-12-03T12:00:00Z",
  kind: "ACPElicitationRequestEvent",
  source: "agent",
  message: "Which cache should we use?",
  tool_call_id: "tool-1",
  requested_schema: {
    type: "object",
    properties: {
      question_0: {
        type: "string",
        title: "Cache",
        oneOf: [
          {
            const: "Redis",
            title: "Redis",
            description: "Fast, needs a container",
          },
          { const: "SQLite", title: "SQLite", description: "No dependencies" },
        ],
      },
      question_0_custom: { type: "string", title: "Other" },
    },
  },
};

const twoQuestions: ACPElicitationRequestEvent = {
  ...singleQuestion,
  message: "Please answer the following questions.",
  requested_schema: {
    type: "object",
    properties: {
      question_0: {
        type: "string",
        title: "Cache",
        description: "Which cache should we use?",
        oneOf: [
          { const: "Redis", title: "Redis" },
          { const: "SQLite", title: "SQLite" },
        ],
      },
      question_0_custom: { type: "string", title: "Other" },
      question_1: {
        type: "array",
        title: "Checks",
        description: "What should run before release?",
        items: {
          anyOf: [
            { const: "Tests", title: "Tests" },
            { const: "Lint", title: "Lint" },
            { const: "Migrations", title: "Migrations" },
          ],
        },
      },
      question_1_custom: { type: "string", title: "Other" },
    },
  },
};

const responseTo = (
  action: ACPElicitationResponseEvent["action"],
  content: ACPElicitationResponseEvent["content"] = null,
): ACPElicitationResponseEvent => ({
  id: `response-${action}`,
  timestamp: "2026-12-03T12:00:05Z",
  kind: "ACPElicitationResponseEvent",
  source: "user",
  request_id: singleQuestion.id,
  action,
  content,
});

function Transcript({ readOnly = false }: { readOnly?: boolean }) {
  const events = useEventStore((s) => s.events);
  const messages = useEventStore((s) => s.uiEvents);
  return (
    <Messages
      messages={messages.filter(shouldRenderEvent)}
      allEvents={events}
      readOnly={readOnly}
    />
  );
}

let respond: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  useEventStore.getState().clearEventsForConversation("test-conversation-id");
  respond = vi.spyOn(HttpClient.prototype, "post").mockResolvedValue({
    data: { success: true },
    status: 200,
    statusText: "OK",
    headers: {},
  });
});
afterEach(() => vi.restoreAllMocks());

const conversationId = "test-conversation-id";
const requestId = "question-1";

it("renders the question card and hides the answer event itself", () => {
  expect(shouldRenderEvent(singleQuestion)).toBe(true);
  expect(shouldRenderEvent(responseTo("cancel"))).toBe(false);
});

it("answers a single question in one tap", async () => {
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(<Transcript />);

  expect(screen.getByText("Which cache should we use?")).toBeInTheDocument();
  expect(screen.getByText("Fast, needs a container")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /SQLite/ }));

  await waitFor(() =>
    expect(respond).toHaveBeenCalledWith(
      `/api/conversations/${conversationId}/elicitations/${requestId}/respond`,
      {
        action: "accept",
        content: { question_0: "SQLite" },
      },
    ),
  );
});

it("stops showing the session as waiting for an answer once answered", async () => {
  const queryClient = new QueryClient();
  const listKey = ["user", "conversations", 20, "local", null];
  queryClient.setQueryData(listKey, {
    pages: [{ items: [{ id: conversationId, waiting_for_answer: true }] }],
    pageParams: [undefined],
  });
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <Transcript />
    </QueryClientProvider>,
  );

  await userEvent.click(screen.getByRole("button", { name: /SQLite/ }));

  await waitFor(() =>
    expect(
      queryClient.getQueryData<{
        pages: { items: { waiting_for_answer?: boolean }[] }[];
      }>(listKey)?.pages[0].items[0].waiting_for_answer,
    ).toBe(false),
  );
});

it("keeps the session waiting while another question is still open", async () => {
  const queryClient = new QueryClient();
  const listKey = ["user", "conversations", 20, "local", null];
  queryClient.setQueryData(listKey, {
    pages: [{ items: [{ id: conversationId, waiting_for_answer: true }] }],
    pageParams: [undefined],
  });
  const otherQuestion: ACPElicitationRequestEvent = {
    ...singleQuestion,
    id: "question-2",
    timestamp: "2026-12-03T12:00:01Z",
    tool_call_id: "tool-2",
    message: "Which queue should we use?",
    requested_schema: {
      type: "object",
      properties: {
        question_0: {
          type: "string",
          title: "Queue",
          oneOf: [{ const: "Kafka", title: "Kafka" }],
        },
      },
    },
  };
  useEventStore.getState().addEvents([singleQuestion, otherQuestion]);
  renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <Transcript />
    </QueryClientProvider>,
  );

  await userEvent.click(screen.getByRole("button", { name: /SQLite/ }));

  await waitFor(() => expect(respond).toHaveBeenCalled());
  // Let the answer's follow-up cache updates run.
  await new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
  expect(
    queryClient.getQueryData<{
      pages: { items: { waiting_for_answer?: boolean }[] }[];
    }>(listKey)?.pages[0].items[0].waiting_for_answer,
  ).toBe(true);
});

it("does not let a planner question keep the parent session waiting", async () => {
  const queryClient = new QueryClient();
  const listKey = ["user", "conversations", 20, "local", null];
  queryClient.setQueryData(listKey, {
    pages: [{ items: [{ id: conversationId, waiting_for_answer: true }] }],
    pageParams: [undefined],
  });
  const plannerQuestion = {
    ...singleQuestion,
    id: "planner-question",
    isFromPlanningAgent: true,
  } as ACPElicitationRequestEvent;
  useEventStore.getState().addEvents([plannerQuestion]);
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(
    <QueryClientProvider client={queryClient}>
      <Transcript />
    </QueryClientProvider>,
  );

  await userEvent.click(screen.getAllByRole("button", { name: /SQLite/ })[1]);

  await waitFor(() =>
    expect(
      queryClient.getQueryData<{
        pages: { items: { waiting_for_answer?: boolean }[] }[];
      }>(listKey)?.pages[0].items[0].waiting_for_answer,
    ).toBe(false),
  );
});

it("sends own words from the Other field", async () => {
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(<Transcript />);

  await userEvent.type(screen.getByLabelText("Other"), "Memcached");
  await userEvent.click(screen.getByRole("button", { name: "ASK_USER$SEND" }));

  await waitFor(() =>
    expect(respond).toHaveBeenCalledWith(
      `/api/conversations/${conversationId}/elicitations/${requestId}/respond`,
      {
        action: "accept",
        content: { question_0_custom: "Memcached" },
      },
    ),
  );
});

it("collects several questions, including a multi-select, before sending", async () => {
  useEventStore.getState().addEvents([twoQuestions]);
  renderWithProviders(<Transcript />);

  expect(
    screen.getByText("What should run before release?"),
  ).toBeInTheDocument();
  expect(screen.getByText("ELICITATION$PICK_SEVERAL")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("radio", { name: "Redis" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Tests" }));
  await userEvent.click(screen.getByRole("checkbox", { name: "Migrations" }));
  expect(respond).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "ASK_USER$SEND" }));

  await waitFor(() =>
    expect(respond).toHaveBeenCalledWith(
      `/api/conversations/${conversationId}/elicitations/${requestId}/respond`,
      {
        action: "accept",
        content: { question_0: "Redis", question_1: ["Tests", "Migrations"] },
      },
    ),
  );
});

it("skips a question by declining it", async () => {
  useEventStore.getState().addEvents([twoQuestions]);
  renderWithProviders(<Transcript />);

  await userEvent.click(
    screen.getByRole("button", { name: "ELICITATION$SKIP" }),
  );

  await waitFor(() =>
    expect(respond).toHaveBeenCalledWith(
      `/api/conversations/${conversationId}/elicitations/${requestId}/respond`,
      { action: "decline" },
    ),
  );
});

it("shows what was answered and takes no more answers", () => {
  useEventStore.getState().addEvents([
    twoQuestions,
    responseTo("accept", {
      question_0: "Redis",
      question_1: ["Tests", "Migrations"],
    }),
  ]);
  renderWithProviders(<Transcript />);

  expect(screen.getByRole("status")).toHaveTextContent("ASK_USER$ANSWERED");
  expect(screen.getByText("Redis · Tests, Migrations")).toBeInTheDocument();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it.each([
  ["cancel", "ELICITATION$CANCELLED"],
  ["decline", "ELICITATION$SKIPPED"],
] as const)("shows a %s question as closed", (action, status) => {
  useEventStore.getState().addEvents([singleQuestion, responseTo(action)]);
  renderWithProviders(<Transcript />);

  expect(screen.getByRole("status")).toHaveTextContent(status);
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("takes no answer in a read-only view", () => {
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(<Transcript readOnly />);

  expect(screen.getByRole("status")).toHaveTextContent("ASK_USER$WAITING");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

it("says so when the question was already closed on the server", async () => {
  respond.mockRejectedValue(new HttpError(400, "Bad Request", {}));
  useEventStore.getState().addEvents([singleQuestion]);
  renderWithProviders(<Transcript />);

  await userEvent.click(screen.getByRole("button", { name: /Redis/ }));

  expect(await screen.findByRole("alert")).toHaveTextContent(
    "ASK_USER$SUPERSEDED",
  );
});

it("shows a Codex question as the question, with its header above", () => {
  const codexQuestion: ACPElicitationRequestEvent = {
    ...singleQuestion,
    message: "Codex needs your input to continue.",
    requested_schema: {
      type: "object",
      required: ["color"],
      properties: {
        color: {
          type: "string",
          title: "Which color do you prefer?",
          description: "Color",
          oneOf: [{ const: "Blue", title: "Blue" }],
          _meta: { codex: { isOther: true } },
        },
        color_note: {
          type: "string",
          title: "Additional answer or note",
          _meta: { codex: { questionId: "color", role: "user_note" } },
        },
      },
    },
  };
  useEventStore.getState().addEvents([codexQuestion]);
  renderWithProviders(<Transcript />);

  const question = screen.getByText("Which color do you prefer?");
  const header = screen.getByText("Color");
  expect(header.className).toContain("text-xs");
  expect(question.className).not.toContain("text-xs");
});

const questionBlock = (text: string) =>
  screen.getByText(text).closest("[data-testid='elicitation-question']");

it("shows a question's context as plain text above its compact block", () => {
  const longQuestions: ACPElicitationRequestEvent = {
    ...twoQuestions,
    requested_schema: {
      ...twoQuestions.requested_schema,
      properties: {
        ...twoQuestions.requested_schema.properties,
        question_0: {
          ...twoQuestions.requested_schema.properties!.question_0,
          description:
            "Redis needs a container. SQLite needs nothing. Which cache should we use?",
        },
      },
    },
  };
  useEventStore.getState().addEvents([longQuestions]);
  renderWithProviders(<Transcript />);

  const context = screen.getByText(
    "Redis needs a container. SQLite needs nothing.",
  );
  const block = questionBlock("Which cache should we use?");
  expect(block).not.toBeNull();
  expect(block).not.toContainElement(context);
  expect(block).toContainElement(screen.getByRole("radio", { name: "Redis" }));
  expect(block).toContainElement(screen.getAllByLabelText("Other")[0]);
  expect(questionBlock("What should run before release?")).not.toBe(block);
  expect(
    screen.queryByText("Please answer the following questions."),
  ).not.toBeInTheDocument();
});

it("shows a long single question's context above its block", () => {
  useEventStore.getState().addEvents([
    {
      ...singleQuestion,
      message: "Redis needs a container. Which cache should we use?",
    },
  ]);
  renderWithProviders(<Transcript />);

  const context = screen.getByText("Redis needs a container.");
  const block = questionBlock("Which cache should we use?");
  expect(block).not.toBeNull();
  expect(block).not.toContainElement(context);
  expect(block).toContainElement(
    screen.getByRole("button", { name: /SQLite/ }),
  );
});

it("hides Codex's generic heading", () => {
  useEventStore
    .getState()
    .addEvents([
      { ...singleQuestion, message: "Codex needs your input to continue." },
    ]);
  renderWithProviders(<Transcript />);

  expect(
    screen.queryByText("Codex needs your input to continue."),
  ).not.toBeInTheDocument();
});

it("shows each option's preview as text above the question block", () => {
  const dod = "Behaviour\n[ ] A new checkbox\n    (off by default)";
  const mockup = "┌ Box ┐\n└─────┘";
  useEventStore.getState().addEvents([
    {
      ...twoQuestions,
      requested_schema: {
        type: "object" as const,
        properties: {
          question_0: {
            type: "string",
            title: "DoD",
            description: "Approve the DoD?",
            oneOf: [
              {
                const: "Agree",
                title: "Agree",
                _meta: { "_claude/askUserQuestionOption": { preview: dod } },
              },
              { const: "Change", title: "Change" },
            ],
          },
          question_0_custom: { type: "string", title: "Other" },
          question_1: {
            type: "string",
            title: "Mockup",
            description: "Approve the mockup?",
            oneOf: [
              {
                const: "Fine",
                title: "Fine",
                _meta: { "_claude/askUserQuestionOption": { preview: mockup } },
              },
            ],
          },
          question_1_custom: { type: "string", title: "Other" },
        },
      },
    },
  ]);
  renderWithProviders(<Transcript />);

  const dodBlock = questionBlock("Approve the DoD?")!;
  const mockupBlock = questionBlock("Approve the mockup?")!;
  const dodText = screen.getByText(
    (_, element) => element?.tagName === "PRE" && element.textContent === dod,
  );
  const mockupText = screen.getByText(
    (_, element) =>
      element?.tagName === "PRE" && element.textContent === mockup,
  );
  expect(dodBlock).not.toContainElement(dodText);
  expect(
    dodText.compareDocumentPosition(dodBlock) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    mockupText.compareDocumentPosition(dodBlock) &
      Node.DOCUMENT_POSITION_PRECEDING,
  ).toBeTruthy();
  expect(
    mockupText.compareDocumentPosition(mockupBlock) &
      Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    dodText.closest("figure")?.querySelector("figcaption"),
  ).toHaveTextContent("Agree");
  expect(
    mockupText.closest("figure")?.querySelector("figcaption"),
  ).toHaveTextContent("Fine");
});

it("shows a preview and its caption in the card's regular font", () => {
  useEventStore.getState().addEvents([
    {
      ...singleQuestion,
      requested_schema: {
        type: "object" as const,
        properties: {
          question_0: {
            type: "string",
            title: "DoD",
            oneOf: [
              {
                const: "Agree",
                title: "Agree",
                _meta: { "_claude/askUserQuestionOption": { preview: "Text" } },
              },
            ],
          },
        },
      },
    },
  ]);
  renderWithProviders(<Transcript />);

  const preview = screen.getByText("Text");
  const caption = preview.closest("figure")!.querySelector("figcaption")!;
  for (const element of [preview, caption]) {
    expect(element.className).not.toMatch(/font-mono|text-xs/);
  }
  expect(preview).toHaveClass("font-sans");
});

it("keeps the previews once the question is answered", () => {
  const dod = "[ ] Tests\n[ ] Docs";
  useEventStore.getState().addEvents([
    {
      ...singleQuestion,
      requested_schema: {
        type: "object" as const,
        properties: {
          question_0: {
            type: "string",
            title: "DoD",
            oneOf: [
              {
                const: "Agree",
                title: "Agree",
                _meta: { "_claude/askUserQuestionOption": { preview: dod } },
              },
            ],
          },
        },
      },
    },
    responseTo("accept", { question_0: "Agree" }),
  ]);
  renderWithProviders(<Transcript />);

  expect(
    screen.getByText(
      (_, element) => element?.tagName === "PRE" && element.textContent === dod,
    ),
  ).toBeInTheDocument();
});
