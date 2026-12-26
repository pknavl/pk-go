// Amounts are typed and shown as decimals but sent as whole cents, which avoids rounding errors.

/** Pattern for amount inputs: 1250, 1250.5, 1,250.00 */
export const AMOUNT_PATTERN = "([0-9]+|[0-9]{1,3}(,[0-9]{3})+)(\\.[0-9]{1,2})?";

export function parseAmount(text: string): number | undefined {
  const trimmed = text.trim();
  return new RegExp(`^(?:${AMOUNT_PATTERN})$`).test(trimmed)
    ? Math.round(Number(trimmed.replaceAll(",", "")) * 100)
    : undefined;
}

export function formatAmount(cents: number): string {
  return (cents / 100).toFixed(2);
}
