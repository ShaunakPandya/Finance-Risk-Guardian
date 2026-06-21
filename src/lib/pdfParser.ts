import pdf from "pdf-parse";
import { NormalizedTransactionInput, roundCurrency, normalizeDescription } from "./ingestionUtils";

export type ParsedPdfRow = NormalizedTransactionInput & {
  source: "pdf";
  confidence: "high" | "medium" | "low";
  flags: string[];
  raw?: string;
};

const DATE_REGEX = /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+([(+\-]?\$?\(?[\d,]+(?:\.\d{1,2})?\)?(?:\s*cr|\s*CR)?)$/;
const SECTION_HEADERS = {
  deposits: /deposits and other additions/i,
  withdrawals: /withdrawals and other subtractions/i,
  fees: /service fees/i,
};

type Section = "deposits" | "withdrawals" | "fees" | null;

function toIsoDate(input: string): string | null {
  const [month, day, yearPart] = input.split(/[/-]/);
  if (!month || !day || !yearPart) return null;
  const year = yearPart.length === 2 ? `20${yearPart}` : yearPart;
  const iso = `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : iso;
}

function parseAmount(raw: string, description: string): { value: number; flags: string[] } {
  let working = raw.replace(/\s*(cr|CR)\s*$/, "").trim();
  const hasCreditMarker = /cr$/i.test(raw.trim());
  const hasParens = /\(.*\)/.test(working);
  working = working.replace(/[\$,()]/g, "");
  const n = parseFloat(working);
  const flags: string[] = [];
  if (isNaN(n)) {
    return { value: 0, flags: ["missing_amount"] };
  }

  // Heuristic: payments/refunds/credits are income, others are expenses
  const descLower = description.toLowerCase();
  const looksCredit =
    hasCreditMarker ||
    descLower.includes("payment") ||
    descLower.includes("refund") ||
    descLower.includes("credit") ||
    descLower.includes("reversal");

  let value = n;
  if (hasParens) value = -Math.abs(n);
  if (!hasParens && !looksCredit) value = -Math.abs(n);
  if (!hasParens && looksCredit) value = Math.abs(n);

  return { value: roundCurrency(value), flags };
}

export async function parsePdfTransactions(buffer: Buffer): Promise<{
  rows: ParsedPdfRow[];
  summary: { extracted: number; flagged: number; netCashDelta: number };
}> {
  const data = await pdf(buffer);
  const text = data.text || "";
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows: ParsedPdfRow[] = [];
  let currentSection: Section = null;

  const isTotalLine = (line: string) => /^total\s/i.test(line);

  for (const line of lines) {
    // Detect section headers
    if (SECTION_HEADERS.deposits.test(line)) {
      currentSection = "deposits";
      continue;
    }
    if (SECTION_HEADERS.withdrawals.test(line)) {
      currentSection = "withdrawals";
      continue;
    }
    if (SECTION_HEADERS.fees.test(line)) {
      currentSection = "fees";
      continue;
    }

    // Skip totals and non-transaction text
    if (isTotalLine(line)) continue;
    if (!/\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(line)) continue;

    // First try the legacy pattern (credit card style)
    const legacyMatch = line.match(DATE_REGEX);
    if (legacyMatch) {
      const [, dateRaw, descRaw, amountRaw] = legacyMatch;
      const isoDate = toIsoDate(dateRaw);
      const { value: parsedAmount, flags: amountFlags } = parseAmount(amountRaw, descRaw);
      const flags: string[] = [...amountFlags];
      if (!isoDate) flags.push("invalid_date");
      if (!descRaw || descRaw.trim().length === 0) flags.push("missing_description");
      const confidence: ParsedPdfRow["confidence"] =
        flags.length === 0 ? "high" : flags.length <= 2 ? "medium" : "low";
      rows.push({
        date: isoDate || dateRaw,
        amount: parsedAmount,
        description: descRaw.trim(),
        category: null,
        source: "pdf",
        confidence,
        flags,
        raw: line,
      });
      continue;
    }

    // Bank of America style: "MM/DD/YY Description Amount"
    const sectionAwareMatch =
      line.match(
        /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\s+(.+?)\s+(-?\$?[\d,]+(?:\.\d{1,2})?)$/
      ) || null;

    if (sectionAwareMatch) {
      const [, dateRaw, descRaw, amountRaw] = sectionAwareMatch;
      const isoDate = toIsoDate(dateRaw);
      const cleanAmount = amountRaw.replace(/[\$,]/g, "");
      let numeric = parseFloat(cleanAmount);
      const flags: string[] = [];

      if (isNaN(numeric)) {
        flags.push("missing_amount");
        numeric = 0;
      }

      const hadExplicitSign = /-/.test(cleanAmount);
      // If no explicit sign, infer from section
      if (!hadExplicitSign && currentSection) {
        if (currentSection === "withdrawals" || currentSection === "fees") {
          numeric = -Math.abs(numeric);
          flags.push("section_inferred_sign");
        } else if (currentSection === "deposits") {
          numeric = Math.abs(numeric);
          flags.push("section_inferred_sign");
        }
      }

      const amount = roundCurrency(numeric);
      if (amount === 0) flags.push("zero_amount");
      if (!isoDate) flags.push("invalid_date");
      if (!descRaw || descRaw.trim().length === 0) flags.push("missing_description");

      const confidence: ParsedPdfRow["confidence"] =
        flags.length === 0 ? "high" : flags.length <= 2 ? "medium" : "low";

      rows.push({
        date: isoDate || dateRaw,
        amount,
        description: descRaw.trim(),
        category: null,
        source: "pdf",
        confidence,
        flags,
        raw: line,
      });
    }
  }

  const netCashDelta = roundCurrency(rows.reduce((sum, r) => sum + r.amount, 0));
  const flagged = rows.filter((r) => r.flags.length > 0 || r.confidence !== "high").length;

  return {
    rows,
    summary: {
      extracted: rows.length,
      flagged,
      netCashDelta,
    },
  };
}

