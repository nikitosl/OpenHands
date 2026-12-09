import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { LlmNotConfiguredBanner } from "#/components/features/home/llm-not-configured-banner";
import { useLlmConfigured } from "#/hooks/use-llm-configured";
import { useNavigation } from "#/context/navigation-context";

vi.mock("#/hooks/use-llm-configured");
vi.mock("#/context/navigation-context");

it("opens agent profiles when a chat has no ACP profile", async () => {
  const navigate = vi.fn();
  vi.mocked(useNavigation).mockReturnValue({
    currentPath: "/",
    conversationId: null,
    isNavigating: false,
    navigate,
  });
  vi.mocked(useLlmConfigured).mockReturnValue({
    isConfigured: false,
    isLoading: false,
  });
  render(<LlmNotConfiguredBanner />);
  await userEvent.click(screen.getByRole("button"));
  expect(navigate).toHaveBeenCalledWith("/settings/agents");
});

it("hides the setup prompt when the ACP profile is ready", () => {
  vi.mocked(useLlmConfigured).mockReturnValue({
    isConfigured: true,
    isLoading: false,
  });
  render(<LlmNotConfiguredBanner />);
  expect(screen.queryByRole("alert")).toBeNull();
});
