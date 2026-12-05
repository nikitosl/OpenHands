import React from "react";
import { useTranslation } from "react-i18next";
import { History } from "lucide-react";
import { useEventStore } from "#/stores/use-event-store";
import EventService from "#/api/event-service/event-service.api";
import type { OpenHandsEvent } from "#/types/agent-server/core";
import { isMessageEvent } from "#/types/agent-server/type-guards";
import { isAskUserAnswerMessage } from "#/utils/decision-closures";
import { parseMessageFromEvent } from "#/components/conversation-events/chat/event-content-helpers/parse-message-from-event";
import { formatEventTimestamp } from "#/utils/format-event-timestamp";
import { useClickOutsideElement } from "#/hooks/use-click-outside-element";
import { useCloseOnEscape } from "#/hooks/use-close-on-escape";
import { I18nKey } from "#/i18n/declaration";
import { chatInputIconButtonClassName } from "#/utils/form-control-classes";
import { dropdownInstantColorClassName } from "#/utils/dropdown-classes";
import { cn } from "#/utils/utils";
import { AppearancePortal } from "#/components/shared/appearance-portal";

/** The server caps a search page at 100 events. */
const SERVER_MESSAGE_LIMIT = 100;

interface ChatMessageHistoryProps {
  conversationId: string;
  conversationUrl?: string | null;
  sessionApiKey?: string | null;
  /** Receives the chosen message; the caller fills the composer, never sends. */
  onSelect: (text: string) => void;
}

/**
 * Composer button that lists the user's own messages in the current
 * conversation, newest first, so one can be reused without scrolling back.
 */
export function ChatMessageHistory({
  conversationId,
  conversationUrl,
  sessionApiKey,
  onSelect,
}: ChatMessageHistoryProps) {
  const { t, i18n } = useTranslation("openhands");
  const events = useEventStore((state) => state.events);
  const [isOpen, setIsOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [serverEvents, setServerEvents] = React.useState<OpenHandsEvent[]>([]);
  const [popoverStyle, setPopoverStyle] = React.useState<React.CSSProperties>();
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const listboxId = React.useId();

  // A long conversation loads into the chat from its end, so its earliest
  // messages may be missing locally; ask the server for the user's messages
  // each time the list opens. Loaded events still cover the live tail.
  React.useEffect(() => {
    if (!isOpen) return undefined;
    let isCurrent = true;
    EventService.searchEvents(conversationId, conversationUrl, sessionApiKey, {
      kind: "MessageEvent",
      source: "user",
      sortOrder: "TIMESTAMP_DESC",
      limit: SERVER_MESSAGE_LIMIT,
    })
      .then((page) => {
        if (isCurrent) setServerEvents(page.items);
      })
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [isOpen, conversationId, conversationUrl, sessionApiKey]);

  // Rendered in a portal so the composer's bounds do not clip it.
  React.useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return undefined;
    const trigger = triggerRef.current;
    const updatePosition = () => {
      const rect = trigger.getBoundingClientRect();
      setPopoverStyle({
        position: "fixed",
        bottom: window.innerHeight - rect.top + 8,
        left: rect.left,
        zIndex: 9999,
      });
    };
    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen]);

  // Messages other conversations relayed (`sender`) and generated answers to
  // decision cards are not something the user typed here.
  const messages = React.useMemo(() => {
    const byId = new Map<string, OpenHandsEvent>();
    // Server pages come newest first; keep everything chronological.
    [...serverEvents]
      .reverse()
      .concat(events)
      .forEach((event) => {
        if ("id" in event) byId.set(String(event.id), event);
      });
    return (
      [...byId.values()]
        .filter(isMessageEvent)
        .filter(
          (event) =>
            event.source === "user" &&
            !event.sender &&
            !isAskUserAnswerMessage(event),
        )
        .map((event) => ({
          id: event.id,
          text: parseMessageFromEvent(event).trim(),
          timestamp: event.timestamp,
        }))
        .filter((message) => message.text.length > 0)
        // ISO timestamps sort lexicographically; the stable sort keeps
        // arrival order for equal timestamps before reversing.
        .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
        .reverse()
    );
  }, [events, serverEvents]);
  const normalizedQuery = query.trim().toLowerCase();
  const visibleMessages = normalizedQuery
    ? messages.filter((message) =>
        message.text.toLowerCase().includes(normalizedQuery),
      )
    : messages;

  const close = () => {
    setIsOpen(false);
    setQuery("");
    setActiveIndex(0);
  };
  const popoverRef = useClickOutsideElement<HTMLDivElement>(close, triggerRef);
  useCloseOnEscape(isOpen, close, triggerRef);

  const select = (text: string) => {
    close();
    onSelect(text);
  };

  const handleSearchKeyDown = (event: React.KeyboardEvent) => {
    if (visibleMessages.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveIndex(
        (index) =>
          (index + step + visibleMessages.length) % visibleMessages.length,
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      select(visibleMessages[activeIndex].text);
    }
  };

  const emptyText = messages.length
    ? t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_NO_MATCHES)
    : t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_EMPTY);

  return (
    <div className="relative shrink-0">
      <button
        ref={triggerRef}
        type="button"
        className={cn(chatInputIconButtonClassName, "size-6")}
        aria-label={t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        data-testid="chat-message-history-button"
        onClick={() => (isOpen ? close() : setIsOpen(true))}
      >
        <History className="size-4" aria-hidden />
      </button>

      {isOpen && (
        <AppearancePortal>
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY)}
            style={popoverStyle}
            className="flex w-[26rem] max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-border-subtle bg-surface shadow-lg"
          >
            <div className="px-3 pt-3 pb-2 text-sm font-medium text-contrast">
              {t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY)}
            </div>
            <div className="px-3 pb-2">
              <input
                type="search"
                // The popover opens on an explicit click to search right away.
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder={t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_SEARCH)}
                aria-label={t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY_SEARCH)}
                aria-controls={listboxId}
                aria-activedescendant={
                  visibleMessages.length
                    ? `${listboxId}-${activeIndex}`
                    : undefined
                }
                className="w-full rounded-md border border-border-input bg-tertiary px-2.5 py-1.5 text-sm text-contrast placeholder:text-muted focus:outline-none focus:ring-1 focus:ring-contrast/20"
              />
            </div>
            {visibleMessages.length ? (
              <ul
                id={listboxId}
                role="listbox"
                aria-label={t(I18nKey.CHAT_INTERFACE$MESSAGE_HISTORY)}
                className="max-h-72 overflow-y-auto custom-scrollbar border-t border-border-subtle"
              >
                {visibleMessages.map((message, index) => (
                  <li
                    key={message.id}
                    id={`${listboxId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={cn(
                      "cursor-pointer px-3 py-2 text-sm text-contrast",
                      dropdownInstantColorClassName,
                      index === activeIndex
                        ? "bg-tertiary"
                        : "hover:bg-surface-raised",
                    )}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => select(message.text)}
                  >
                    <span className="line-clamp-2 break-words whitespace-pre-wrap">
                      {message.text}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {formatEventTimestamp(message.timestamp, i18n?.language)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="border-t border-border-subtle px-3 py-4 text-sm text-muted">
                {emptyText}
              </p>
            )}
          </div>
        </AppearancePortal>
      )}
    </div>
  );
}
