"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Profile {
  employment_status: string | null;
  monthly_support: number | null;
  monthly_rent: number | null;
  monthly_fixed_costs: number | null;
  goal_summary: string | null;
  risk_preference: string | null;
}

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [profile, setProfile] = useState<Profile>({
    employment_status: null,
    monthly_support: null,
    monthly_rent: null,
    monthly_fixed_costs: null,
    goal_summary: null,
    risk_preference: null,
  });

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await fetch("/api/profile");
        if (!response.ok) {
          throw new Error("Failed to load profile");
        }
        const data = await response.json();
        if (data.profile) {
          setProfile(data.profile);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load profile");
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, []);

  const handleChange = (
    field: keyof Profile,
    value: string | number | null
  ) => {
    setProfile((prev) => ({ ...prev, [field]: value }));
    setError(null);
    setSuccess(false);
  };

  const handleNumericChange = (field: keyof Profile, value: string) => {
    if (value === "" || value.trim() === "") {
      handleChange(field, null);
    } else {
      const numValue = parseFloat(value);
      if (!isNaN(numValue) && numValue >= 0) {
        handleChange(field, numValue);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(false);

    try {
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(profile),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to save profile");
      }

      setSuccess(true);
      // Clear success message after 3 seconds
      setTimeout(() => setSuccess(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-12 lg:px-8">
        <div className="mb-10">
          <h1 className="text-3xl font-semibold text-gray-900 dark:text-white mb-3">
            Profile
          </h1>
          <p className="text-[15px] text-gray-600 dark:text-gray-400">
            Loading your profile...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 sm:px-8">
      <div className="mb-12">
        <h1 className="text-4xl font-bold text-gray-900 dark:text-white tracking-tight mb-3">
          Profile
        </h1>
        <p className="text-lg text-gray-600 dark:text-gray-300 leading-relaxed">
          Update your financial profile to get personalized insights
        </p>
      </div>

      {error && (
        <div className="mb-8 rounded-xl bg-red-50/80 dark:bg-red-900/20 backdrop-blur-sm ring-1 ring-red-200/50 dark:ring-red-800/30 p-4">
          <p className="text-sm font-medium text-red-800 dark:text-red-400">
            {error}
          </p>
        </div>
      )}

      {success && (
        <div className="mb-8 rounded-xl bg-green-50/80 dark:bg-green-900/20 backdrop-blur-sm ring-1 ring-green-200/50 dark:ring-green-800/30 p-4">
          <p className="text-sm font-medium text-green-800 dark:text-green-400">
            Profile saved successfully!
          </p>
        </div>
      )}

      <div className="rounded-2xl frosted-glass p-8">
        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Employment Status */}
          <div>
            <label
              htmlFor="employment_status"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Employment Status
            </label>
            <select
              id="employment_status"
              value={profile.employment_status || ""}
              onChange={(e) =>
                handleChange(
                  "employment_status",
                  e.target.value || null
                )
              }
              className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
            >
              <option value="">Select...</option>
              <option value="employed">Employed</option>
              <option value="student">Student</option>
              <option value="unemployed">Unemployed</option>
              <option value="self_employed">Self Employed</option>
            </select>
          </div>

          {/* Monthly Rent */}
          <div>
            <label
              htmlFor="monthly_rent"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Monthly Rent
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <span className="text-gray-500 text-sm">$</span>
              </div>
              <input
                type="number"
                id="monthly_rent"
                min="0"
                step="0.01"
                value={profile.monthly_rent ?? ""}
                onChange={(e) => handleNumericChange("monthly_rent", e.target.value)}
                className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 pl-8 pr-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Monthly Fixed Costs */}
          <div>
            <label
              htmlFor="monthly_fixed_costs"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Monthly Fixed Costs
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <span className="text-gray-500 text-sm">$</span>
              </div>
              <input
                type="number"
                id="monthly_fixed_costs"
                min="0"
                step="0.01"
                value={profile.monthly_fixed_costs ?? ""}
                onChange={(e) =>
                  handleNumericChange("monthly_fixed_costs", e.target.value)
                }
                className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 pl-8 pr-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Monthly Support */}
          <div>
            <label
              htmlFor="monthly_support"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Monthly Support
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                <span className="text-gray-500 text-sm">$</span>
              </div>
              <input
                type="number"
                id="monthly_support"
                min="0"
                step="0.01"
                value={profile.monthly_support ?? ""}
                onChange={(e) =>
                  handleNumericChange("monthly_support", e.target.value)
                }
                className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 pl-8 pr-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Risk Preference */}
          <div>
            <label
              htmlFor="risk_preference"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Risk Preference
            </label>
            <select
              id="risk_preference"
              value={profile.risk_preference || ""}
              onChange={(e) =>
                handleChange("risk_preference", e.target.value || null)
              }
              className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-2.5 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all"
            >
              <option value="">Select...</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>

          {/* Goal Summary */}
          <div>
            <label
              htmlFor="goal_summary"
              className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2"
            >
              Financial Goal
            </label>
            <textarea
              id="goal_summary"
              rows={4}
              value={profile.goal_summary || ""}
              onChange={(e) =>
                handleChange("goal_summary", e.target.value || null)
              }
              className="block w-full rounded-xl border border-white/10 bg-white/5 dark:bg-white/5 px-4 py-3 text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:text-white dark:focus:border-blue-400 transition-all leading-relaxed"
              placeholder="Describe your financial goals..."
            />
          </div>

          <div className="flex items-center gap-4 pt-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-500/20 transition-all hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? "Saving..." : "Save Profile"}
            </button>
            <button
              type="button"
              onClick={() => router.push("/dashboard")}
              className="rounded-xl frosted-glass px-6 py-3 text-sm font-semibold text-gray-700 dark:text-white transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

