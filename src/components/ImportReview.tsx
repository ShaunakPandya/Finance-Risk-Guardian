"use client";

import { useMemo } from "react";

export type ReviewRow = {
  id: string;
  date: string;
  description: string;
  amount: number;
  category: string | null;
  flags: string[];
  confidence: "high" | "medium" | "low";
  isDuplicate?: boolean;
  keep?: boolean;
};

export type ImportSummary = {
  extracted: number;
  flagged: number;
  netCashDelta: number;
  duplicates?: number;
};

interface ImportReviewProps {
  rows: ReviewRow[];
  summary: ImportSummary | null;
  onChange: (rows: ReviewRow[]) => void;
}

export default function ImportReview({ rows, summary, onChange }: ImportReviewProps) {
  const anyInvalid = useMemo(
    () =>
      rows.some(
        (row) =>
          row.keep !== false &&
          (!row.date || !row.description || isNaN(row.amount) || row.amount === 0)
      ),
    [rows]
  );

  const handleToggleKeep = (id: string) => {
    onChange(
      rows.map((row) =>
        row.id === id ? { ...row, keep: row.keep === false ? true : false } : row
      )
    );
  };

  const handleFieldChange = (id: string, field: keyof ReviewRow, value: string) => {
    onChange(
      rows.map((row) =>
        row.id === id
          ? {
              ...row,
              [field]:
                field === "amount"
                  ? Number(value)
                  : field === "category"
                    ? value || null
                    : value,
            }
          : row
      )
    );
  };

  const keptCount = rows.filter((r) => r.keep !== false).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl frosted-glass p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
              Review & confirm
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Edit any rows, restore duplicates, and drop bad lines before saving.
            </p>
          </div>
          {summary && (
            <div className="flex flex-wrap gap-3 text-sm">
              <Badge label="Extracted" value={summary.extracted} />
              <Badge label="Flagged" value={summary.flagged} tone="amber" />
              <Badge label="Net cash" value={summary.netCashDelta.toFixed(2)} tone="blue" prefix="$" />
              {summary.duplicates !== undefined && (
                <Badge label="Duplicates" value={summary.duplicates} tone="pink" />
              )}
            </div>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl frosted-glass">
        <table className="min-w-full divide-y divide-white/5">
          <thead>
            <tr className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              <th className="px-4 py-3 text-left">Keep</th>
              <th className="px-4 py-3 text-left">Date</th>
              <th className="px-4 py-3 text-left">Description</th>
              <th className="px-4 py-3 text-left">Category</th>
              <th className="px-4 py-3 text-right">Amount</th>
              <th className="px-4 py-3 text-left">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.map((row) => (
              <tr key={row.id} className="text-sm">
                <td className="px-4 py-3">
                  <input
                    type="checkbox"
                    checked={row.keep !== false}
                    onChange={() => handleToggleKeep(row.id)}
                    className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="date"
                    value={row.date}
                    onChange={(e) => handleFieldChange(row.id, "date", e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-900 dark:text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    value={row.description}
                    onChange={(e) => handleFieldChange(row.id, "description", e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-900 dark:text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </td>
                <td className="px-4 py-3">
                  <input
                    type="text"
                    value={row.category || ""}
                    onChange={(e) => handleFieldChange(row.id, "category", e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-gray-900 dark:text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </td>
                <td className="px-4 py-3 text-right">
                  <input
                    type="number"
                    value={row.amount}
                    onChange={(e) => handleFieldChange(row.id, "amount", e.target.value)}
                    className="w-28 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-right text-gray-900 dark:text-white focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20"
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <ConfidencePill level={row.confidence} />
                    {row.isDuplicate && (
                      <span className="rounded-full bg-pink-500/15 px-2 py-1 text-[11px] font-semibold text-pink-500 ring-1 ring-pink-500/30">
                        Duplicate (auto-dropped)
                      </span>
                    )}
                    {row.flags.length > 0 && (
                      <span className="rounded-full bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-600 ring-1 ring-amber-500/30">
                        {row.flags.join(", ")}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {keptCount} rows will be saved. {anyInvalid ? "Fix highlighted rows to enable save." : ""}
        </p>
      </div>
    </div>
  );
}

function ConfidencePill({ level }: { level: "high" | "medium" | "low" }) {
  const tone =
    level === "high"
      ? "bg-green-500/15 text-green-500 ring-green-500/30"
      : level === "medium"
        ? "bg-amber-500/15 text-amber-600 ring-amber-500/30"
        : "bg-yellow-500/15 text-yellow-600 ring-yellow-500/30";
  return (
    <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ${tone}`}>
      {level.charAt(0).toUpperCase() + level.slice(1)} confidence
    </span>
  );
}

function Badge({
  label,
  value,
  tone = "slate",
  prefix = "",
}: {
  label: string;
  value: number | string;
  tone?: "slate" | "amber" | "blue" | "pink";
  prefix?: string;
}) {
  const toneMap: Record<typeof tone, string> = {
    slate: "bg-white/5 text-gray-900 dark:text-gray-100 ring-white/10",
    amber: "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/30",
    blue: "bg-blue-500/15 text-blue-700 dark:text-blue-300 ring-blue-500/30",
    pink: "bg-pink-500/15 text-pink-700 dark:text-pink-300 ring-pink-500/30",
  };
  return (
    <span className={`rounded-full px-3 py-1 font-semibold ring-1 ${toneMap[tone]}`}>
      {label}: {prefix}
      {value}
    </span>
  );
}

