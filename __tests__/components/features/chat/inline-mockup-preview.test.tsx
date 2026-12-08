import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ConversationService from "#/api/conversation-service/conversation-service.api";
import { ChatMessage } from "#/components/features/chat/chat-message";
import {
  InlineMockupPreview,
  MOCKUP_ESCAPE_MESSAGE,
  extractMockupPaths,
} from "#/components/features/chat/inline-mockup-preview";

const useWorkspaceFileContentMock = vi.fn();

vi.mock("#/hooks/query/use-workspace-file-content", () => ({
  useWorkspaceFileContent: (path: string | null) =>
    useWorkspaceFileContentMock(path),
}));

const MOCKUP = ".agent/tasks/settings-page/mockups/settings.html";
const STATIC_URL = `http://localhost:8005/api/conversations/conv-1/workspace/${MOCKUP}`;
const MOCKUP_HTML = "<!doctype html><button>Save</button><script>1</script>";

function loaded(text = MOCKUP_HTML) {
  return {
    data: {
      path: MOCKUP,
      kind: "text",
      text,
      staticUrl: STATIC_URL,
      mimeType: "text/html",
    },
    isLoading: false,
    isError: false,
  };
}

describe("extractMockupPaths", () => {
  beforeEach(() => {
    ConversationService.setCurrentConversation(null);
  });

  it("finds mockup HTML paths written as inline code", () => {
    expect(
      extractMockupPaths(
        `Clickable mockup: \`${MOCKUP}\` and \`.agent/tasks/x/mockups/a/b.htm\``,
      ),
    ).toEqual([MOCKUP, ".agent/tasks/x/mockups/a/b.htm"]);
  });

  it("reduces absolute paths under the working dir and drops duplicates", () => {
    ConversationService.setCurrentConversation({
      id: "conv-1",
      workspace: { working_dir: "/Users/me/project" },
    } as never);

    expect(
      extractMockupPaths(`\`/Users/me/project/${MOCKUP}\` again \`${MOCKUP}\``),
    ).toEqual([MOCKUP]);
  });

  it("ignores other HTML files, non-HTML mockups, plain text and code blocks", () => {
    expect(
      extractMockupPaths(
        [
          "`index.html` `docs/mockups/a.html`",
          "`.agent/tasks/x/mockups/shot.png`",
          `plain ${MOCKUP}`,
          "```",
          `\`${MOCKUP}\``,
          "```",
        ].join("\n"),
      ),
    ).toEqual([]);
  });
});

describe("InlineMockupPreview", () => {
  beforeEach(() => {
    useWorkspaceFileContentMock.mockReset();
  });

  it("runs the mockup's scripts in an isolated frame", () => {
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);

    expect(useWorkspaceFileContentMock).toHaveBeenCalledWith(MOCKUP);
    const frame = screen.getByTestId("inline-mockup-frame");
    expect(frame).toHaveAttribute("sandbox", "allow-scripts");
    expect(frame).toHaveAttribute("srcdoc", MOCKUP_HTML);
    expect(screen.getByTestId("inline-mockup-preview")).toHaveTextContent(
      MOCKUP,
    );
  });

  it("shows a loading state while the file is read", () => {
    useWorkspaceFileContentMock.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });

    render(<InlineMockupPreview path={MOCKUP} />);

    expect(screen.getByTestId("inline-mockup-loading")).toBeInTheDocument();
    expect(screen.queryByTestId("inline-mockup-frame")).not.toBeInTheDocument();
  });

  it("explains when the file cannot be read", () => {
    useWorkspaceFileContentMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });

    render(<InlineMockupPreview path={MOCKUP} />);

    expect(screen.getByTestId("inline-mockup-error")).toBeInTheDocument();
    expect(screen.queryByTestId("inline-mockup-frame")).not.toBeInTheDocument();
  });

  it("links the file in a new window", () => {
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);

    const link = screen.getByTestId("inline-mockup-open-new-window");
    expect(link).toHaveAttribute("href", STATIC_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("expands over the session and collapses back", async () => {
    const user = userEvent.setup();
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);
    await user.click(screen.getByTestId("inline-mockup-expand"));

    const dialog = screen.getByTestId("inline-mockup-expanded");
    const expandedFrame = within(dialog).getByTestId("inline-mockup-frame");
    expect(expandedFrame).toHaveAttribute("sandbox", "allow-scripts");
    expect(expandedFrame.getAttribute("srcdoc")).toContain(MOCKUP_HTML);

    await user.click(within(dialog).getByTestId("inline-mockup-collapse"));
    expect(
      screen.queryByTestId("inline-mockup-expanded"),
    ).not.toBeInTheDocument();
  });

  it("collapses on Escape", async () => {
    const user = userEvent.setup();
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);
    await user.click(screen.getByTestId("inline-mockup-expand"));
    await user.keyboard("{Escape}");

    expect(
      screen.queryByTestId("inline-mockup-expanded"),
    ).not.toBeInTheDocument();
  });
  it("collapses on Escape pressed inside the expanded mockup", async () => {
    const user = userEvent.setup();
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);
    await user.click(screen.getByTestId("inline-mockup-expand"));
    const dialog = screen.getByTestId("inline-mockup-expanded");
    const expandedFrame = within(dialog).getByTestId(
      "inline-mockup-frame",
    ) as HTMLIFrameElement;
    // The sandboxed frame swallows key presses, so the mockup itself reports
    // Escape to the canvas.
    expect(expandedFrame.getAttribute("srcdoc")).toContain(
      MOCKUP_ESCAPE_MESSAGE,
    );

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: MOCKUP_ESCAPE_MESSAGE,
          source: expandedFrame.contentWindow,
        }),
      );
    });

    expect(
      screen.queryByTestId("inline-mockup-expanded"),
    ).not.toBeInTheDocument();
  });

  it("ignores Escape messages from other frames", async () => {
    const user = userEvent.setup();
    useWorkspaceFileContentMock.mockReturnValue(loaded());

    render(<InlineMockupPreview path={MOCKUP} />);
    await user.click(screen.getByTestId("inline-mockup-expand"));

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: MOCKUP_ESCAPE_MESSAGE,
          source: window,
        }),
      );
    });

    expect(screen.getByTestId("inline-mockup-expanded")).toBeInTheDocument();
  });
});

describe("ChatMessage mockup previews", () => {
  beforeEach(() => {
    ConversationService.setCurrentConversation(null);
    useWorkspaceFileContentMock.mockReset();
    useWorkspaceFileContentMock.mockReturnValue(loaded());
  });

  it("shows a preview under an agent message that names a mockup", () => {
    render(
      <ChatMessage type="agent" message={`Mockup ready: \`${MOCKUP}\``} />,
    );

    const message = screen.getByTestId("agent-message");
    expect(
      within(message).getByTestId("inline-mockup-preview"),
    ).toBeInTheDocument();
  });

  it("shows no preview for user messages or while the agent is streaming", () => {
    const { rerender } = render(
      <ChatMessage type="user" message={`Look at \`${MOCKUP}\``} />,
    );
    expect(
      screen.queryByTestId("inline-mockup-preview"),
    ).not.toBeInTheDocument();

    rerender(
      <ChatMessage
        type="agent"
        message={`Mockup ready: \`${MOCKUP}\``}
        isStreaming
      />,
    );
    expect(
      screen.queryByTestId("inline-mockup-preview"),
    ).not.toBeInTheDocument();
  });
});
