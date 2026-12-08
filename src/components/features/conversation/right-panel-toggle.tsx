import { useNavigate } from "react-router";
import { useTranslation } from "react-i18next";
import { useConversationStore } from "#/stores/conversation-store";
import { setConversationState } from "#/utils/conversation-local-storage";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { mobileTopBarIconButtonClassName } from "#/utils/mobile-top-bar-icon-button-classes";
import BlockDrawerLeftIcon from "#/icons/block-drawer-left.svg?react";
import { ChatActionTooltip } from "../chat/chat-action-tooltip";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import { useConversationId } from "#/hooks/use-conversation-id";
import { useIsArchivedConversation } from "#/hooks/use-is-archived-conversation";

interface RightPanelToggleProps {
  className?: string;
}

/**
 * Phone-width button that opens the workspace panel as its own page.
 *
 * On desktop the panel opens from the tab strip (Files, Terminal, Context,
 * ...), so the button renders nothing there. Opening is mirrored into the
 * conversation's localStorage blob (`rightPanelShown`) so other drawer
 * surfaces can coordinate with it.
 */
export function RightPanelToggle({ className }: RightPanelToggleProps) {
  const { t } = useTranslation("openhands");
  const isMobile = useBreakpoint();
  const isArchivedConversation = useIsArchivedConversation();
  const navigate = useNavigate();
  const { conversationId } = useConversationId();
  const { setHasRightPanelToggled, setIsRightPanelShown, setSelectedTab } =
    useConversationStore();

  if (!isMobile) return null;

  const handleToggle = () => {
    if (isArchivedConversation || !conversationId) return;
    setHasRightPanelToggled(true);
    setIsRightPanelShown(true);
    setConversationState(conversationId, { rightPanelShown: true });
    const { selectedTab } = useConversationStore.getState();
    if (!selectedTab) {
      setSelectedTab("context");
    }
    navigate(`/conversations/${conversationId}/panel`);
  };

  const tooltipText = isArchivedConversation
    ? t(I18nKey.CONVERSATION$UNAVAILABLE_FOR_ARCHIVES)
    : t(I18nKey.COMMON$SHOW_PANEL);

  return (
    <ChatActionTooltip tooltip={tooltipText} ariaLabel={tooltipText}>
      <button
        type="button"
        onClick={handleToggle}
        disabled={isArchivedConversation}
        className={cn(
          mobileTopBarIconButtonClassName,
          "size-7 self-center",
          isArchivedConversation &&
            "cursor-not-allowed opacity-50 hover:bg-transparent hover:text-muted",
          className,
        )}
        aria-label={tooltipText}
        aria-pressed={false}
        aria-disabled={isArchivedConversation}
        data-testid="right-panel-toggle"
      >
        <BlockDrawerLeftIcon className="size-5 -scale-x-100" />
      </button>
    </ChatActionTooltip>
  );
}
