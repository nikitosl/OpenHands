import {
  useCallback,
  useMemo,
  useState,
  type CSSProperties,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  Circle,
  CircleCheck,
  CircleDot,
  CircleGauge,
  FileText,
  Globe2,
  ListTodo,
  Plug,
  RefreshCw,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBacklog } from "#/hooks/query/use-backlog";
import { useGlobalInstructions } from "#/hooks/query/use-global-instructions";
import { useMcpGateway } from "#/hooks/query/use-mcp-gateway";
import { useSubscriptionLimits } from "#/hooks/query/use-subscription-limits";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { I18nKey } from "#/i18n/declaration";
import { useEventStore } from "#/stores/use-event-store";
import type { ACPPlanEntry } from "#/types/agent-server/core/events/acp-plan-event";
import type { McpGatewayServer, McpGatewayStatus } from "#/utils/mcp-gateway";
import { getSessionPlan } from "#/utils/session-plan";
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
  const [order, setOrder] = useState(blockIds);
  const [draggedId, setDraggedId] = useState<string | null>(null);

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

  const handleDrop = useCallback(
    (event: DragEvent<HTMLElement>, targetId: string) => {
      event.preventDefault();
      if (!draggedId || draggedId === targetId) return;
      setOrder((current) =>
        moveBlock(current, draggedId, current.indexOf(targetId)),
      );
      setDraggedId(null);
    },
    [draggedId],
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
            className="group overflow-hidden rounded-md border border-border-subtle bg-canvas-base"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => handleDrop(event, block.id)}
          >
            <summary
              draggable
              onDragStart={() => setDraggedId(block.id)}
              onDragEnd={() => setDraggedId(null)}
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

const PLAN_STATUS_ICON = {
  completed: <CircleCheck className="size-4 text-content" aria-hidden />,
  in_progress: <CircleDot className="size-4 text-content" aria-hidden />,
  pending: <Circle className="size-4 text-muted" aria-hidden />,
} as const;

export function PlanChecklist({ entries }: { entries: ACPPlanEntry[] }) {
  const { t } = useTranslation("openhands");
  if (entries.length === 0) {
    return (
      <p className="text-xs text-muted">{t(I18nKey.CONVERSATION$PLAN_EMPTY)}</p>
    );
  }
  const done = entries.filter((entry) => entry.status === "completed").length;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-surface">
          <div
            className="h-full w-(--plan-done-width) rounded-full bg-content"
            style={
              {
                "--plan-done-width": `${(done / entries.length) * 100}%`,
              } as CSSProperties
            }
          />
        </div>
        <span
          data-testid="plan-progress"
          className="shrink-0 text-3xs text-muted"
        >
          {t(I18nKey.CONVERSATION$PLAN_PROGRESS, {
            done,
            total: entries.length,
          })}
        </span>
      </div>
      <ul className="space-y-1.5">
        {entries.map((entry, index) => (
          <li
            // Entries have no id; the agent resends the whole list each time.
            key={index}
            data-testid={`plan-entry-${index}`}
            data-status={entry.status}
            className="flex items-start gap-2 text-xs"
          >
            <span className="mt-px shrink-0">
              {PLAN_STATUS_ICON[entry.status] ?? PLAN_STATUS_ICON.pending}
            </span>
            <span
              className={cn(
                entry.status === "completed" && "text-muted line-through",
                entry.status === "in_progress" && "font-semibold text-content",
              )}
            >
              {entry.content}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const MCP_STATUS_LABEL: Record<McpGatewayStatus, I18nKey> = {
  connected: I18nKey.CONVERSATION$MCP_STATUS_CONNECTED,
  expired: I18nKey.CONVERSATION$MCP_STATUS_EXPIRED,
  login_required: I18nKey.CONVERSATION$MCP_STATUS_LOGIN_REQUIRED,
  unreachable: I18nKey.CONVERSATION$MCP_STATUS_UNREACHABLE,
  local: I18nKey.CONVERSATION$MCP_STATUS_LOCAL,
};

const MCP_STATUS_DOT: Record<McpGatewayStatus, string> = {
  connected: "bg-green-500",
  expired: "bg-green-500/50",
  login_required: "bg-yellow-400",
  unreachable: "bg-red-500",
  local: "bg-muted",
};

interface McpGatewayListProps {
  servers: McpGatewayServer[];
  isLoading: boolean;
  reconnecting: string | null;
  onReconnect: (name: string) => void;
  onCheckAll: () => void;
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

export function McpGatewayList({
  servers,
  isLoading,
  reconnecting,
  onReconnect,
  onCheckAll,
}: McpGatewayListProps) {
  const { t } = useTranslation("openhands");
  if (servers.length === 0 && !isLoading) {
    return <p className="text-xs text-muted">{t(I18nKey.COMMON$NO_RESULTS)}</p>;
  }
  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {servers.map((server) => (
          <li
            key={server.name}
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
            {server.status !== "local" ? (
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
        ))}
      </ul>
      <button
        type="button"
        className={BACKLOG_SMALL_BUTTON_CLASSNAME}
        disabled={isLoading}
        onClick={onCheckAll}
      >
        <RefreshCw
          className={cn("size-3", isLoading && "animate-spin")}
          aria-hidden
        />
        {t(I18nKey.CONVERSATION$MCP_CHECK_ALL)}
      </button>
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

export function ConversationContextRail() {
  const { t } = useTranslation("openhands");
  const { backend } = useActiveBackend();
  const { data: conversation } = useActiveConversation();
  const events = useEventStore((state) => state.events);
  const plan = useMemo(() => getSessionPlan(events), [events]);
  const projectInstructions = useWorkspaceFileContent("AGENTS.md");
  const workingDir =
    backend.kind === "cloud"
      ? null
      : conversation?.selected_workspace?.trim() ||
        conversation?.workspace?.working_dir?.trim() ||
        null;
  const backlog = useBacklog(workingDir, { poll: true });
  const limits = useSubscriptionLimits();
  const contextUsage = useContextWindowUsage();
  const mcp = useMcpGateway();
  const globalInstructions = useGlobalInstructions();

  const openBacklog =
    backlog.query.data?.filter((item) => item.stage !== "done") ?? [];
  const planDone = plan.filter((entry) => entry.status === "completed").length;
  const planCurrent = plan.find((entry) => entry.status === "in_progress");
  const mcpConnected = mcp.servers.filter(
    (server) => server.status === "connected" || server.status === "expired",
  ).length;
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
        id: "plan",
        icon: <ListTodo aria-hidden />,
        title: t(I18nKey.COMMON$PLAN),
        summary:
          plan.length === 0
            ? t(I18nKey.CONVERSATION$PLAN_EMPTY_SUMMARY)
            : [
                t(I18nKey.CONVERSATION$PLAN_PROGRESS, {
                  done: planDone,
                  total: plan.length,
                }),
                planCurrent?.content,
              ]
                .filter(Boolean)
                .join(" · "),
        content: <PlanChecklist entries={plan} />,
        defaultOpen: true,
      },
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
            reconnecting={mcp.reconnecting}
            onReconnect={mcp.reconnect}
            onCheckAll={mcp.checkAll}
          />
        ),
      },
      {
        id: "global",
        icon: <Globe2 aria-hidden />,
        title: t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS),
        summary: globalInstructions.path ?? undefined,
        content: (
          <GlobalInstructionsContent
            path={globalInstructions.path}
            text={globalInstructions.text}
          />
        ),
      },
      {
        id: "local",
        icon: <FileText aria-hidden />,
        title: t(I18nKey.CONVERSATION$PROJECT_INSTRUCTIONS),
        summary: "AGENTS.md",
        content: <TextSource text={projectInstructions.data?.text} />,
      },
      {
        id: "limits",
        icon: <CircleGauge aria-hidden />,
        title: t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS),
        summary:
          highestLimit === null || highestLimit === undefined
            ? t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)
            : `${Math.round(highestLimit)}%`,
        content: limits.data ? (
          <SubscriptionLimitsList
            providers={limits.data}
            contextUsage={contextUsage}
            now={limits.fetchedAt}
          />
        ) : (
          <p className="text-xs text-muted">
            {t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)}
          </p>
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
      plan,
      planCurrent?.content,
      planDone,
      projectInstructions.data?.text,
      t,
      workingDir,
    ],
  );

  return (
    <ContextRail label={t(I18nKey.CONVERSATION$CONTEXT)} blocks={blocks} />
  );
}
