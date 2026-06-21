// Shared helpers for ingestion flows (PDF/CSV) to keep rounding and duplicate handling consistent.

export type NormalizedTransactionInput = {
  date: string;
  amount: number;
  description: string | null;
  category?: string | null;
};

export function roundCurrency(value: number): number {
  if (!isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function normalizeDescription(desc: string | null | undefined): string {
  if (!desc) return "";
  return desc.trim().toLowerCase().replace(/\s+/g, " ");
}

export function buildDuplicateKey(row: NormalizedTransactionInput): string {
  const descKey = normalizeDescription(row.description || "");
  return `${row.date}::${roundCurrency(row.amount)}::${descKey}`;
}

export function markDuplicates<T extends NormalizedTransactionInput>(
  incoming: T[],
  existing: NormalizedTransactionInput[]
): Array<T & { isDuplicate: boolean }> {
  const existingKeys = new Set(existing.map(buildDuplicateKey));
  return incoming.map((row) => ({
    ...row,
    isDuplicate: existingKeys.has(buildDuplicateKey(row)),
  }));
}

