"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface GoalSectionProps {
  initialGoal: string | null | undefined;
}

/**
 * Strips the GOAL_CHECK_###: prefix from goal text
 */
function cleanGoalText(goal: string | null | undefined): string {
  if (!goal) return "";
  return goal.replace(/^GOAL_CHECK_\d+:\s*/i, "");
}

export default function GoalSection({ initialGoal }: GoalSectionProps) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [goalText, setGoalText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentGoal, setCurrentGoal] = useState(initialGoal);

  // Sync state when prop changes (e.g., after router.refresh())
  useEffect(() => {
    setCurrentGoal(initialGoal);
  }, [initialGoal]);

  const cleanedGoal = cleanGoalText(currentGoal);
  const originalCleanedGoal = cleanGoalText(initialGoal);
  const originalRawGoal = (initialGoal || "").trim();

  const handleEdit = () => {
    // Prefill with cleaned version (not raw stored value)
    setGoalText(cleanedGoal);
    setError(null);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setGoalText(cleanedGoal);
    setError(null);
    setIsEditing(false);
  };

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);

    try {
      // Clean the goal text before saving
      const cleanedInput = goalText.trim();
      const goalToSave = cleanedInput === "" ? null : cleanedInput;

      const response = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          goal_summary: goalToSave,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to save goal");
      }

      const data = await response.json();
      setCurrentGoal(data.profile?.goal_summary || null);
      setIsEditing(false);
      
      // Dispatch event to trigger insights refresh
      window.dispatchEvent(new CustomEvent("profile:updated"));
      
      // Refresh the page to show updated goal
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save goal");
    } finally {
      setIsSaving(false);
    }
  };

  // Check if goal has changed from the original
  // Allow saving if: text changed OR original had prefix (so we can remove it)
  const currentText = goalText.trim();
  const originalHadPrefix = originalRawGoal !== "" && cleanGoalText(originalRawGoal) !== originalRawGoal;
  const hasChanged = currentText !== originalCleanedGoal || originalHadPrefix;

  if (isEditing) {
    return (
      <div className="rounded-2xl frosted-glass p-6">
        <div className="space-y-5">
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white">
            Your goal
          </h3>
          <textarea
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
            rows={4}
            className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-3 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all leading-relaxed"
            placeholder="Enter your financial goal..."
          />
          {error && (
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          )}
          <div className="flex items-center gap-3">
            <button
              onClick={handleSave}
              disabled={isSaving || !hasChanged}
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? "Saving..." : "Save"}
            </button>
            <button
              onClick={handleCancel}
              disabled={isSaving}
              className="rounded-xl frosted-glass px-5 py-2.5 text-sm font-semibold text-gray-700 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed dark:text-gray-300 transition-all"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (currentGoal && cleanedGoal) {
    return (
      <div className="rounded-2xl frosted-glass p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 flex-1 min-w-0">
            <div className="flex-shrink-0 mt-1">
              <svg
                className="w-5 h-5 text-blue-500 dark:text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                strokeWidth="2"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
                Your goal
              </h3>
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                {cleanedGoal.length > 100 ? `${cleanedGoal.substring(0, 100)}...` : cleanedGoal}
              </p>
            </div>
          </div>
          <button
            onClick={handleEdit}
            className="flex-shrink-0 text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            Edit
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl frosted-glass p-6">
      <div className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-1">
          <svg
            className="w-5 h-5 text-gray-500 dark:text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth="2"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z"
            />
          </svg>
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-2">
            Your goal
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400 mb-3 leading-relaxed">
            Add a financial goal to get more personalized insights.
          </p>
          <a
            href="/profile"
            className="inline-block text-sm font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            Add goal →
          </a>
        </div>
      </div>
    </div>
  );
}

