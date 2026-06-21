"use client";

import { useEffect, useState } from "react";

interface TodaysFocusProps {
  riskLevel: "low" | "medium" | "high" | null;
  hasGoal: boolean;
  confidence?: "low" | "medium" | "high" | null;
  daysAnalyzed?: number;
  primaryDriver?: string | null;
}

export default function TodaysFocus({ 
  riskLevel, 
  hasGoal, 
  confidence, 
  daysAnalyzed,
  primaryDriver: initialPrimaryDriver
}: TodaysFocusProps) {
  const [primaryDriver, setPrimaryDriver] = useState<string | null>(initialPrimaryDriver || null);
  const [confidenceLevel, setConfidenceLevel] = useState<"low" | "medium" | "high" | null>(confidence || null);
  const [days, setDays] = useState<number>(daysAnalyzed || 0);

  // Listen for insights updates from AiInsights
  useEffect(() => {
    const handleInsightsUpdate = (event: Event) => {
      const customEvent = event as CustomEvent;
      if (customEvent.detail) {
        if (customEvent.detail.risk_drivers && customEvent.detail.risk_drivers.length > 0) {
          setPrimaryDriver(customEvent.detail.risk_drivers[0]);
        }
        if (customEvent.detail.confidence) {
          setConfidenceLevel(customEvent.detail.confidence);
        }
        if (customEvent.detail.used_days) {
          setDays(customEvent.detail.used_days);
        }
      }
    };

    window.addEventListener("insights:updated", handleInsightsUpdate);
    return () => {
      window.removeEventListener("insights:updated", handleInsightsUpdate);
    };
  }, []);

  if (!riskLevel && !primaryDriver && !hasGoal) {
    return null;
  }

  const riskLevelText = riskLevel 
    ? riskLevel.charAt(0).toUpperCase() + riskLevel.slice(1)
    : null;

  return (
    <div className="rounded-2xl frosted-glass p-6">
      <h3 className="text-xl font-semibold text-gray-900 dark:text-white mb-4">
        Today's Focus
      </h3>
      
      {/* Metrics on one horizontal line */}
      <div className="flex items-center gap-3 flex-wrap mb-5 pb-5 border-b border-white/10">
        {riskLevel && (
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
              riskLevel === "high"
                ? "bg-red-500/20 text-red-400 ring-1 ring-red-500/30"
                : riskLevel === "medium"
                  ? "bg-amber-500/20 text-amber-400 ring-1 ring-amber-500/30"
                  : "bg-green-500/20 text-green-400 ring-1 ring-green-500/30"
            }`}
          >
            {riskLevel.toUpperCase()} RISK
          </span>
        )}
        {confidenceLevel && (
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-medium ${
              confidenceLevel === "high"
                ? "bg-blue-500/20 text-blue-400 ring-1 ring-blue-500/30"
                : confidenceLevel === "medium"
                  ? "bg-gray-500/20 text-gray-400 ring-1 ring-gray-500/30"
                  : "bg-yellow-500/20 text-yellow-400 ring-1 ring-yellow-500/30"
            }`}
          >
            {confidenceLevel === "high" ? "High" : confidenceLevel === "medium" ? "Medium" : "Low"} Confidence
          </span>
        )}
        {days > 0 && (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {days} days analyzed
          </span>
        )}
      </div>

      {/* Guidance text - separate from metrics */}
      <div className="space-y-2">
        {riskLevelText && (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            <span className="font-medium">{riskLevelText} risk</span> level
          </p>
        )}
        {primaryDriver && (
          <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
            {primaryDriver}
          </p>
        )}
        {hasGoal && (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Stay focused on your goal
          </p>
        )}
      </div>
    </div>
  );
}

