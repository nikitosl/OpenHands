import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_WORKING_DIR,
  buildConversationWorkingDir,
  getAgentServerBaseUrl,
  getAgentServerFormDefaults,
  getAgentServerSessionApiKey,
  getAgentServerWorkingDir,
  isAuthRequired,
  isAuthRequiredAndMissing,
} from "#/api/agent-server-config";

const ORIGINAL_LOCATION = window.location;

function mockWindowLocation(url: string) {
  Object.defineProperty(window, "location", {
    configurable: true,
    value: new URL(url),
  });
}

function setInjectedKey(value: unknown) {
  (
    window as unknown as Record<string, unknown>
  ).__AGENT_CANVAS_SESSION_API_KEY__ = value;
}

afterEach(() => {
  vi.unstubAllEnvs();
  delete (window as unknown as Record<string, unknown>)
    .__AGENT_CANVAS_SESSION_API_KEY__;
  delete (window as unknown as Record<string, unknown>)
    .__AGENT_CANVAS_AUTH_REQUIRED__;
  Object.defineProperty(window, "location", {
    configurable: true,
    value: ORIGINAL_LOCATION,
  });
});

describe("agent server config", () => {
  it("uses the configured backend URL without rewriting loopback hosts", () => {
    mockWindowLocation("https://work-1.example.dev/settings");
    vi.stubEnv("VITE_BACKEND_BASE_URL", "http://127.0.0.1:8000/");

    expect(getAgentServerBaseUrl()).toBe("http://127.0.0.1:8000");
  });

  it("uses the browser origin when no backend URL is configured", () => {
    mockWindowLocation("https://work-1.example.dev/settings");
    vi.stubEnv("VITE_BACKEND_BASE_URL", "");

    expect(getAgentServerBaseUrl()).toBe("https://work-1.example.dev");
  });

  it("prefills the settings form from environment defaults", () => {
    vi.stubEnv("VITE_BACKEND_BASE_URL", "https://env-agent.example.com/");
    vi.stubEnv("VITE_SESSION_API_KEY", "env-session-key");

    expect(getAgentServerFormDefaults()).toEqual({
      baseUrl: "https://env-agent.example.com",
      sessionApiKey: "env-session-key",
    });
  });

  it("builds conversation working directories below the configured root", () => {
    expect(getAgentServerWorkingDir()).toBe(DEFAULT_WORKING_DIR);
    vi.stubEnv("VITE_WORKING_DIR", "/srv/workspaces/");
    expect(
      buildConversationWorkingDir("4a8dca37-3bf0-48de-a0af-949d711c3d48"),
    ).toBe("/srv/workspaces/4a8dca373bf048dea0af949d711c3d48");
  });

  it("prefers a baked session key and falls back to the runtime-injected key", () => {
    vi.stubEnv("VITE_SESSION_API_KEY", "env-key");
    setInjectedKey("window-key");
    expect(getAgentServerSessionApiKey()).toBe("env-key");

    vi.stubEnv("VITE_SESSION_API_KEY", "");
    expect(getAgentServerSessionApiKey()).toBe("window-key");
  });

  it("ignores blank and non-string runtime keys", () => {
    vi.stubEnv("VITE_SESSION_API_KEY", "");
    setInjectedKey("   ");
    expect(getAgentServerSessionApiKey()).toBeNull();
    setInjectedKey(12345);
    expect(getAgentServerSessionApiKey()).toBeNull();
  });
});

describe("local authentication requirement", () => {
  it("is disabled unless the environment or runtime explicitly requires it", () => {
    expect(isAuthRequired()).toBe(false);
    vi.stubEnv("VITE_AUTH_REQUIRED", "true");
    expect(isAuthRequired()).toBe(true);
  });

  it("accepts the runtime auth-required flag", () => {
    (
      window as unknown as Record<string, unknown>
    ).__AGENT_CANVAS_AUTH_REQUIRED__ = true;
    expect(isAuthRequired()).toBe(true);
  });

  it("reports a missing required key and clears the state once a key exists", () => {
    vi.stubEnv("VITE_AUTH_REQUIRED", "true");
    vi.stubEnv("VITE_SESSION_API_KEY", "");
    expect(isAuthRequiredAndMissing()).toBe(true);
    vi.stubEnv("VITE_SESSION_API_KEY", "baked-key");
    expect(isAuthRequiredAndMissing()).toBe(false);
  });
});
