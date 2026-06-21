"use client";

import { useEffect, useState, useCallback } from "react";

interface InsightsData {
  summary: string;
  riskLevel: "low" | "medium" | "high";
  cashflowOutlook: string;
  cashflow_outlook?: string;
  suggestions: string[];
  general_suggestions?: string[];
  watchouts: string[];
  risk_type: string;
  risk_drivers: string[];
  confidence: "low" | "medium" | "high";
  selected_days: number | null;
  used_days: number;
  available_days: number;
  goal_alignment_summary?: string;
  goal_specific_actions?: string[];
}

interface AiInsightsProps {
  column?: "left" | "right";
}

export default function AiInsights({ column }: AiInsightsProps = {}) {
  const [selectedDays, setSelectedDays] = useState<string>("60");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<InsightsData | null>(null);
  const [notEnoughData, setNotEnoughData] = useState(false);
  const [infoMessage, setInfoMessage] = useState<string>("");
  const [availableDays, setAvailableDays] = useState<number>(0);
  const [riskDriversExpanded, setRiskDriversExpanded] = useState(false);
  const [watchoutsExpanded, setWatchoutsExpanded] = useState(false);
  const [suggestionsExpanded, setSuggestionsExpanded] = useState(false);
  const [debounceTimer, setDebounceTimer] = useState<NodeJS.Timeout | null>(null);

  // Sync selectedDays across all AiInsights instances
  useEffect(() => {
    const handleDaysChange = (event: Event) => {
      const customEvent = event as CustomEvent;
      if (customEvent.detail?.days && customEvent.detail.days !== selectedDays) {
        setSelectedDays(customEvent.detail.days);
      }
    };

    window.addEventListener("insights:days-changed", handleDaysChange);
    return () => {
      window.removeEventListener("insights:days-changed", handleDaysChange);
    };
  }, [selectedDays]);

  const fetchInsights = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      setNotEnoughData(false);

      const url = `/api/insights?days=${selectedDays}`;
      const response = await fetch(url, {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Failed to load insights");
        return;
      }

      if (result.notEnoughData || result.status === "not_enough_data") {
        setNotEnoughData(true);
        setInfoMessage(result.message || "Not enough data for insights.");
        setAvailableDays(result.available_days || 0);
        return;
      }

      setData(result);
      setAvailableDays(result.available_days || 0);
      
      // Emit event for TodaysFocus to consume
      window.dispatchEvent(new CustomEvent("insights:updated", {
        detail: {
          risk_drivers: result.risk_drivers || [],
          confidence: result.confidence,
          used_days: result.used_days,
        }
      }));
    } catch (err) {
      console.error("Error fetching insights:", err);
      setError("Failed to load insights. Please try again later.");
    } finally {
      setLoading(false);
    }
  }, [selectedDays]);

  // Debounced fetch with 500ms delay
  useEffect(() => {
    // Clear existing timer
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    // Set new timer
    const timer = setTimeout(() => {
      fetchInsights();
    }, 500);

    setDebounceTimer(timer);

    // Cleanup
    return () => {
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [selectedDays]);

  // Initial fetch on mount
  useEffect(() => {
    fetchInsights();
  }, []);

  // Listen for profile updates and refetch insights (debounced)
  useEffect(() => {
    const handleProfileUpdate = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      const timer = setTimeout(() => {
        fetchInsights();
      }, 500);
      setDebounceTimer(timer);
    };

    window.addEventListener("profile:updated", handleProfileUpdate);
    return () => {
      window.removeEventListener("profile:updated", handleProfileUpdate);
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
    };
  }, []);

  // Sanitize watchouts and suggestions
  const cleanWatchouts = (data?.watchouts ?? []).map((w) => (w ?? "").trim()).filter(Boolean);
  const suggestionSource =
    data?.general_suggestions && data.general_suggestions.length > 0
      ? data.general_suggestions
      : data?.suggestions ?? [];
  const cleanSuggestions = suggestionSource.map((s) => (s ?? "").trim()).filter(Boolean);

  // Render right column (What to do next card)
  if (column === "right") {
    if (loading || !data) {
      return (
        <div className="rounded-2xl bg-white/5 dark:bg-slate-900/40 backdrop-blur-md ring-1 ring-white/10 dark:ring-white/10 shadow-lg shadow-black/20 p-6">
          <p className="text-[15px] text-gray-600 dark:text-gray-400">Loading suggestions...</p>
        </div>
      );
    }

    // Helper to calculate similarity between two strings
    const calculateSimilarity = (str1: string, str2: string): number => {
      const words1 = new Set(str1.toLowerCase().split(/\s+/));
      const words2 = new Set(str2.toLowerCase().split(/\s+/));
      const intersection = new Set([...words1].filter(w => words2.has(w)));
      const union = new Set([...words1, ...words2]);
      return intersection.size / union.size;
    };

    // Dedupe goal_specific_actions
    const dedupeActions = (actions: string[]): string[] => {
      const deduped: string[] = [];
      for (const action of actions) {
        const isDuplicate = deduped.some(existing => calculateSimilarity(action, existing) > 0.6);
        if (!isDuplicate) {
          deduped.push(action);
        }
      }
      return deduped;
    };

    // Prefer goal_specific_actions when goal exists, otherwise use suggestions
    const hasGoal = !!(data.goal_specific_actions && data.goal_specific_actions.length > 0);
    const goalActions = dedupeActions((data.goal_specific_actions || []).map(a => (a ?? "").trim()).filter(Boolean));
    
    let displayItems: string[] = [];
    let remainingItems: string[] = [];
    
    if (hasGoal && goalActions.length > 0) {
      // Show deduped goal-specific actions first (up to 3), then suggestions only if needed
      displayItems = goalActions.slice(0, 3);
      const remainingGoalActions = goalActions.slice(3);
      // Only show suggestions if we don't have enough goal actions
      if (displayItems.length < 3 && cleanSuggestions.length > 0) {
        displayItems = [...displayItems, ...cleanSuggestions.slice(0, 3 - displayItems.length)];
      }
      remainingItems = [...remainingGoalActions, ...cleanSuggestions];
    } else if (cleanSuggestions.length > 0) {
      // No goal, use generic suggestions
      displayItems = cleanSuggestions.slice(0, 3);
      remainingItems = cleanSuggestions.slice(3);
    } else {
      return null;
    }
    
    // CRITICAL: Dedupe the final displayItems list to ensure no near-duplicates appear
    displayItems = dedupeActions(displayItems);
    remainingItems = dedupeActions(remainingItems);

    return (
      <div className="rounded-2xl frosted-glass p-6">
        <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-5">
          What to do next
        </h3>
        <div className="space-y-4">
          {displayItems.map((item, index) => (
            <div key={index} className="flex items-start gap-3">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 text-xs font-bold flex items-center justify-center mt-0.5">
                {index + 1}
              </span>
              <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed flex-1">
                {item}
              </p>
            </div>
          ))}
          {remainingItems.length > 0 && (
            <>
              {suggestionsExpanded && (
                <div className="space-y-4 pt-5 border-t border-white/10">
                  {remainingItems.map((item, index) => (
                    <div key={index + displayItems.length} className="flex items-start gap-3">
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-blue-500/20 text-blue-400 text-xs font-bold flex items-center justify-center mt-0.5">
                        {index + displayItems.length + 1}
                      </span>
                      <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed flex-1">
                        {item}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              <button
                onClick={() => setSuggestionsExpanded(!suggestionsExpanded)}
                className="text-sm text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 font-medium transition-colors mt-3"
              >
                {suggestionsExpanded ? "Show less" : `View ${remainingItems.length} more`}
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  // Render left column (default)
  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
            Analysis Window
          </label>
          <select
            value={selectedDays}
            onChange={(e) => {
              const newDays = e.target.value;
              setSelectedDays(newDays);
              // Emit event to sync with other AiInsights instances
              window.dispatchEvent(new CustomEvent("insights:days-changed", {
                detail: { days: newDays }
              }));
            }}
            className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-[15px] text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
            disabled={loading}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="60">Last 60 days</option>
            <option value="90">Last 90 days</option>
            <option value="180">Last 180 days</option>
            <option value="all">All available data</option>
          </select>
        </div>
        <p className="text-[15px] text-gray-600 dark:text-gray-400">
          Analyzing your recent transactions...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div>
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
            Analysis Window
          </label>
          <select
            value={selectedDays}
            onChange={(e) => {
              const newDays = e.target.value;
              setSelectedDays(newDays);
              // Emit event to sync with other AiInsights instances
              window.dispatchEvent(new CustomEvent("insights:days-changed", {
                detail: { days: newDays }
              }));
            }}
            className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-[15px] text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
            disabled={loading}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="60">Last 60 days</option>
            <option value="90">Last 90 days</option>
            <option value="180">Last 180 days</option>
            <option value="all">All available data</option>
          </select>
        </div>
        <p className="text-[15px] text-red-600 dark:text-red-400">{error}</p>
      </div>
    );
  }

  if (notEnoughData) {
    return (
      <div className="space-y-6">
        <div>
          <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-2">
            Analysis Window
          </label>
          <select
            value={selectedDays}
            onChange={(e) => {
              const newDays = e.target.value;
              setSelectedDays(newDays);
              // Emit event to sync with other AiInsights instances
              window.dispatchEvent(new CustomEvent("insights:days-changed", {
                detail: { days: newDays }
              }));
            }}
            className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-[15px] text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
            disabled={loading}
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="60">Last 60 days</option>
            <option value="90">Last 90 days</option>
            <option value="180">Last 180 days</option>
            <option value="all">All available data</option>
          </select>
        </div>
        <p className="text-[15px] text-gray-600 dark:text-gray-400">{infoMessage}</p>
        {availableDays > 0 && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Available data: {availableDays} days
          </p>
        )}
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="space-y-10">
      {/* Analysis Window Control */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Analysis Window
        </label>
        <select
          value={selectedDays}
          onChange={(e) => setSelectedDays(e.target.value)}
          className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
          disabled={loading}
        >
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
          <option value="60">Last 60 days</option>
          <option value="90">Last 90 days</option>
          <option value="180">Last 180 days</option>
          <option value="all">All available data</option>
        </select>
      </div>

      {/* Goal Alignment */}
      {(data.goal_alignment_summary || (data.goal_specific_actions && data.goal_specific_actions.length > 0)) && (
        <div className="pl-4 border-l-4 border-blue-500 dark:border-blue-400">
          <div className="mb-3">
            <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">Goal alignment</span>
          </div>
          {data.goal_alignment_summary && (
            <p className="text-base text-gray-700 dark:text-gray-300 mb-3 leading-relaxed">
              {data.goal_alignment_summary}
            </p>
          )}
          {data.goal_specific_actions && data.goal_specific_actions.length > 0 && (
            <div className="space-y-2">
              {data.goal_specific_actions.map((action, index) => (
                <p key={index} className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
                  • {action}
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Summary */}
      {data.summary && (
        <p className="text-xl text-gray-700 dark:text-gray-300 leading-relaxed font-medium">
          {data.summary}
        </p>
      )}

      {/* Cashflow Outlook */}
      {(data.cashflow_outlook || data.cashflowOutlook) && (
        <p className="text-base text-gray-600 dark:text-gray-400 leading-relaxed">
          {data.cashflow_outlook || data.cashflowOutlook}
        </p>
      )}

      {/* Risk Drivers Section - Collapsible with preview */}
      {(data.risk_type || (data.risk_drivers && data.risk_drivers.length > 0)) && (
        <div className="pt-8 border-t border-white/10">
          <button
            onClick={() => setRiskDriversExpanded(!riskDriversExpanded)}
            className="flex items-center justify-between w-full text-left group"
          >
            <div className="flex-1">
              <h4 className="text-base font-semibold text-gray-700 dark:text-gray-300 mb-2">
                Why this risk?
              </h4>
              {!riskDriversExpanded && data.risk_drivers && data.risk_drivers.length > 0 && (
                <p className="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
                  {data.risk_drivers[0]}
                </p>
              )}
            </div>
            <svg
              className={`w-5 h-5 text-gray-500 dark:text-gray-400 transition-transform flex-shrink-0 ml-4 group-hover:text-gray-700 dark:group-hover:text-gray-300 ${
                riskDriversExpanded ? "rotate-180" : ""
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
          {riskDriversExpanded && (
            <div className="mt-4 space-y-3">
              {data.risk_type && (
                <p className="text-sm font-medium text-gray-800 dark:text-gray-200">
                  {data.risk_type}
                </p>
              )}
              {data.risk_drivers && data.risk_drivers.length > 0 && (
                <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-2 list-disc list-inside leading-relaxed">
                  {data.risk_drivers.slice(0, 3).map((driver, index) => (
                    <li key={index}>{driver}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {/* Watchouts Section - Collapsible with preview */}
      {cleanWatchouts.length > 0 && (
        <div className="pt-8 border-t border-white/10">
          <button
            onClick={() => setWatchoutsExpanded(!watchoutsExpanded)}
            className="flex items-center justify-between w-full text-left group"
          >
            <div className="flex-1">
              <h4 className="text-base font-semibold text-red-700 dark:text-red-400 mb-2">
                Watchouts
              </h4>
              {!watchoutsExpanded && cleanWatchouts.length > 0 && (
                <p className="text-sm text-red-600/80 dark:text-red-400/80 leading-relaxed">
                  {cleanWatchouts[0]}
                </p>
              )}
            </div>
            <svg
              className={`w-5 h-5 text-red-600 dark:text-red-400 transition-transform flex-shrink-0 ml-4 group-hover:text-red-700 dark:group-hover:text-red-300 ${
                watchoutsExpanded ? "rotate-180" : ""
              }`}
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth="2"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          </button>
          {watchoutsExpanded && (
            <ul className="mt-4 text-sm text-red-600 dark:text-red-400 space-y-2 list-disc list-inside leading-relaxed">
              {cleanWatchouts.map((watchout, index) => (
                <li key={index}>{watchout}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
