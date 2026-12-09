import {
  ServerClient,
  SettingsClient,
} from "@openhands/typescript-client/clients";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEEDED_DEFAULT_BACKEND_ID } from "#/api/backend-registry/default-backend";
import {
  BACKEND_HEALTH_STORAGE_KEY,
  MAX_CONSECUTIVE_FAILURES,
} from "#/api/backend-registry/health-storage";
import {
  __resetHealthStoreForTests,
  resetBackendHealth,
} from "#/api/backend-registry/health-store";
import type { Backend } from "#/api/backend-registry/types";
import { useBackendsHealth } from "#/hooks/query/use-backends-health";

const getSettingsMock = vi.fn();
const getServerInfoMock = vi.fn();

vi.mock("@openhands/typescript-client/clients", () => ({
  ServerClient: vi.fn(function ServerClientMock() {
    return { getServerInfo: getServerInfoMock };
  }),
  SettingsClient: vi.fn(function SettingsClientMock() {
    return { getSettings: getSettingsMock };
  }),
}));

const localBackend: Backend = {
  id: SEEDED_DEFAULT_BACKEND_ID,
  name: "Local",
  host: "http://localhost:18000",
  apiKey: "",
  kind: "local",
};

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  getSettingsMock.mockReset();
  getServerInfoMock.mockReset();
  getServerInfoMock.mockResolvedValue({ version: "1.63.1" });
  vi.mocked(ServerClient).mockClear();
  vi.mocked(SettingsClient).mockClear();
  window.localStorage.clear();
  __resetHealthStoreForTests();
});

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
  __resetHealthStoreForTests();
});

describe("useBackendsHealth", () => {
  it("probes local backends via authenticated settings and compatible server info", async () => {
    getSettingsMock.mockResolvedValue({});

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current[localBackend.id].isConnected).toBe(true),
    );
    expect(getSettingsMock).toHaveBeenCalled();
    expect(getServerInfoMock).toHaveBeenCalled();
  });

  it("reports disconnected when the local backend is below the compatible version floor", async () => {
    getSettingsMock.mockResolvedValue({});
    getServerInfoMock.mockResolvedValue({ version: "1.27.1" });

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    await waitFor(
      () =>
        expect(result.current[localBackend.id]).toMatchObject({
          isConnected: false,
          lastError:
            "Agent Canvas requires agent-server 1.63.1 or newer; this backend is running 1.27.1. Please upgrade the agent-server backend.",
        }),
      // Failing probes now retry a couple of times before settling.
      { timeout: 3000 },
    );
  });

  it("reports disconnected when the local probe throws", async () => {
    getSettingsMock.mockRejectedValue(new Error("ECONNREFUSED"));

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    await waitFor(
      () => expect(result.current[localBackend.id].isConnected).toBe(false),
      { timeout: 3000 },
    );
  });

  it("recovers when a transient first probe fails, then succeeds on retry", async () => {
    // The first probe attempt rejects (agent-server still warming up right
    // after navigation); the quick-retry inside the query function re-probes
    // and succeeds, so the backend reports connected without waiting for the
    // 10s poll — and because the probe ultimately succeeded, zero failures are
    // recorded toward the disabled cap.
    getSettingsMock.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    getSettingsMock.mockResolvedValue({});

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    await waitFor(
      () => expect(result.current[localBackend.id].isConnected).toBe(true),
      { timeout: 3000 },
    );
    expect(result.current[localBackend.id].consecutiveFailures).toBe(0);
    expect(getSettingsMock).toHaveBeenCalledTimes(2);
  });

  it("reports invalid API key when the authenticated local probe returns 401", async () => {
    getSettingsMock.mockRejectedValue(
      Object.assign(new Error("Unauthorized"), {
        name: "HttpError",
        status: 401,
      }),
    );

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    await waitFor(() =>
      expect(result.current[localBackend.id]).toMatchObject({
        isConnected: false,
        lastError: "Invalid API key",
      }),
    );
    expect(getServerInfoMock).not.toHaveBeenCalled();
    // A definitive auth rejection is not retried — it won't self-heal.
    expect(getSettingsMock).toHaveBeenCalledTimes(1);
  });

  it("reports null while the first probe is still in flight", async () => {
    let resolveProbe!: () => void;
    getSettingsMock.mockImplementation(
      () =>
        new Promise<unknown>((resolve) => {
          resolveProbe = () => resolve({});
        }),
    );

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    expect(result.current[localBackend.id].isConnected).toBeNull();

    resolveProbe();
    await waitFor(() =>
      expect(result.current[localBackend.id].isConnected).toBe(true),
    );
  });

  it("does not report a persisted sub-cap failure as disconnected before the first probe of a page load settles", async () => {
    // The failure count lives in localStorage with no TTL. After a reload the
    // backend may well be up again, so its first probe must read as
    // "connecting", not as the previous session's failure.
    window.localStorage.setItem(
      BACKEND_HEALTH_STORAGE_KEY,
      JSON.stringify({
        [localBackend.id]: {
          consecutiveFailures: 2,
          lastError: "Network Error",
          lastFailureAt: 1,
          disabled: false,
        },
      }),
    );
    __resetHealthStoreForTests();
    let resolveProbe!: (value: unknown) => void;
    getSettingsMock.mockReturnValue(
      new Promise((resolve) => {
        resolveProbe = resolve;
      }),
    );

    const { result } = renderHook(
      () => useBackendsHealth([localBackend])[localBackend.id],
      { wrapper },
    );

    await waitFor(() => expect(getSettingsMock).toHaveBeenCalled());
    expect(result.current.isConnected).toBeNull();

    await act(async () => {
      resolveProbe({});
    });
    await waitFor(() => expect(result.current.isConnected).toBe(true));
  });

  it("goes straight from disconnected to connected when a re-probe recovers", async () => {
    const seen: Array<boolean | null> = [];
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    function Observer() {
      const health = useBackendsHealth([localBackend])[localBackend.id];
      if (seen[seen.length - 1] !== health.isConnected) {
        seen.push(health.isConnected);
      }
      return null;
    }

    getSettingsMock.mockRejectedValue(new Error("ECONNREFUSED"));
    render(
      <QueryClientProvider client={client}>
        <Observer />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(seen[seen.length - 1]).toBe(false), {
      timeout: 3000,
    });

    getSettingsMock.mockReset();
    getSettingsMock.mockResolvedValue({});
    await act(async () => {
      await client.refetchQueries({ queryKey: ["backend-health"] });
    });

    await waitFor(() => expect(seen[seen.length - 1]).toBe(true));
    expect(seen.slice(seen.indexOf(false))).toEqual([false, true]);
  });

  it("keeps the failed verdict while a second observer re-probes the errored query", async () => {
    // Live repro of the stuck first-run spinner: the onboarding modal mounts
    // its own useBackendsHealth observer, and TanStack resets an errored
    // query that has no data back to `pending` when the refetch-on-mount
    // fires. Reporting `null` for that in-flight re-probe yanked consumers
    // (the first-run gate) back to "connecting" and unmounted the onboarding
    // screen it had just handed over to. The recorded failure verdict must
    // hold until a probe actually succeeds.
    const seenVerdicts = new Set<boolean | null>();
    let firstProbeSettled = false;
    let latestA: boolean | null = null;
    let latestB: boolean | null = null;
    let latestFailuresA = 0;

    function ObserverA() {
      const health = useBackendsHealth([localBackend])[localBackend.id];
      if (firstProbeSettled) seenVerdicts.add(health.isConnected);
      latestA = health.isConnected;
      latestFailuresA = health.consecutiveFailures;
      return null;
    }

    function ObserverB() {
      const health = useBackendsHealth([localBackend])[localBackend.id];
      latestB = health.isConnected;
      return null;
    }

    getSettingsMock.mockRejectedValue(new Error("ECONNREFUSED"));
    const view = render(<ObserverA />, { wrapper });
    await waitFor(
      () => expect(latestA).toBe(false),
      // The probe's internal quick-retry delays the settle.
      { timeout: 3000 },
    );
    firstProbeSettled = true;

    // A second consumer mounts onto the errored, data-less query — this is
    // exactly what OnboardingModal does. The refetch-on-mount re-runs the
    // probe; the reported verdict must stay `false` throughout.
    const probesBeforeSecondObserver = getSettingsMock.mock.calls.length;
    view.rerender(
      <>
        <ObserverA />
        <ObserverB />
      </>,
    );
    await waitFor(
      () =>
        expect(getSettingsMock.mock.calls.length).toBeGreaterThan(
          probesBeforeSecondObserver,
        ),
      { timeout: 3000 },
    );
    // The re-probe settles into a second recorded failure; waiting for it
    // keeps this test from leaving an in-flight probe whose late failure
    // record would leak into the next test's shared health store.
    await waitFor(() => expect(latestFailuresA).toBe(2), { timeout: 3000 });
    expect(latestA).toBe(false);
    expect(latestB).toBe(false);
    expect(seenVerdicts.has(null)).toBe(false);
  });

  it("records the failure count and last error to the health store after a failed probe", async () => {
    // Arrange
    getSettingsMock.mockRejectedValue(new Error("ECONNREFUSED"));

    // Act
    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });

    // Assert — one failed probe surfaces the new metadata fields on
    // the hook's return value and persists them to localStorage; the
    // disabled flag stays false because we're below the cap.
    await waitFor(
      () =>
        expect(result.current[localBackend.id]).toMatchObject({
          isConnected: false,
          consecutiveFailures: 1,
          lastError: "ECONNREFUSED",
          disabled: false,
        }),
      // Retries settle before a single failure is recorded.
      { timeout: 3000 },
    );
    const persisted = JSON.parse(
      window.localStorage.getItem(BACKEND_HEALTH_STORAGE_KEY) ?? "{}",
    );
    expect(persisted[localBackend.id]).toMatchObject({
      consecutiveFailures: 1,
      disabled: false,
    });
  });

  it("keeps polling every registered local backend", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    getSettingsMock.mockResolvedValue({});
    const secondBackend: Backend = {
      id: "second-local",
      name: "Second local runtime",
      host: "http://127.0.0.1:51000",
      apiKey: "",
      kind: "local",
    };
    const probesOf = (host: string) =>
      vi
        .mocked(SettingsClient)
        .mock.calls.filter(([options]) => options?.host === host).length;
    renderHook(() => useBackendsHealth([localBackend, secondBackend]), {
      wrapper,
    });
    await waitFor(() => {
      expect(probesOf(localBackend.host)).toBe(1);
      expect(probesOf(secondBackend.host)).toBe(1);
    });

    // Act
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65_000);
    });

    // Assert
    expect(probesOf(localBackend.host)).toBeGreaterThan(1);
    expect(probesOf(secondBackend.host)).toBeGreaterThan(1);
  });

  it("does not probe a backend whose disabled state was persisted before the GUI mounted (refresh case)", async () => {
    // Arrange — simulate a prior session that already exhausted retries
    // by seeding localStorage before the hook subscribes.
    window.localStorage.setItem(
      BACKEND_HEALTH_STORAGE_KEY,
      JSON.stringify({
        [localBackend.id]: {
          consecutiveFailures: MAX_CONSECUTIVE_FAILURES,
          lastError: "ECONNREFUSED",
          lastFailureAt: Date.now(),
          disabled: true,
        },
      }),
    );
    __resetHealthStoreForTests();
    getSettingsMock.mockResolvedValue({});

    // Act
    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });
    // Let any microtasks drain so a stray probe would have fired by now.
    await act(async () => {
      await Promise.resolve();
    });

    // Assert — polling is gated off; no probe goes out.
    expect(getSettingsMock).not.toHaveBeenCalled();
    expect(result.current[localBackend.id]).toMatchObject({
      isConnected: false,
      disabled: true,
    });
  });

  it("re-arms polling after the user edits the backend (resetBackendHealth clears the disabled flag)", async () => {
    // Arrange — start from the persisted-disabled state.
    window.localStorage.setItem(
      BACKEND_HEALTH_STORAGE_KEY,
      JSON.stringify({
        [localBackend.id]: {
          consecutiveFailures: MAX_CONSECUTIVE_FAILURES,
          lastError: "ECONNREFUSED",
          lastFailureAt: Date.now(),
          disabled: true,
        },
      }),
    );
    __resetHealthStoreForTests();
    getSettingsMock.mockResolvedValue({});

    const { result } = renderHook(() => useBackendsHealth([localBackend]), {
      wrapper,
    });
    expect(getSettingsMock).not.toHaveBeenCalled();

    // Act — the active-backend-context calls resetBackendHealth when
    // host or apiKey changes; do that directly so we don't have to
    // spin up the whole context.
    act(() => {
      resetBackendHealth(localBackend.id);
    });

    // Assert — a fresh probe fires and the hook reports connected.
    await waitFor(() =>
      expect(result.current[localBackend.id].isConnected).toBe(true),
    );
    expect(getSettingsMock).toHaveBeenCalled();
  });

  it("re-probes a persisted-disabled backend when explicitly asked and clears the stale health entry on success", async () => {
    window.localStorage.setItem(
      BACKEND_HEALTH_STORAGE_KEY,
      JSON.stringify({
        [localBackend.id]: {
          consecutiveFailures: MAX_CONSECUTIVE_FAILURES,
          lastError: "Network Error",
          lastFailureAt: Date.now(),
          disabled: true,
        },
      }),
    );
    __resetHealthStoreForTests();
    getSettingsMock.mockResolvedValue({});

    const { result } = renderHook(
      () => useBackendsHealth([localBackend], { probeDisabledOnce: true }),
      {
        wrapper,
      },
    );

    await waitFor(() =>
      expect(result.current[localBackend.id]).toMatchObject({
        isConnected: true,
        disabled: false,
      }),
    );
    expect(getSettingsMock).toHaveBeenCalled();
    expect(window.localStorage.getItem(BACKEND_HEALTH_STORAGE_KEY)).toBeNull();
  });
});
