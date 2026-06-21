"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ResetTransactions() {
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [message, setMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const router = useRouter();

  const handleReset = async () => {
    if (confirmText !== "RESET") {
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const response = await fetch("/api/reset-transactions", {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setMessage({
          type: "error",
          text: data.error || "Failed to reset data. Please try again.",
        });
        // Keep modal open on error so user can see the error and retry
      } else {
        setMessage({
          type: "success",
          text: "All transactions deleted.",
        });
        setShowModal(false);
        setConfirmText("");
        setMessage(null);
        // Refresh the dashboard to show updated data
        router.refresh();
      }
    } catch (error) {
      console.error("Reset error:", error);
      setMessage({
        type: "error",
        text: "Failed to reset data. Please try again.",
      });
      // Keep modal open on error so user can see the error and retry
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Accordion - Closed by default */}
      <div className="rounded-2xl frosted-glass overflow-hidden">
        {/* Closed state - Simple row */}
        {!isExpanded && (
          <button
            onClick={() => setIsExpanded(true)}
            className="w-full flex items-center justify-between p-4 hover:bg-white/5 transition-colors text-left"
          >
            <div className="flex items-center gap-3">
              <svg
                className="w-5 h-5 text-amber-500 dark:text-amber-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                />
              </svg>
              <span className="text-sm font-medium text-gray-900 dark:text-white">
                Reset data
              </span>
            </div>
            <svg
              className="w-5 h-5 text-gray-400 dark:text-gray-500"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
        )}

        {/* Expanded state */}
        {isExpanded && (
          <div className="p-6 space-y-4 border-t border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <svg
                  className="w-5 h-5 text-amber-500 dark:text-amber-400"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
                  />
                </svg>
                <div>
                  <h3 className="text-base font-semibold text-gray-900 dark:text-white">
                    Reset data
                  </h3>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 leading-relaxed">
                    Delete all your transactions permanently. This cannot be undone.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsExpanded(false)}
                className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <button
              onClick={() => setShowModal(true)}
              className="w-full rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-red-500/20 transition-all hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
            >
              Reset my data
            </button>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="mx-4 w-full max-w-md rounded-2xl frosted-glass shadow-2xl p-8">
            <h3 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Confirm Reset
            </h3>
            <p className="text-sm text-gray-600 dark:text-gray-400 mb-4 leading-relaxed">
              This will permanently delete all your transactions. This action cannot be undone.
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-4">
              Type <span className="font-mono font-semibold text-gray-900 dark:text-white">RESET</span> to confirm:
            </p>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value.toUpperCase())}
              placeholder="RESET"
              className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-red-500 focus:ring-2 focus:ring-red-500/20 dark:text-white dark:focus:border-red-400 transition-all mb-4"
              autoFocus
            />
            {message && (
              <div
                className={`mb-4 rounded-xl p-4 text-sm ${
                  message.type === "success"
                    ? "bg-green-50/80 text-green-800 dark:bg-green-900/20 dark:text-green-400"
                    : "bg-red-50/80 text-red-800 dark:bg-red-900/20 dark:text-red-400"
                }`}
              >
                {message.text}
              </div>
            )}
            <div className="flex items-center gap-4">
              <button
                onClick={handleReset}
                disabled={loading || confirmText !== "RESET"}
                className="flex-1 rounded-xl bg-red-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-red-500/20 transition-all hover:bg-red-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? "Resetting..." : "I understand, delete all"}
              </button>
              <button
                onClick={() => {
                  setShowModal(false);
                  setConfirmText("");
                  setMessage(null);
                }}
                disabled={loading}
                className="rounded-xl frosted-glass px-6 py-3 text-sm font-semibold text-gray-700 dark:text-white transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
