export interface BudgetLimitError {
  message: string;
  link: { href: string; label: string; openInNewTab: boolean };
}

/** Local agent servers do not expose organization budget limits. */
export function useBudgetLimitError(
  _errorMessage: string | null,
): BudgetLimitError | null {
  return null;
}
