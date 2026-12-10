import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InteractiveChatBox } from "#/components/features/chat/interactive-chat-box";

vi.mock("#/components/features/chat/custom-chat-input", () => ({
  CustomChatInput: () => <textarea data-testid="chat-input" />,
}));
vi.mock("#/stores/conversation-store", () => ({
  useConversationStore: () => ({
    images: [],
    files: [],
    imagesMarkedUploadAsFile: [],
    clearAllFiles: vi.fn(),
    subConversationTaskId: null,
  }),
}));
vi.mock("#/hooks/use-agent-state", () => ({
  useAgentState: () => ({ curAgentState: "awaiting_user_input" }),
}));
vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => ({ data: { id: "conversation-1" } }),
}));
vi.mock("#/hooks/use-conversation-id", () => ({
  useOptionalConversationId: () => ({ conversationId: "conversation-1" }),
}));
vi.mock("#/hooks/query/use-sub-conversation-task-polling", () => ({
  useSubConversationTaskPolling: () => ({ taskStatus: null }),
}));
vi.mock("#/hooks/chat/use-chat-attachment-upload", () => ({
  useChatAttachmentUpload: () => ({ handleUpload: vi.fn() }),
}));
vi.mock("#/hooks/chat/use-btw-interceptor", () => ({
  useBtwInterceptor: (_id: string, next: unknown) => next,
}));
vi.mock("#/hooks/chat/use-plan-mode-interceptor", () => ({
  usePlanModeInterceptor: (_id: string, _state: unknown, next: unknown) =>
    next,
}));
vi.mock("#/hooks/chat/use-goal-interceptor", () => ({
  useGoalInterceptor: (_id: string, next: unknown) => next,
}));
vi.mock("#/hooks/chat/use-model-interceptor", () => ({
  useModelInterceptor: (_id: string, next: unknown) => next,
}));

describe("InteractiveChatBox", () => {
  it("shows only the composer, with no repository, branch or pull/push bar", () => {
    render(<InteractiveChatBox onSubmit={vi.fn()} />);

    expect(screen.getByTestId("chat-input")).toBeInTheDocument();
    expect(screen.queryByTestId("chat-git-control-bar")).not.toBeInTheDocument();
  });
});
