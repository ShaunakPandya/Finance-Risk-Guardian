import { auth, currentUser } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabase } from "@/lib/supabase";
import ResetTransactions from "@/components/ResetTransactions";
import AiInsights from "@/components/AiInsights";
import GoalSection from "@/components/GoalSection";
import TodaysFocus from "@/components/TodaysFocus";

interface Transaction {
  id: string;
  date: string;
  amount: number;
  description: string | null;
  category: string | null;
}

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);
}

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

export default async function DashboardPage() {
  const { userId } = await auth();

  if (!userId) {
    redirect("/sign-in");
  }

  // Get user's name from Clerk
  const user = await currentUser();
  const userName = user?.firstName || user?.username || null;

  // Fetch user profile using the existing API endpoint
  let profile: { 
    goal_summary?: string | null;
    employment_status?: string | null;
  } | null = null;
  try {
    const headersList = await headers();
    const host = headersList.get("host") || "localhost:3000";
    const protocol = process.env.NODE_ENV === "production" ? "https" : "http";
    const baseUrl = `${protocol}://${host}`;
    
    const profileResponse = await fetch(`${baseUrl}/api/profile`, {
      cache: "no-store",
      headers: {
        cookie: headersList.get("cookie") || "",
      },
    });
    if (profileResponse.ok) {
      const profileData = await profileResponse.json();
      profile = profileData.profile;
    }
  } catch (err) {
    // Non-critical - proceed without profile
    console.error("Error fetching profile:", err);
  }

  // Fetch transactions from Supabase
  let transactions: Transaction[] = [];
  let error: string | null = null;

  try {
    const { data, error: supabaseError } = await supabase
      .from("transactions")
      .select("id, date, amount, description, category")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(100);

    if (supabaseError) {
      console.error("Supabase error:", supabaseError);
      error = "Failed to load transactions.";
    } else {
      transactions = (data || []) as Transaction[];
    }
  } catch (err) {
    console.error("Error fetching transactions:", err);
    error = "Failed to load transactions.";
  }

  // Compute summary stats
  let totalIncome = 0;
  let totalExpenses = 0;
  let netCashFlow = 0;

  if (transactions.length > 0) {
    transactions.forEach((transaction) => {
      if (transaction.amount > 0) {
        totalIncome += transaction.amount;
      } else {
        totalExpenses += transaction.amount; // This is negative
      }
    });
    netCashFlow = totalIncome + totalExpenses; // totalExpenses is already negative
  }

  // Convert totalExpenses to positive for display
  const totalExpensesDisplay = Math.abs(totalExpenses);

  // Risk Overview: Calculate based on last 30 days
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  // Filter transactions from last 30 days
  const recentTransactions = transactions.filter((tx) => {
    const txDate = new Date(tx.date);
    return txDate >= thirtyDaysAgo;
  });

  // Calculate risk metrics
  let riskLevel: "High" | "Medium" | "Low" | null = null;
  let riskExplanation = "";
  let net30 = 0;
  let averageDailyNet = 0;
  const hasEnoughData = recentTransactions.length >= 5;

  if (hasEnoughData) {
    // Calculate net30: sum of all amounts in last 30 days
    net30 = recentTransactions.reduce((sum, tx) => sum + tx.amount, 0);

    // Calculate averageDailyNet
    averageDailyNet = net30 / 30;

    // Determine risk level
    if (averageDailyNet <= -50) {
      riskLevel = "High";
      riskExplanation =
        "You are trending strongly negative per day, which increases overdraft risk.";
    } else if (averageDailyNet > -50 && averageDailyNet <= 0) {
      riskLevel = "Medium";
      riskExplanation =
        "Slightly negative or flat cash flow could tip into overdraft.";
    } else {
      riskLevel = "Low";
      riskExplanation = "Net positive cash flow indicates lower overdraft risk.";
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 sm:px-8">
      {/* Hero Section - Calm, confident */}
      <div className="mb-16">
        <h1 className="text-4xl font-bold text-gray-900 dark:text-white tracking-tight mb-3">
          Hey {userName || "there"}
        </h1>
        <p className="text-lg text-gray-600 dark:text-gray-300 leading-relaxed">
          {profile?.employment_status && (
            <>
              {profile.employment_status === "unemployed" && "Job searching is stressful. Let's keep your finances predictable."}
              {profile.employment_status === "student" && "Balancing school and finances can be tough. Let's keep things steady."}
              {profile.employment_status === "employed" && "Let's keep your finances on track."}
              {profile.employment_status === "self_employed" && "Managing variable income takes planning. Let's stay ahead of it."}
            </>
          )}
          {!profile?.employment_status && "Let's keep your finances on track."}
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="mb-12 rounded-2xl bg-red-50/80 dark:bg-red-900/20 backdrop-blur-sm ring-1 ring-red-200/50 dark:ring-red-800/30 p-5 max-w-2xl">
          <p className="text-base font-medium text-red-800 dark:text-red-400">
            {error}
          </p>
        </div>
      )}

      {/* Risk Status - Primary focus */}
      {hasEnoughData && riskLevel && (
        <div className="mb-16">
          <div className="flex items-baseline gap-6 mb-4">
            <span
              className={`text-5xl font-bold leading-none tracking-tight ${
                riskLevel === "High"
                  ? "text-red-500 dark:text-red-400"
                  : riskLevel === "Medium"
                    ? "text-amber-500 dark:text-amber-400"
                    : "text-green-500 dark:text-green-400"
              }`}
            >
              {riskLevel} Risk
            </span>
            <span className="text-xl text-gray-500 dark:text-gray-400">
              {formatCurrency(averageDailyNet)}/day
            </span>
          </div>
          <p className="text-base text-gray-600 dark:text-gray-300 leading-relaxed">
            {riskExplanation}
          </p>
        </div>
      )}

      {/* Key Metrics - Numbers are largest */}
      <div className="mb-16 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
          <p
            className={`text-5xl font-bold mb-2 tracking-tight ${
              netCashFlow >= 0
                ? "text-green-500 dark:text-green-400"
                : "text-red-500 dark:text-red-400"
            }`}
          >
            {formatCurrency(netCashFlow)}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Net Cash Flow
          </p>
        </div>

        <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
          <p className="text-5xl font-bold mb-2 tracking-tight text-green-500 dark:text-green-400">
            {formatCurrency(totalIncome)}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Total Income
          </p>
        </div>

        <div className="rounded-2xl frosted-glass p-6 transition-all duration-200 hover:shadow-lg">
          <p className="text-5xl font-bold mb-2 tracking-tight text-red-500 dark:text-red-400">
            {formatCurrency(totalExpensesDisplay)}
          </p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Total Expenses
          </p>
        </div>
      </div>

      {/* Today's Focus + Goal - Supporting cards */}
      <div className="mb-16 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TodaysFocus 
          riskLevel={hasEnoughData ? riskLevel?.toLowerCase() as "low" | "medium" | "high" : null}
          hasGoal={!!profile?.goal_summary}
        />
        <GoalSection initialGoal={profile?.goal_summary} />
      </div>

      {/* Main Insights - Two-column flow */}
      <div className="mb-16 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column - Narrative */}
        <div className="lg:col-span-8 space-y-10">
          <AiInsights column="left" />
        </div>

        {/* Right Column - Actions */}
        <div className="lg:col-span-4">
          <div className="sticky top-8">
            <AiInsights column="right" />
          </div>
        </div>
      </div>

      {/* Transactions */}
      <div className="mb-12">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
          Recent Transactions
        </h2>
        <div className="rounded-2xl frosted-glass overflow-hidden">

          {transactions.length === 0 ? (
            <div className="px-8 py-16 text-center">
              <p className="text-base text-gray-600 dark:text-gray-400">
                No transactions yet. Upload a CSV on the Upload page to get
                started.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full">
                <thead>
                  <tr className="border-b border-white/10">
                    <th
                      scope="col"
                      className="px-6 py-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                    >
                      Date
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                    >
                      Description
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-4 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                    >
                      Category
                    </th>
                    <th
                      scope="col"
                      className="px-6 py-4 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                    >
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map((transaction, index) => (
                    <tr 
                      key={transaction.id} 
                      className={`border-b border-white/5 hover:bg-white/5 transition-colors ${
                        index === transactions.length - 1 ? 'border-b-0' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-6 py-4 text-sm text-gray-900 dark:text-gray-100">
                        {formatDate(transaction.date)}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900 dark:text-gray-100">
                        {transaction.description || (
                          <span className="text-gray-400 dark:text-gray-500">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-gray-900 dark:text-gray-100">
                        {transaction.category || (
                          <span className="text-gray-400 dark:text-gray-500">
                            —
                          </span>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-6 py-4 text-right text-sm font-semibold ${
                          transaction.amount >= 0
                            ? "text-green-500 dark:text-green-400"
                            : "text-red-500 dark:text-red-400"
                        }`}
                      >
                        {formatCurrency(transaction.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Danger Zone - Quiet, bottom */}
      <div className="mb-8">
        <ResetTransactions />
      </div>
    </div>
  );
}

