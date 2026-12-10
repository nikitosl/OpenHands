import React, { useRef } from "react";
import { Paperclip, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";

export const BACKLOG_SMALL_BUTTON_CLASSNAME = cn(
  "inline-flex h-7 items-center gap-1 rounded-md border border-control px-2 text-xs text-contrast",
  "hover:bg-contrast/10 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
);

/** "Attach files" button over a hidden multi-file input. */
export function AttachFilesButton({
  testId,
  onFiles,
  disabled,
}: {
  testId: string;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation("openhands");
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className={BACKLOG_SMALL_BUTTON_CLASSNAME}
        onClick={() => inputRef.current?.click()}
        disabled={disabled}
      >
        <Paperclip className="size-3" aria-hidden />
        {t(I18nKey.CONVERSATION$BACKLOG_ATTACH_FILES)}
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        data-testid={testId}
        onChange={(event) => {
          const input = event.currentTarget;
          onFiles(Array.from(input.files ?? []));
          // Picking the same file again must fire onChange again.
          input.value = "";
        }}
      />
    </>
  );
}

/** Attached-file chips; each has its own remove button. */
export function AttachmentChips({
  names,
  onRemove,
}: {
  names: string[];
  onRemove: (index: number) => void;
}) {
  const { t } = useTranslation("openhands");
  if (!names.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {names.map((name, index) => (
        <li
          key={`${name}-${index}`}
          className="inline-flex max-w-full items-center gap-1 rounded-md border border-border-subtle bg-base-secondary px-1.5 py-0.5 text-xs text-contrast"
        >
          <Paperclip className="size-3 shrink-0 text-muted" aria-hidden />
          <span className="truncate">{name}</span>
          <button
            type="button"
            className="rounded text-muted hover:text-contrast"
            aria-label={t(I18nKey.CONVERSATION$BACKLOG_REMOVE_ATTACHMENT, {
              name,
            })}
            title={name}
            onClick={() => onRemove(index)}
          >
            <X className="size-3" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Files dropped onto an element; ignores drags that carry no files. */
export const filesFromDrop = (event: React.DragEvent) =>
  Array.from(event.dataTransfer?.files ?? []);
