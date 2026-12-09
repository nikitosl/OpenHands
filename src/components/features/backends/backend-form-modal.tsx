import React from "react";
import { useTranslation } from "react-i18next";
import type { Backend } from "#/api/backend-registry/types";
import { validateLocalBackend } from "#/api/agent-server-compatibility";
import { useActiveBackendContext } from "#/contexts/active-backend-context";
import { I18nKey } from "#/i18n/declaration";
import { BrandButton } from "#/components/features/settings/brand-button";
import { ModalBackdrop } from "#/components/shared/modals/modal-backdrop";
import { ModalCloseButton } from "#/components/shared/modals/modal-close-button";
import { MODAL_MAX_WIDTH_VIEWPORT } from "#/components/shared/modals/modal-body";
import { cn } from "#/utils/utils";
import { modalTitleLgClassName } from "#/utils/modal-classes";

export type BackendFormMode = "add" | "edit";
export type BackendConnectionMethod = "manual";
export type BackendAddedSource = string;

interface BackendFormModalProps {
  mode: BackendFormMode;
  backend?: Backend;
  onClose: () => void;
  source?: BackendAddedSource;
  hideCloseButton?: boolean;
}

function isLocalAddress(hostname: string): boolean {
  const value = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return (
    value === "localhost" ||
    value === "::1" ||
    value === "0.0.0.0" ||
    /^127\./.test(value) ||
    /^10\./.test(value) ||
    /^192\.168\./.test(value) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(value) ||
    value.endsWith(".local") ||
    (!value.includes(".") && !value.includes(":"))
  );
}

function normalizeHost(host: string): string {
  const trimmed = host.trim().replace(/\/+$/, "");
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return trimmed;
  const bracketMatch = trimmed.match(/^\[([^\]]+)\]/);
  const hostname = bracketMatch
    ? bracketMatch[1]
    : (trimmed.match(/:/g) ?? []).length > 1
      ? trimmed
      : trimmed.split(":")[0];
  return `${isLocalAddress(hostname) ? "http" : "https"}://${trimmed}`;
}

function isValidHost(host: string): boolean {
  if (!host.trim() || /\s/.test(host)) return false;
  try {
    const url = new URL(normalizeHost(host));
    return /^https?:$/.test(url.protocol) && !!url.hostname;
  } catch {
    return false;
  }
}

const inputClassName =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-contrast";

export function BackendFormModal({
  mode,
  backend,
  onClose,
  hideCloseButton = false,
}: BackendFormModalProps) {
  const { t } = useTranslation("openhands");
  const { addBackend, updateBackend } = useActiveBackendContext();
  const root = mode === "add" ? "add-backend" : "edit-backend";
  const [name, setName] = React.useState(backend?.name ?? "");
  const [host, setHost] = React.useState(backend?.host ?? "");
  const [apiKey, setApiKey] = React.useState(backend?.apiKey ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const canSubmit = !!name.trim() && isValidHost(host) && !saving;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    const next = {
      name: name.trim(),
      host: normalizeHost(host),
      apiKey: apiKey.trim(),
      kind: "local" as const,
    };
    setSaving(true);
    setError(null);
    try {
      await validateLocalBackend(next, 5000);
      if (mode === "edit" && backend) updateBackend(backend.id, next);
      else addBackend(next);
      onClose();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : t(I18nKey.BACKEND$CONNECTION_TEST_FAILED, { host: next.host }),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalBackdrop
      onClose={hideCloseButton ? undefined : onClose}
      closeOnEscape={!hideCloseButton}
      closeOnBackdropClick={!hideCloseButton}
      aria-label={t(
        mode === "add" ? I18nKey.BACKEND$ADD_TITLE : I18nKey.BACKEND$EDIT_TITLE,
      )}
    >
      <div
        data-testid={hideCloseButton ? "onboarding-modal" : `${root}-modal`}
        className={cn(
          "relative w-full max-w-lg rounded-xl border border-border bg-base-secondary p-6",
          MODAL_MAX_WIDTH_VIEWPORT,
        )}
      >
        {!hideCloseButton && (
          <ModalCloseButton onClose={onClose} testId={`${root}-close`} />
        )}
        <h2 className={cn("pr-8", modalTitleLgClassName)}>
          {t(
            mode === "add"
              ? I18nKey.BACKEND$ADD_TITLE
              : I18nKey.BACKEND$EDIT_TITLE,
          )}
        </h2>
        <form
          data-testid={`${root}-form`}
          onSubmit={submit}
          className="mt-5 flex flex-col gap-4"
        >
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            {t(I18nKey.BACKEND$NAME_LABEL)}
            <input
              data-testid={`${root}-name`}
              className={inputClassName}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            {t(I18nKey.BACKEND$HOST_LABEL)}
            <input
              data-testid={`${root}-host`}
              className={inputClassName}
              value={host}
              onChange={(event) => setHost(event.target.value)}
              // A URL example is not translatable copy.
              // eslint-disable-next-line i18next/no-literal-string
              placeholder="http://localhost:8000"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm text-text-secondary">
            {t(I18nKey.BACKEND$KEY_LABEL)}
            <input
              data-testid={`${root}-api-key`}
              className={inputClassName}
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
            />
          </label>
          {error && (
            <p
              data-testid={`${root}-error`}
              className="text-sm text-feedback-error"
            >
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <BrandButton
              type="button"
              variant="secondary"
              testId={`${root}-cancel`}
              onClick={onClose}
            >
              {t(I18nKey.BUTTON$CANCEL)}
            </BrandButton>
            <BrandButton
              type="submit"
              variant="primary"
              testId={`${root}-submit`}
              isDisabled={!canSubmit}
            >
              {t(I18nKey.BUTTON$SAVE)}
            </BrandButton>
          </div>
        </form>
      </div>
    </ModalBackdrop>
  );
}
