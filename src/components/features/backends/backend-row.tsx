import { useTranslation } from "react-i18next";
import { Pencil, Trash2 } from "lucide-react";
import type { Backend } from "#/api/backend-registry/types";
import type { BackendHealth } from "#/hooks/query/use-backends-health";
import { I18nKey } from "#/i18n/declaration";
import { cn } from "#/utils/utils";
import { BackendStatusDot } from "./backend-status-dot";
import { BackendVersion } from "./backend-version";
import { getBackendStatusLabel } from "./backend-status-label";

interface BackendRowProps {
  backend: Backend;
  health: BackendHealth | undefined;
  orgLabel?: string;
  onSelect: () => void;
  onEdit: () => void;
  onRemove: () => void;
  onLogin?: (apiKey: string) => void;
}

export function BackendRow({
  backend,
  health,
  onSelect,
  onEdit,
  onRemove,
}: BackendRowProps) {
  const { t } = useTranslation("openhands");
  const canSelect = health?.isConnected === true;
  const statusLabel = getBackendStatusLabel(t, backend, health);
  return (
    <li
      className="flex items-stretch"
      data-testid={`manage-backends-row-${backend.name}`}
    >
      <button
        type="button"
        disabled={!canSelect}
        onClick={onSelect}
        className={cn(
          "flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left",
          canSelect && "cursor-pointer hover:bg-interactive-hover",
        )}
      >
        <BackendStatusDot isConnected={health?.isConnected ?? null} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm text-contrast">
              {backend.name}
            </span>
            <BackendVersion backend={backend} />
          </div>
          <span className="truncate text-xs text-muted">{backend.host}</span>
          <span
            data-testid={`manage-backends-status-${backend.name}`}
            className={cn(
              "text-xs",
              health?.isConnected === false
                ? "text-feedback-error"
                : "text-muted",
            )}
          >
            {statusLabel}
          </span>
          {health?.isConnected === false && health.lastError ? (
            <span
              data-testid={`manage-backends-status-detail-${backend.name}`}
              className="text-xs text-feedback-error"
            >
              {health.lastError}
            </span>
          ) : null}
        </div>
        <span className="rounded-full border border-border px-2 py-1 text-2xs uppercase text-text-tertiary">
          {t(I18nKey.BACKEND$KIND_LOCAL)}
        </span>
      </button>
      <div className="flex items-center gap-2 px-3">
        <button
          type="button"
          onClick={onEdit}
          data-testid={`manage-backends-edit-${backend.name}`}
          aria-label={t(I18nKey.BACKEND$EDIT)}
        >
          <Pencil className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          onClick={onRemove}
          data-testid={`manage-backends-remove-${backend.name}`}
          aria-label={t(I18nKey.BACKEND$REMOVE)}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </li>
  );
}
