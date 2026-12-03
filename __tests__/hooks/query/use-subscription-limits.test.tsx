import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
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
});
