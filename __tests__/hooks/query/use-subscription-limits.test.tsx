import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSubscriptionLimits } from "#/hooks/query/use-subscription-limits";
import { SUBSCRIPTION_LIMITS_COMMAND } from "#/utils/subscription-limits";

const useActiveBackendMock = vi.fn();
vi.mock("#/contexts/active-backend-context", () => ({
  useActiveBackend: () => useActiveBackendMock(),
}));

const useActiveConversationMock = vi.fn();
vi.mock("#/hooks/query/use-active-conversation", () => ({
  useActiveConversation: () => useActiveConversationMock(),
}));

const runCommandMock = vi.fn();
vi.mock("#/hooks/use-bash-command-runner", () => ({
  useBashCommandRunner: () => runCommandMock,
}));

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function sharedWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    client,
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  };
}

const output = (providers: unknown[]) => ({
  exit_code: 0,
  stdout: JSON.stringify({ providers }),
  stderr: "",
});

const CLAUDE_OK = {
  id: "claude",
  plan: "team",
  windows: [{ kind: "five_hour", usedPercent: 2, resetsAt: 1 }],
};

const backend = (kind: "local" | "cloud") => ({ backend: { kind } });

describe("useSubscriptionLimits", () => {
  beforeEach(() => {
    runCommandMock.mockReset();
    runCommandMock.mockResolvedValue({
      exit_code: 0,
      stdout: JSON.stringify({ providers: [] }),
      stderr: "",
    });
    useActiveBackendMock.mockReturnValue(backend("local"));
    useActiveConversationMock.mockReturnValue({
      data: {
        id: "conv-1",
        workspace: { working_dir: " /workspace/project " },
      },
    });
  });

  // The conversation-scoped bash endpoint rejects a cwd outside the
  // conversation workspace with HTTP 422 ("cwd must be inside the
  // conversation workspace").
  it("runs the command inside the conversation workspace", async () => {
    const { result } = renderHook(() => useSubscriptionLimits(), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(runCommandMock).toHaveBeenCalledWith(
      SUBSCRIPTION_LIMITS_COMMAND,
      "/workspace/project",
      30,
    );
  });

  it("stays disabled without a workspace", () => {
    useActiveConversationMock.mockReturnValue({
      data: { id: "conv-1", workspace: null },
    });
    const { result } = renderHook(() => useSubscriptionLimits(), { wrapper });

    expect(result.current.enabled).toBe(false);
    expect(runCommandMock).not.toHaveBeenCalled();
  });

  it("stays disabled on cloud backends", () => {
    useActiveBackendMock.mockReturnValue(backend("cloud"));
    const { result } = renderHook(() => useSubscriptionLimits(), { wrapper });

    expect(result.current.enabled).toBe(false);
    expect(runCommandMock).not.toHaveBeenCalled();
  });

  // Limits are per user, and the Claude usage endpoint refuses after a few
  // quick calls, so chats in different workspaces must share one request.
  it("shares one request between chats in different workspaces", async () => {
    const { wrapper: shared } = sharedWrapper();
    const first = renderHook(() => useSubscriptionLimits(), {
      wrapper: shared,
    });
    await waitFor(() => expect(first.result.current.data).toBeDefined());

    useActiveConversationMock.mockReturnValue({
      data: { id: "conv-2", workspace: { working_dir: "/workspace/other" } },
    });
    const second = renderHook(() => useSubscriptionLimits(), {
      wrapper: shared,
    });

    expect(second.result.current.data).toBeDefined();
    expect(runCommandMock).toHaveBeenCalledTimes(1);
  });

  it("keeps the last known numbers when a re-check is rate limited", async () => {
    const { client, wrapper: shared } = sharedWrapper();
    runCommandMock.mockResolvedValueOnce(output([CLAUDE_OK]));
    const { result } = renderHook(() => useSubscriptionLimits(), {
      wrapper: shared,
    });
    await waitFor(() =>
      expect(result.current.data?.[0].windows).toHaveLength(1),
    );

    runCommandMock.mockResolvedValueOnce(
      output([{ id: "claude", error: "rate_limited" }]),
    );
    await act(() =>
      client.refetchQueries({ queryKey: ["subscription-limits"] }),
    );

    expect(runCommandMock).toHaveBeenCalledTimes(2);
    const [query] = client
      .getQueryCache()
      .findAll({ queryKey: ["subscription-limits"] });
    expect((query.state.data as typeof result.current.data)?.[0]).toMatchObject(
      {
        error: null,
        windows: CLAUDE_OK.windows,
      },
    );
  });

  it("re-checks the limits by itself every five minutes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderHook(() => useSubscriptionLimits(), { wrapper });
      await waitFor(() => expect(runCommandMock).toHaveBeenCalledTimes(1));

      await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));

      expect(runCommandMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
