import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  CircleGauge,
  FileText,
  ListTodo,
  Plug,
  RefreshCw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBacklog } from "#/hooks/query/use-backlog";
import { useDragReorder } from "#/hooks/use-drag-reorder";
import { useGlobalInstructions } from "#/hooks/query/use-global-instructions";
import { useMcpGateway } from "#/hooks/query/use-mcp-gateway";
import { useSubscriptionLimits } from "#/hooks/query/use-subscription-limits";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { I18nKey } from "#/i18n/declaration";
import {
  isMcpServiceStatus,
  type McpGatewayServer,
  type McpGatewayStatus,
} from "#/utils/mcp-gateway";
import { moveRelative } from "#/utils/move-relative";
import type { ProviderLimits } from "#/utils/subscription-limits";
import {
  formatCompactTokenCount,
  getContextWindowUsagePercentage,
} from "#/utils/format-token-count";
import {
  type ContextWindowUsage,
  useContextWindowUsage,
} from "#/hooks/use-context-window-usage";
import {
  ProviderLimitsBlock,
  UsageBar,
} from "#/components/features/chat/components/subscription-limits-section";
import { cn } from "#/utils/utils";
import { BACKLOG_SMALL_BUTTON_CLASSNAME } from "./conversation-backlog-panel";
import { ConversationBacklogRail } from "./conversation-backlog-rail";

export interface ContextRailBlock {
  id: string;
  title: string;
  summary?: string;
  content: ReactNode;
  defaultOpen?: boolean;
  icon?: ReactNode;
}

interface ContextRailProps {
  label: string;
  blocks: ContextRailBlock[];
}

const CONTEXT_RAIL_ORDER_KEY = "openhands.context-rail-order.v1";

function reconcileOrder(savedOrder: string[], blockIds: string[]): string[] {
  const validIds = new Set(blockIds);
  const existing = savedOrder.filter((id) => validIds.has(id));
  const existingIds = new Set(existing);
  return [...existing, ...blockIds.filter((id) => !existingIds.has(id))];
}

function readSavedOrder(blockIds: string[]): string[] {
  try {
    const value = JSON.parse(
      localStorage.getItem(CONTEXT_RAIL_ORDER_KEY) ?? "[]",
    );
    return reconcileOrder(Array.isArray(value) ? value : [], blockIds);
  } catch {
    return blockIds;
  }
}

function moveBlock(
  order: string[],
  blockId: string,
  targetIndex: number,
): string[] {
  const currentIndex = order.indexOf(blockId);
  if (currentIndex < 0 || currentIndex === targetIndex) return order;
  const next = [...order];
  next.splice(currentIndex, 1);
  next.splice(Math.max(0, Math.min(targetIndex, next.length)), 0, blockId);
  return next;
}

export function ContextRail({ label, blocks }: ContextRailProps) {
  const { t } = useTranslation("openhands");
  const blockIds = useMemo(() => blocks.map((block) => block.id), [blocks]);
  const [order, setOrder] = useState(() => readSavedOrder(blockIds));
  const { dragSourceProps, dropTargetProps, dropLineClassName } =
    useDragReorder((blockId, targetId, position) =>
      setOrder((current) =>
        moveRelative(current, (id) => id, blockId, targetId, position),
      ),
    );

  useEffect(() => {
    setOrder((current) => reconcileOrder(current, blockIds));
  }, [blockIds]);

  useEffect(() => {
    localStorage.setItem(CONTEXT_RAIL_ORDER_KEY, JSON.stringify(order));
  }, [order]);

  const orderedBlocks = useMemo(() => {
    const byId = new Map(blocks.map((block) => [block.id, block]));
    return order
      .map((id) => byId.get(id))
      .filter((block): block is ContextRailBlock => block !== undefined);
  }, [blocks, order]);

  const moveBy = useCallback((blockId: string, offset: number) => {
    setOrder((current) => {
      const currentIndex = current.indexOf(blockId);
      if (currentIndex < 0) return current;
      return moveBlock(current, blockId, currentIndex + offset);
    });
  }, []);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, blockId: string) => {
      if (!event.altKey) return;
      if (event.key === "ArrowUp") {
        event.preventDefault();
        moveBy(blockId, -1);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        moveBy(blockId, 1);
      }
    },
    [moveBy],
  );

  return (
    <aside
      aria-label={label}
      data-testid="conversation-context-rail"
      data-layout="mono"
      className="flex h-full min-h-0 flex-col bg-canvas-base"
    >
      <header className="flex h-18 min-h-18 items-center justify-between border-b border-border px-4">
        <div className="min-w-0">
          <span className="block text-3xs font-semibold uppercase tracking-widest text-muted">
            {t(I18nKey.WORKSPACE$TITLE)}
          </span>
          <h2 className="truncate text-lg font-semibold text-content">
            {label}
          </h2>
        </div>
      </header>
      <div
        data-testid="conversation-context-rail-blocks"
        className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3 custom-scrollbar-always"
      >
        {orderedBlocks.map((block) => (
          <details
            key={block.id}
            open={block.defaultOpen}
            data-testid={`context-rail-block-${block.id}`}
            data-block-id={block.id}
            className={cn(
              "group overflow-hidden rounded-md border border-border-subtle bg-canvas-base",
              dropLineClassName(block.id),
            )}
            {...dropTargetProps(block.id)}
          >
            <summary
              {...dragSourceProps(block.id)}
              onKeyDown={(event) => handleKeyDown(event, block.id)}
              className={cn(
                "flex min-h-12 cursor-pointer list-none items-center gap-2 px-3 py-2",
                "text-left text-sm text-content hover:bg-surface",
                "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-border",
              )}
            >
              {block.icon ? (
                <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-surface text-muted [&_svg]:size-3.5">
                  {block.icon}
                </span>
              ) : null}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {block.title}
                </span>
                {block.summary ? (
                  <span className="block truncate text-xs text-muted">
                    {block.summary}
                  </span>
                ) : null}
              </span>
              <ChevronDown
                className="size-4 shrink-0 transition-transform group-open:rotate-180"
                aria-hidden
              />
            </summary>
            <div className="border-t border-border-subtle bg-canvas-base px-3 py-3 text-sm text-content">
              {block.content}
            </div>
          </details>
        ))}
      </div>
    </aside>
  );
}

function TextSource({ text }: { text: string | null | undefined }) {
  const { t } = useTranslation("openhands");
  if (!text?.trim()) {
    return <p className="text-xs text-muted">{t(I18nKey.COMMON$NO_RESULTS)}</p>;
  }
  return (
    <pre className="max-h-64 overflow-auto whitespace-pre-wrap font-sans text-xs leading-5 text-content custom-scrollbar-always">
      {text.trim()}
    </pre>
  );
}

const MCP_STATUS_LABEL: Record<McpGatewayStatus, I18nKey> = {
  connected: I18nKey.CONVERSATION$MCP_STATUS_CONNECTED,
  expired: I18nKey.CONVERSATION$MCP_STATUS_EXPIRED,
  login_required: I18nKey.CONVERSATION$MCP_STATUS_LOGIN_REQUIRED,
  unreachable: I18nKey.CONVERSATION$MCP_STATUS_UNREACHABLE,
  running: I18nKey.CONVERSATION$MCP_STATUS_RUNNING,
  not_starting: I18nKey.CONVERSATION$MCP_STATUS_NOT_STARTING,
};

const MCP_STATUS_DOT: Record<McpGatewayStatus, string> = {
  connected: "bg-green-500",
  expired: "bg-green-500/50",
  login_required: "bg-yellow-400",
  unreachable: "bg-red-500",
  running: "bg-green-500",
  not_starting: "bg-red-500",
};

/** Servers that answer: remote ones with a working login, service ones that start. */
export const countMcpConnected = (servers: McpGatewayServer[]) =>
  servers.filter((server) =>
    ["connected", "expired", "running"].includes(server.status),
  ).length;

interface McpGatewayListProps {
  servers: McpGatewayServer[];
  isLoading: boolean;
  error: boolean;
  reconnecting: string | null;
  onReconnect: (name: string) => void;
}

export function SubscriptionLimitsList({
  providers,
  contextUsage,
  now,
}: {
  providers: ProviderLimits[];
  contextUsage: ContextWindowUsage | null;
  now: number;
}) {
  const { t } = useTranslation("openhands");
  const contextPercent = contextUsage
    ? getContextWindowUsagePercentage(
        contextUsage.perTurnToken,
        contextUsage.contextWindow,
      )
    : 0;

  return (
    <div className="flex flex-col gap-3">
      {contextUsage && (
        <div className="flex flex-col gap-2">
          <span className="text-xs font-semibold text-foreground">
            {t(I18nKey.CONVERSATION$CONTEXT_WINDOW)}
          </span>
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-foreground">
                {`${formatCompactTokenCount(contextUsage.perTurnToken)} / ${formatCompactTokenCount(contextUsage.contextWindow)}`}
              </span>
              <span className="shrink-0 text-xs text-muted">
                {Math.round(contextPercent)}%
              </span>
            </div>
            <UsageBar percent={contextPercent} testId="context-fill-bar-fill" />
          </div>
        </div>
      )}
      {providers.map((provider) => (
        <ProviderLimitsBlock key={provider.id} provider={provider} now={now} />
      ))}
    </div>
  );
}

export function SubscriptionLimitsContent({
  providers,
  contextUsage,
  now,
}: {
  providers: ProviderLimits[] | undefined;
  contextUsage: ContextWindowUsage | null;
  now: number;
}) {
  const { t } = useTranslation("openhands");
  if (!providers && !contextUsage) {
    return (
      <p className="text-xs text-muted">
        {t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)}
      </p>
    );
  }
  return (
    <SubscriptionLimitsList
      providers={providers ?? []}
      contextUsage={contextUsage}
      now={now}
    />
  );
}

function McpServerRow({
  server,
  reconnecting,
  onReconnect,
}: {
  server: McpGatewayServer;
  reconnecting: string | null;
  onReconnect: (name: string) => void;
}) {
  const { t } = useTranslation("openhands");
  return (
    <li
      data-testid={`mcp-server-${server.name}`}
      data-status={server.status}
      className="flex items-center gap-2 text-xs"
    >
      <span
        className={cn(
          "size-2 shrink-0 rounded-full",
          MCP_STATUS_DOT[server.status],
        )}
        aria-hidden
      />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-content">{server.name}</span>
        <span className="text-muted">
          {" · "}
          {t(MCP_STATUS_LABEL[server.status])}
        </span>
      </span>
      {!isMcpServiceStatus(server.status) ? (
        <button
          type="button"
          className={BACKLOG_SMALL_BUTTON_CLASSNAME}
          disabled={reconnecting !== null}
          onClick={() => onReconnect(server.name)}
          aria-label={`${t(I18nKey.CONVERSATION$MCP_RECONNECT)} ${server.name}`}
        >
          <RefreshCw
            className={cn(
              "size-3",
              reconnecting === server.name && "animate-spin",
            )}
            aria-hidden
          />
        </button>
      ) : null}
    </li>
  );
}

export function McpGatewayList({
  servers,
  isLoading,
  error,
  reconnecting,
  onReconnect,
}: McpGatewayListProps) {
  const { t } = useTranslation("openhands");
  if (servers.length === 0) {
    return isLoading ? null : (
      <p className="text-xs text-muted">
        {t(error ? I18nKey.COMMON$FETCH_ERROR : I18nKey.COMMON$NO_RESULTS)}
      </p>
    );
  }
  const groups = [
    {
      id: "service",
      title: I18nKey.CONVERSATION$MCP_GROUP_SERVICE,
      servers: servers.filter((server) => isMcpServiceStatus(server.status)),
    },
    {
      id: "remote",
      title: I18nKey.CONVERSATION$MCP_GROUP_REMOTE,
      servers: servers.filter((server) => !isMcpServiceStatus(server.status)),
    },
  ].filter((group) => group.servers.length > 0);
  return (
    <div className="space-y-2">
      {groups.map((group) => (
        <section key={group.id} data-testid={`mcp-group-${group.id}`}>
          <h4 className="mb-1 text-2xs font-semibold uppercase tracking-wide text-muted">
            {t(group.title)}
          </h4>
          <ul className="space-y-1.5">
            {group.servers.map((server) => (
              <McpServerRow
                key={server.name}
                server={server}
                reconnecting={reconnecting}
                onReconnect={onReconnect}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function GlobalInstructionsContent({
  path,
  text,
}: {
  path: string | null;
  text: string | null;
}) {
  const { t } = useTranslation("openhands");
  if (!path) {
    return (
      <p className="text-xs text-muted">
        {t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS_UNSUPPORTED)}
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="break-all font-mono text-3xs text-muted">{path}</p>
      {text === null ? (
        <p className="text-xs text-muted">
          {t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS_MISSING)}
        </p>
      ) : (
        <TextSource text={text} />
      )}
    </div>
  );
}

type InstructionsView = "changes" | "project" | "global";

function projectInstructionAdditions(
  globalText: string | null,
  projectText: string | null,
) {
  const global = globalText?.trim() ?? "";
  const project = projectText?.trim() ?? "";
  if (!global || !project.startsWith(global)) return project;
  return project.slice(global.length).trim();
}

export function InstructionsContent({
  globalPath,
  globalText,
  projectPath,
  projectText,
}: {
  globalPath: string | null;
  globalText: string | null;
  projectPath: string;
  projectText: string | null;
}) {
  const { t } = useTranslation("openhands");
  const [view, setView] = useState<InstructionsView>("changes");
  const additions = projectInstructionAdditions(globalText, projectText);
  const buttonClass = (buttonView: InstructionsView) =>
    cn(
      BACKLOG_SMALL_BUTTON_CLASSNAME,
      view === buttonView && "bg-surface text-content",
    );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className={buttonClass("changes")}
          onClick={() => setView("changes")}
        >
          {t(I18nKey.COMMON$CHANGES)}
        </button>
        <button
          type="button"
          className={buttonClass("project")}
          onClick={() => setView("project")}
        >
          {t(I18nKey.CONVERSATION$PROJECT_INSTRUCTIONS)}
        </button>
        <button
          type="button"
          className={buttonClass("global")}
          onClick={() => setView("global")}
        >
          {t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS)}
        </button>
      </div>
      {view === "changes" ? <TextSource text={additions} /> : null}
      {view === "project" ? (
        <div className="space-y-2">
          <p className="break-all font-mono text-3xs text-muted">
            {projectPath}
          </p>
          <TextSource text={projectText} />
        </div>
      ) : null}
      {view === "global" ? (
        <GlobalInstructionsContent path={globalPath} text={globalText} />
      ) : null}
    </div>
  );
}

export function ConversationContextRail() {
  const { t } = useTranslation("openhands");
  const { data: conversation } = useActiveConversation();
  const projectInstructions = useWorkspaceFileContent("AGENTS.md");
  const workingDir =
    conversation?.selected_workspace?.trim() ||
    conversation?.workspace?.working_dir?.trim() ||
    null;
  const backlog = useBacklog(workingDir, { poll: true });
  const limits = useSubscriptionLimits();
  const contextUsage = useContextWindowUsage();
  const mcp = useMcpGateway();
  const globalInstructions = useGlobalInstructions();

  const openBacklog =
    backlog.query.data?.filter((item) => item.stage !== "done") ?? [];
  const mcpConnected = countMcpConnected(mcp.servers);
  const highestLimit = [
    ...(limits.data?.flatMap((provider) => provider.windows) ?? []).map(
      (window) => window.usedPercent,
    ),
    ...(contextUsage
      ? [
          getContextWindowUsagePercentage(
            contextUsage.perTurnToken,
            contextUsage.contextWindow,
          ),
        ]
      : []),
  ].reduce<number | null>(
    (highest, percent) => Math.max(highest ?? 0, percent),
    null,
  );

  const blocks = useMemo<ContextRailBlock[]>(
    () => [
      {
        id: "backlog",
        icon: <ListTodo aria-hidden />,
        title: t(I18nKey.CONVERSATION$BACKLOG),
        summary: String(openBacklog.length),
        content: workingDir ? (
          <ConversationBacklogRail workingDir={workingDir} backlog={backlog} />
        ) : (
          <p className="text-xs text-muted">{t(I18nKey.COMMON$NO_RESULTS)}</p>
        ),
      },
      {
        id: "mcp",
        icon: <Plug aria-hidden />,
        title: t(I18nKey.SETTINGS$AGENT_PROFILE_MCP),
        summary: mcp.servers.length
          ? t(I18nKey.CONVERSATION$MCP_SUMMARY, {
              connected: mcpConnected,
              total: mcp.servers.length,
            })
          : undefined,
        content: (
          <McpGatewayList
            servers={mcp.servers}
            isLoading={mcp.isLoading}
            error={mcp.error}
            reconnecting={mcp.reconnecting}
            onReconnect={mcp.reconnect}
          />
        ),
      },
      {
        id: "instructions",
        icon: <FileText aria-hidden />,
        title: `${t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS)} + ${t(I18nKey.CONVERSATION$PROJECT_INSTRUCTIONS)}`,
        summary: "AGENTS.md",
        content: (
          <InstructionsContent
            globalPath={globalInstructions.path}
            globalText={globalInstructions.text}
            projectPath="AGENTS.md"
            projectText={projectInstructions.data?.text ?? null}
          />
        ),
      },
      {
        id: "limits",
        icon: <CircleGauge aria-hidden />,
        title: t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS),
        summary:
          highestLimit === null || highestLimit === undefined
            ? t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)
            : `${Math.round(highestLimit)}%`,
        content: (
          <SubscriptionLimitsContent
            providers={limits.data}
            contextUsage={contextUsage}
            now={limits.fetchedAt}
          />
        ),
      },
    ],
    [
      backlog,
      globalInstructions.path,
      globalInstructions.text,
      contextUsage,
      highestLimit,
      limits.data,
      limits.fetchedAt,
      mcp,
      mcpConnected,
      openBacklog,
      projectInstructions.data?.text,
      t,
      workingDir,
    ],
  );

  return (
    <ContextRail label={t(I18nKey.CONVERSATION$CONTEXT)} blocks={blocks} />
  );
}
