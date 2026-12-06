import {
  useCallback,
  useMemo,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  Check,
  ChevronDown,
  CircleGauge,
  FileText,
  Globe2,
  ListTodo,
  Minus,
  Plug,
  ShieldCheck,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useActiveBackend } from "#/contexts/active-backend-context";
import { useActiveConversation } from "#/hooks/query/use-active-conversation";
import { useBacklog } from "#/hooks/query/use-backlog";
import { useSettings } from "#/hooks/query/use-settings";
import { useSubscriptionLimits } from "#/hooks/query/use-subscription-limits";
import { useWorkspaceFileContent } from "#/hooks/query/use-workspace-file-content";
import { useWorkspaceFiles } from "#/hooks/query/use-workspace-files";
import { useAgentState } from "#/hooks/use-agent-state";
import { I18nKey } from "#/i18n/declaration";
import { useConversationStore } from "#/stores/conversation-store";
import { AgentState } from "#/types/agent-state";
import { formatRelativeTime } from "#/utils/format-relative-time";
import { getMcpServerEnabled } from "#/utils/mcp-config";
import { cn } from "#/utils/utils";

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
      className="flex h-full min-h-0 flex-col border-l border-border bg-canvas-base"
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

interface PlanRailContentProps {
  livePlan: string | null | undefined;
  handoffText: string | null | undefined;
  handoffPath: string | null;
  running: boolean;
  updatedAt: number;
}

export function PlanRailContent({
  livePlan,
  handoffText,
  handoffPath,
  running,
  updatedAt,
}: PlanRailContentProps) {
  const { t, i18n } = useTranslation("openhands");
  const trimmedLivePlan = livePlan?.trim();
  const trimmedHandoff = handoffText?.trim();
  const showLivePlan =
    Boolean(trimmedLivePlan) && trimmedLivePlan !== trimmedHandoff;
  const freshness = updatedAt
    ? formatRelativeTime(new Date(updatedAt).toISOString(), i18n.language, t)
    : null;

  return (
    <div className="space-y-3">
      {(running || freshness) && (
        <div className="flex items-center justify-between gap-2 text-3xs text-muted">
          {running ? (
            <span className="flex items-center gap-1.5 font-semibold uppercase tracking-widest text-content">
              <span className="size-1.5 rounded-full bg-success" aria-hidden />
              {t(I18nKey.COMMON$WORKING)}
            </span>
          ) : (
            <span />
          )}
          {freshness ? (
            <time
              data-testid="plan-freshness"
              dateTime={new Date(updatedAt).toISOString()}
            >
              {freshness}
            </time>
          ) : null}
        </div>
      )}
      {showLivePlan ? (
        <div
          data-testid="plan-live-content"
          className="rounded-md bg-surface px-2.5 py-2"
        >
          <TextSource text={livePlan} />
        </div>
      ) : null}
      <div
        data-testid="plan-handoff-content"
        className={cn(showLivePlan && "border-t border-border-subtle pt-3")}
      >
        {handoffPath ? (
          <p className="mb-2 break-all text-3xs uppercase tracking-wider text-muted">
            {handoffPath}
          </p>
        ) : null}
        <TextSource text={handoffText ?? livePlan} />
      </div>
    </div>
  );
}

function firstMeaningfulLine(
  text: string | null | undefined,
): string | undefined {
  return text
    ?.split("\n")
    .map((line) => line.replace(/^#+\s*/, "").trim())
    .find(Boolean);
}

export function ConversationContextRail() {
  const { t } = useTranslation("openhands");
  const { backend } = useActiveBackend();
  const { data: conversation } = useActiveConversation();
  const { data: settings } = useSettings();
  const { curAgentState } = useAgentState();
  const planContent = useConversationStore((state) => state.planContent);
  const running =
    curAgentState === AgentState.RUNNING ||
    curAgentState === AgentState.LOADING;
  const workspaceFiles = useWorkspaceFiles();
  const handoffPath = useMemo(
    () =>
      workspaceFiles.data
        ?.filter((path) => /^\.agent\/tasks\/[^/]+\/handoff\.md$/.test(path))
        .sort()
        .at(-1) ?? null,
    [workspaceFiles.data],
  );
  const handoff = useWorkspaceFileContent(handoffPath, {
    // Agent shell commands do not increment the workspace mutation counter.
    // Poll the small durable task file only while work is active so milestone
    // updates appear without a manual Files refresh.
    refetchInterval: running && handoffPath ? 2_000 : false,
  });
  const projectInstructions = useWorkspaceFileContent("AGENTS.md");
  const workingDir =
    backend.kind === "cloud"
      ? null
      : conversation?.selected_workspace?.trim() ||
        conversation?.workspace?.working_dir?.trim() ||
        null;
  const backlog = useBacklog(workingDir, { poll: true });
  const limits = useSubscriptionLimits();

  const agentSettings = settings?.agent_settings ?? {};
  const persona =
    typeof agentSettings.persona === "string" ? agentSettings.persona : null;
  const systemMessageSuffix =
    typeof agentSettings.system_message_suffix === "string"
      ? agentSettings.system_message_suffix
      : null;
  const globalInstructions = [persona, systemMessageSuffix]
    .filter((value): value is string => Boolean(value?.trim()))
    .join("\n\n");

  const mcpServers = Object.entries(settings?.mcp_config ?? {}).filter(
    ([, server]) => getMcpServerEnabled(server) !== false,
  );
  const openBacklog =
    backlog.query.data?.filter((item) => item.stage !== "done") ?? [];
  const handoffText = handoff.data?.text;
  const runLabel = t(
    running
      ? I18nKey.COMMON$WORKING
      : curAgentState === AgentState.PAUSED
        ? I18nKey.COMMON$PAUSED
        : I18nKey.COMMON$FINISHED,
  );
  const highestLimit = limits.data
    ?.flatMap((provider) => provider.windows)
    .reduce<number | null>(
      (highest, window) => Math.max(highest ?? 0, window.usedPercent),
      null,
    );

  const blocks = useMemo<ContextRailBlock[]>(
    () => [
      {
        id: "plan",
        icon: <ListTodo aria-hidden />,
        title: t(I18nKey.COMMON$PLAN),
        summary:
          firstMeaningfulLine(planContent) ??
          firstMeaningfulLine(handoffText) ??
          handoffPath ??
          undefined,
        content: (
          <PlanRailContent
            livePlan={planContent}
            handoffText={handoffText}
            handoffPath={handoffPath}
            running={running}
            updatedAt={handoff.dataUpdatedAt}
          />
        ),
        defaultOpen: true,
      },
      {
        id: "backlog",
        icon: <ListTodo aria-hidden />,
        title: t(I18nKey.CONVERSATION$BACKLOG),
        summary: String(openBacklog.length),
        content:
          openBacklog.length > 0 ? (
            <ul className="space-y-2">
              {openBacklog.slice(0, 6).map((item) => (
                <li key={item.id} className="text-xs text-content">
                  {item.title}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{t(I18nKey.COMMON$NO_RESULTS)}</p>
          ),
      },
      {
        id: "run",
        icon: <ShieldCheck aria-hidden />,
        title: t(I18nKey.CONVERSATION$RUN_AND_SAFETY),
        summary: runLabel,
        content: (
          <dl className="grid gap-2 text-xs">
            <div className="flex justify-between gap-3">
              <dt>{t(I18nKey.COMMON$STATUS)}</dt>
              <dd>{runLabel}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>{t(I18nKey.COMMON$CONFIRMATION_MODE_ENABLED)}</dt>
              <dd>
                {settings?.confirmation_mode ? (
                  <Check className="size-4" aria-hidden />
                ) : (
                  <Minus className="size-4" aria-hidden />
                )}
              </dd>
            </div>
          </dl>
        ),
      },
      {
        id: "mcp",
        icon: <Plug aria-hidden />,
        title: t(I18nKey.SETTINGS$AGENT_PROFILE_MCP),
        summary: String(mcpServers.length),
        content:
          mcpServers.length > 0 ? (
            <ul className="space-y-2">
              {mcpServers.map(([name]) => (
                <li key={name} className="flex items-center gap-2 text-xs">
                  <span
                    className="size-2 rounded-full bg-success"
                    aria-hidden
                  />
                  <span className="truncate">{name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted">{t(I18nKey.COMMON$NO_RESULTS)}</p>
          ),
      },
      {
        id: "global",
        icon: <Globe2 aria-hidden />,
        title: t(I18nKey.CONVERSATION$GLOBAL_INSTRUCTIONS),
        summary: firstMeaningfulLine(globalInstructions),
        content: <TextSource text={globalInstructions} />,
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
          <ul className="space-y-3">
            {limits.data.map((provider) => (
              <li key={provider.id} className="text-xs">
                <div className="mb-1 flex justify-between gap-2 font-medium">
                  <span>{provider.id}</span>
                  <span>
                    {provider.windows.length
                      ? `${Math.round(Math.max(...provider.windows.map((window) => window.usedPercent)))}%`
                      : t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">
            {t(I18nKey.CONVERSATION$SUBSCRIPTION_LIMITS_UNAVAILABLE)}
          </p>
        ),
      },
    ],
    [
      globalInstructions,
      handoffPath,
      handoffText,
      highestLimit,
      limits.data,
      mcpServers,
      openBacklog,
      projectInstructions.data?.text,
      runLabel,
      settings?.confirmation_mode,
      t,
    ],
  );

  return (
    <ContextRail label={t(I18nKey.CONVERSATION$CONTEXT)} blocks={blocks} />
  );
}
