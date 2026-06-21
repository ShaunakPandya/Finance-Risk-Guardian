"use client";

import { useCallback, useRef, useState } from "react";
import ImportReview, { ReviewRow, ImportSummary } from "@/components/ImportReview";

export default function UploadPage() {
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>([]);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [loadingCommit, setLoadingCommit] = useState(false);
  const [csvLoading, setCsvLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );
  const dropRef = useRef<HTMLDivElement | null>(null);

  const resetPdfState = () => {
    setReviewRows([]);
    setSummary(null);
  };

  const handleCsvSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!csvFile) {
      setMessage({ type: "error", text: "Please select a CSV file" });
      return;
    }
    setCsvLoading(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", csvFile);
      const response = await fetch("/api/upload-transactions", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage({
          type: "error",
          text: data?.error || "Failed to upload transactions",
        });
      } else {
        setMessage({
          type: "success",
          text: `Successfully inserted ${data.inserted} rows`,
        });
        setCsvFile(null);
        const fileInput = document.getElementById("csv-file") as HTMLInputElement | null;
        if (fileInput) fileInput.value = "";
      }
    } catch (err) {
      console.error("CSV upload error:", err);
      setMessage({ type: "error", text: "Failed to upload CSV. Please try again." });
    } finally {
      setCsvLoading(false);
    }
  };

  const handleCsvFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    if (selected.type === "text/csv" || selected.name.endsWith(".csv")) {
      setCsvFile(selected);
      setMessage(null);
    } else {
      setMessage({ type: "error", text: "Please select a CSV file" });
      e.target.value = "";
    }
  };

  const handlePdfPreview = async (file: File) => {
    setLoadingPreview(true);
    setMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch("/api/upload-pdf", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage({ type: "error", text: data?.error || "Failed to parse PDF" });
        resetPdfState();
        return;
      }
      setReviewRows(data.rows || []);
      setSummary(data.summary || null);
      setMessage({
        type: "success",
        text: `Parsed ${data.summary?.extracted || 0} rows. Review before saving.`,
      });
    } catch (err) {
      console.error("PDF preview error:", err);
      setMessage({ type: "error", text: "Failed to process PDF. Please try again." });
      resetPdfState();
    } finally {
      setLoadingPreview(false);
    }
  };

  const handlePdfCommit = async () => {
    setLoadingCommit(true);
    setMessage(null);
    try {
      const response = await fetch("/api/upload-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows: reviewRows }),
      });
      const data = await response.json();
      if (!response.ok) {
        setMessage({ type: "error", text: data?.error || "Failed to save transactions" });
        return;
      }
      setMessage({
        type: "success",
        text: `Saved ${data.inserted} transactions`,
      });
      resetPdfState();
    } catch (err) {
      console.error("PDF commit error:", err);
      setMessage({ type: "error", text: "Failed to save. Please try again." });
    } finally {
      setLoadingCommit(false);
    }
  };

  const onDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      if (loadingPreview) return;
      const dropped = e.dataTransfer.files?.[0];
      if (!dropped) return;
      if (dropped.type === "application/pdf") {
        handlePdfPreview(dropped);
      } else if (dropped.type === "text/csv" || dropped.name.endsWith(".csv")) {
        setCsvFile(dropped);
        setMessage({ type: "success", text: `CSV selected: ${dropped.name}` });
      } else {
        setMessage({ type: "error", text: "Only PDF or CSV files are supported here." });
      }
    },
    [loadingPreview]
  );

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const disableSave =
    loadingCommit ||
    reviewRows.length === 0 ||
    reviewRows.some(
      (row) =>
        row.keep !== false &&
        (!row.date || !row.description || isNaN(row.amount) || row.amount === 0)
    );

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 sm:px-8 space-y-10">
      <div className="mb-4">
        <h1 className="text-4xl font-bold text-gray-900 dark:text-white tracking-tight mb-3">
          Upload Transactions
        </h1>
        <p className="text-lg text-gray-600 dark:text-gray-300 leading-relaxed">
          PDF-first ingestion with review. CSV remains available as fallback.
        </p>
      </div>

      {message && (
        <div
          className={`rounded-xl p-4 ${
            message.type === "success"
              ? "bg-green-50/80 text-green-800 dark:bg-green-900/20 dark:text-green-400 ring-1 ring-green-200/50 dark:ring-green-800/30"
              : "bg-red-50/80 text-red-800 dark:bg-red-900/20 dark:text-red-400 ring-1 ring-red-200/50 dark:ring-red-800/30"
          }`}
        >
          <p className="text-sm font-medium">{message.text}</p>
        </div>
      )}

      <div
        ref={dropRef}
        onDrop={onDrop}
        onDragOver={onDragOver}
        className="rounded-2xl border-2 border-dashed border-white/15 bg-white/5 dark:bg-white/5 p-6 sm:p-8 flex flex-col gap-4 text-center cursor-pointer"
        onClick={() => dropRef.current?.querySelector("input")?.click()}
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-500/10 text-blue-500">
          <svg
            className="w-6 h-6"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5h10.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H6.75A1.5 1.5 0 005.25 6v12a1.5 1.5 0 001.5 1.5z" />
          </svg>
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900 dark:text-white">
            Drag & drop a PDF statement
          </p>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            We’ll parse, flag issues, and let you review before saving. CSV files are also accepted.
          </p>
        </div>
        <div className="flex justify-center">
          <label className="relative cursor-pointer rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">
            {loadingPreview ? "Processing..." : "Select PDF or CSV"}
            <input
              type="file"
              accept=".pdf,.csv"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                if (f.type === "application/pdf" || f.name.endsWith(".pdf")) {
                  handlePdfPreview(f);
                } else if (f.type === "text/csv" || f.name.endsWith(".csv")) {
                  setCsvFile(f);
                  setMessage({ type: "success", text: `CSV selected: ${f.name}` });
                } else {
                  setMessage({ type: "error", text: "Please choose a PDF or CSV file" });
                }
              }}
            />
          </label>
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-500">
          We never invent data. Low-confidence rows and duplicates are highlighted before you save.
        </p>
      </div>

      {reviewRows.length > 0 && (
        <div className="space-y-6">
          <ImportReview rows={reviewRows} summary={summary} onChange={setReviewRows} />
          <div className="flex justify-end">
            <button
              onClick={handlePdfCommit}
              disabled={disableSave}
              className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loadingCommit ? "Saving..." : "Save reviewed rows"}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl frosted-glass p-8">
        <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">
          CSV fallback
        </h3>
        <form onSubmit={handleCsvSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="csv-file"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Select CSV File
            </label>
            <input
              id="csv-file"
              type="file"
              accept=".csv"
              onChange={handleCsvFileChange}
              disabled={csvLoading}
              className="block w-full text-sm text-gray-500 dark:text-gray-400
                file:mr-4 file:py-2.5 file:px-5
                file:rounded-xl file:border-0
                file:text-sm file:font-semibold
                file:bg-blue-600 file:text-white
                hover:file:bg-blue-500
                file:transition-all
                disabled:opacity-50 disabled:cursor-not-allowed"
            />
            {csvFile && (
              <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                Selected: {csvFile.name}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={csvLoading || !csvFile}
            className="w-full rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {csvLoading ? "Uploading..." : "Upload CSV"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-white/10">
          <h4 className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
            CSV Format Requirements
          </h4>
          <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-2 leading-relaxed">
            <li>
              Must include <code className="font-mono bg-white/10 dark:bg-white/5 px-2 py-1 rounded">date</code> and{" "}
              <code className="font-mono bg-white/10 dark:bg-white/5 px-2 py-1 rounded">amount</code> columns
            </li>
            <li>
              Optional columns:{" "}
              <code className="font-mono bg-white/10 dark:bg-white/5 px-2 py-1 rounded">description</code>,{" "}
              <code className="font-mono bg-white/10 dark:bg-white/5 px-2 py-1 rounded">category</code>
            </li>
            <li>Column names are case-insensitive</li>
            <li>Empty rows will be skipped</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

