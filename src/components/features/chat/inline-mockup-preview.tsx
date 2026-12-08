import React from "react";
import { Maximize2, Minimize2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import ConversationService from "#/api/conversation-service/conversation-service.api";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { I18nKey } from "#/i18n/declaration";
import LinkExternalIcon from "#/icons/link-external.svg?react";
import { toFilesTabPath } from "#/utils/path-utils";
import { cn } from "#/utils/utils";

// Agents keep UI mockups under `.agent/tasks/<task>/mockups/` (harness
// convention), so only those HTML files become inline previews; any other
// HTML path stays a plain Files-tab link.
const MOCKUP_PATH = /^\.agent\/tasks\/[^/]+\/mockups\/.+\.html?$/i;

/** Mockup HTML paths the message names as inline code, in order, deduped. */
export function extractMockupPaths(message: string): string[] {
  const workingDir =
    ConversationService.getCurrentConversation()?.workspace?.working_dir;
  const withoutFences = message.replace(/```[\s\S]*?(```|$)/g, "");
  const paths: string[] = [];
  for (const [, candidate] of withoutFences.matchAll(/`([^`\n]+)`/g)) {
    const path = toFilesTabPath(candidate, workingDir).replace(/^\.\//, "");
    if (MOCKUP_PATH.test(path) && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

/** What an expanded mockup posts to the canvas when Escape is pressed in it. */
export const MOCKUP_ESCAPE_MESSAGE = "openhands-mockup-escape";

// Key presses inside the sandboxed frame never reach the canvas, so the
// expanded copy reports Escape itself; the dialog then collapses as usual.
const ESCAPE_BRIDGE = `<script>addEventListener("keydown",function(e){if(e.key==="Escape")parent.postMessage(${JSON.stringify(MOCKUP_ESCAPE_MESSAGE)},"*")})</script>`;

const iconButtonClass =
  "flex items-center justify-center w-6.5 h-6.5 rounded-file-action hover:bg-interactive-hover cursor-pointer text-contrast";

function MockupCard({
  path,
  expanded,
  onToggleExpanded,
}: {
  path: string;
  expanded: boolean;
  onToggleExpanded: () => void;
}) {
  const { t } = useTranslation("openhands");
  const { data, isLoading, isError } = useWorkspaceFileContent(path);
  const html = data?.kind === "text" ? data.text : null;
  const frameRef = React.useRef<HTMLIFrameElement>(null);

  React.useEffect(() => {
    if (!expanded) return undefined;
    const handleMessage = (event: MessageEvent) => {
      if (
        event.data === MOCKUP_ESCAPE_MESSAGE &&
        event.source !== null &&
        event.source === frameRef.current?.contentWindow
      ) {
        onToggleExpanded();
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [expanded, onToggleExpanded]);
  // Cloud backends return a `data:` URL, which browsers refuse to open as a
  // top-level page.
  const newWindowUrl =
    data && !data.staticUrl.startsWith("data:") ? data.staticUrl : null;

  let body: React.ReactNode;
  if (html !== null) {
    // `allow-scripts` without `allow-same-origin`: the mockup's clicks work,
    // but it runs in an opaque origin with no access to the canvas page, its
    // cookies or storage. The flip side is that sibling files (CSS, images)
    // don't load, so mockups must be self-contained.
    body = (
      <iframe
        ref={frameRef}
        title={path}
        srcDoc={expanded ? html + ESCAPE_BRIDGE : html}
        sandbox="allow-scripts"
        data-testid="inline-mockup-frame"
        className="h-full w-full border-0 bg-white"
      />
    );
  } else if (isLoading) {
    body = (
      <div
        data-testid="inline-mockup-loading"
        className="flex h-full items-center justify-center text-sm text-muted"
      >
        {t(I18nKey.CHAT$MOCKUP_LOADING)}
      </div>
    );
  } else if (isError || data) {
    body = (
      <div
        data-testid="inline-mockup-error"
        className="flex h-full items-center justify-center p-6 text-center text-sm text-status-error"
      >
        {t(I18nKey.CHAT$MOCKUP_LOAD_ERROR)}
      </div>
    );
  }

  const toggleLabel = expanded
    ? t(I18nKey.CHAT$MOCKUP_COLLAPSE)
    : t(I18nKey.CHAT$MOCKUP_EXPAND);

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-lg border border-border-subtle bg-white",
        expanded ? "h-full w-full" : "h-114",
      )}
    >
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border-subtle bg-surface-raised pl-3 pr-1.5 text-xs">
        <span className="font-semibold text-foreground">
          {t(I18nKey.CHAT$MOCKUP_LABEL)}
        </span>
        <span className="min-w-0 flex-1 truncate font-mono text-muted">
          {path}
        </span>
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-label={toggleLabel}
          title={toggleLabel}
          data-testid={
            expanded ? "inline-mockup-collapse" : "inline-mockup-expand"
          }
          className={iconButtonClass}
        >
          {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
        {newWindowUrl ? (
          <a
            href={newWindowUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t(I18nKey.FILES$OPEN_IN_NEW_WINDOW)}
            title={t(I18nKey.FILES$OPEN_IN_NEW_WINDOW)}
            data-testid="inline-mockup-open-new-window"
            className={iconButtonClass}
          >
            <LinkExternalIcon width={14} height={14} />
          </a>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">{body}</div>
    </div>
  );
}

/** A clickable preview of an agent's HTML mockup, shown inside the chat. */
export function InlineMockupPreview({ path }: { path: string }) {
  const [expanded, setExpanded] = React.useState(false);

  return (
    <div data-testid="inline-mockup-preview" className="mt-1">
      {/* The inline card stays mounted while expanded so the chat doesn't
          jump; the dialog shows its own copy of the mockup. */}
      <MockupCard
        path={path}
        expanded={false}
        onToggleExpanded={() => setExpanded(true)}
      />
      {expanded ? (
        <ModalBackdrop onClose={() => setExpanded(false)} aria-label={path}>
          <div
            data-testid="inline-mockup-expanded"
            className="h-screen w-screen p-8"
          >
            <MockupCard
              path={path}
              expanded
              onToggleExpanded={() => setExpanded(false)}
            />
          </div>
        </ModalBackdrop>
      ) : null}
    </div>
  );
}
