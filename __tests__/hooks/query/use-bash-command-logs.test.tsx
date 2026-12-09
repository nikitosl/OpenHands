/**
 * Tests useBashCommandLogs against the local agent server: it reads the
 * command's output through the conversation's runtime, and surfaces errors
 * as-is because a local server has no sandbox lifecycle to explain them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { HttpError } from "@openhands/typescript-client";
import type { AppConversation } from "#/api/conversation-service/agent-server-conversation-service.types";
import { useBashCommandLogs } from "#/hooks/query/use-bash-command-logs";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const { useUserConversationMock, useActiveBackendMock, listOutputsMock } =
  vi.hoisted(() => ({
    useUserConversationMock: vi.fn(),
    useActiveBackendMock: vi.fn(),
    listOutputsMock: vi.fn(),
  }));

vi.mock("#/hooks/query/use-user-conversation", () => ({
  useUserConversation: (...args: unknown[]) => useUserConversationMock(...args),
}));

vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => useActiveBackendMock(),
}));

vi.mock("#/api/bash-service/bash-service.api", () => ({
  default: { listOutputs: (...args: unknown[]) => listOutputsMock(...args) },
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function setActiveBackend() {
  useActiveBackendMock.mockReturnValue({
    backend: { id: "bk-1", kind: "local" },
    orgId: null,
  });
}

function setConversation(partial: Partial<AppConversation> | null) {
  useUserConversationMock.mockReturnValue({
    data: partial,
    isFetched: true,
    isPending: false,
  });
}

/**
 * What `useUserConversation(null)` really returns: a disabled query, pending
 * forever and never loading. Script automation runs land here because they
 * have no conversation id.
 */
function setNoConversation() {
  useUserConversationMock.mockReturnValue({
    data: undefined,
    isFetched: false,
    isPending: true,
    isLoading: false,
  });
}

beforeEach(() => {
  useUserConversationMock.mockReset();
  useActiveBackendMock.mockReset();
  listOutputsMock.mockReset();
  setActiveBackend();
});

afterEach(() => {
  vi.clearAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("useBashCommandLogs", () => {
  it("fetches the command's output through the conversation's runtime", async () => {
    setConversation({
      conversation_url: "https://runtime.example.com/api/conversations/c1",
      session_api_key: "conversation-key",
    });
    listOutputsMock.mockResolvedValueOnce([
      { kind: "BashOutput", stdout: "hi", stderr: null },
    ]);

    const { result } = renderHook(
      () =>
        useBashCommandLogs({
          conversationId: "conv-1",
          sandboxId: "sb-1",
          bashCommandId: "cmd-1",
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.data).toBeTruthy());
    expect(listOutputsMock).toHaveBeenCalledTimes(1);
    expect(listOutputsMock).toHaveBeenCalledWith(
      "https://runtime.example.com/api/conversations/c1",
      "conversation-key",
      "cmd-1",
    );
    expect(result.current.sandboxIssue).toBeNull();
    expect(result.current.conversationMissing).toBe(false);
  });

  it("fetches through the backend host when the run has no conversation", async () => {
    setNoConversation();
    listOutputsMock.mockResolvedValue([]);

    const { result } = renderHook(
      () =>
        useBashCommandLogs({
          conversationId: null,
          sandboxId: "sb-1",
          bashCommandId: "cmd-1",
        }),
      { wrapper },
    );

    await waitFor(() => expect(listOutputsMock).toHaveBeenCalledTimes(1));
    expect(listOutputsMock).toHaveBeenCalledWith(null, null, "cmd-1");
    expect(result.current.isResolvingConversation).toBe(false);
  });

  it("does not fetch while the modal is closed", () => {
    setNoConversation();

    const { result } = renderHook(
      () =>
        useBashCommandLogs({
          conversationId: null,
          sandboxId: "sb-1",
          bashCommandId: "cmd-1",
          enabled: false,
        }),
      { wrapper },
    );

    expect(listOutputsMock).not.toHaveBeenCalled();
    expect(result.current.isResolvingConversation).toBe(false);
    expect(result.current.sandboxIssue).toBeNull();
  });

  it("surfaces an axios error as-is instead of a sandbox issue", async () => {
    setConversation({ conversation_url: "https://runtime.example.com" });
    const headers = new AxiosHeaders();
    listOutputsMock.mockRejectedValueOnce(
      new AxiosError("Forbidden", "ERR", { headers } as never, null, {
        status: 403,
        data: {},
        statusText: "Forbidden",
        headers,
        config: { headers },
      } as never),
    );

    const { result } = renderHook(
      () =>
        useBashCommandLogs({
          conversationId: "conv-1",
          bashCommandId: "cmd-1",
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.sandboxIssue).toBeNull();
  });

  it("surfaces a shared-client HttpError as-is instead of a sandbox issue", async () => {
    setConversation({ conversation_url: "https://runtime.example.com" });
    listOutputsMock.mockRejectedValueOnce(
      new HttpError(503, "Service Unavailable", {}),
    );

    const { result } = renderHook(
      () =>
        useBashCommandLogs({
          conversationId: "conv-1",
          bashCommandId: "cmd-1",
        }),
      { wrapper },
    );

    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.sandboxIssue).toBeNull();
  });
});
