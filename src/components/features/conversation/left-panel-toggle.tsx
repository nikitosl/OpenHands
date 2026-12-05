import { useTranslation } from "react-i18next";
import BlockDrawerLeftIcon from "#/icons/block-drawer-left.svg?react";
import { ChatActionTooltip } from "#/components/features/chat/chat-action-tooltip";
import { useBreakpoint } from "#/hooks/use-breakpoint";
import { I18nKey } from "#/i18n/declaration";
import { useSidebarStore } from "#/stores/sidebar-store";
import { mobileTopBarIconButtonClassName } from "#/utils/mobile-top-bar-icon-button-classes";

export function LeftPanelToggle() {
  const { t } = useTranslation("openhands");
  const isMobile = useBreakpoint();
  const hidden = useSidebarStore((state) => state.hidden);
  const setHidden = useSidebarStore((state) => state.setHidden);

  if (isMobile) return null;

  const label = t(
    hidden ? I18nKey.COMMON$SHOW_PANEL : I18nKey.COMMON$HIDE_PANEL,
  );
  return (
    <ChatActionTooltip tooltip={label} ariaLabel={label}>
      <button
        type="button"
        data-testid="left-panel-toggle"
        aria-label={label}
        aria-pressed={!hidden}
        onClick={() => setHidden(!hidden)}
        className={`${mobileTopBarIconButtonClassName} size-7 self-center`}
      >
        <BlockDrawerLeftIcon className="size-5" aria-hidden />
      </button>
    </ChatActionTooltip>
  );
}
