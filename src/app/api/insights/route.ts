import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import OpenAI from "openai";
import { buildInsightsPrompt } from "@/lib/aiPrompt";
import {
  generateCacheKey,
  getCachedInsights,
  setCachedInsights,
  getInFlightRequest,
  setInFlightRequest,
  clearInFlightRequest,
} from "@/lib/insightsCache";
import {
  parseGoal,
  generateDeterministicGoalActions,
  calculateGoalPlan,
} from "@/lib/goalParser";

// Force dynamic rendering to ensure fresh profile data
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const round2 = (value: number, decimals: number = 2) => {
      if (!isFinite(value)) return 0;
      const factor = Math.pow(10, decimals);
      return Math.round(value * factor) / factor;
    };

    // Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Validate OpenAI API key
    const openaiApiKey = process.env.OPENAI_API_KEY;
    if (!openaiApiKey) {
      console.error("OPENAI_API_KEY is not set");
      return NextResponse.json(
        { error: "AI insights are not available. Please configure OPENAI_API_KEY." },
        { status: 500 }
      );
    }

    // Parse days parameter from query string
    const { searchParams } = new URL(request.url);
    const daysParam = searchParams.get("days");
    
    // Validate and parse days parameter
    let useAll = false;
    let selectedDays: number | null = null;
    
    if (!daysParam) {
      // Default to 60 if missing
      selectedDays = 60;
    } else {
      const daysLower = daysParam.toLowerCase().trim();
      if (daysLower === "all") {
        useAll = true;
        selectedDays = null;
      } else {
        const parsed = parseInt(daysLower, 10);
        if (isNaN(parsed) || parsed <= 0) {
          return NextResponse.json(
            { error: "Invalid days parameter. Must be 'all' or a positive integer." },
            { status: 400 }
          );
        }
        selectedDays = parsed;
      }
    }

    // First, get all transactions to calculate available days
    const { data: allTransactions, error: allError } = await supabase
      .from("transactions")
      .select("date")
      .eq("user_id", userId)
      .order("date", { ascending: true })
      .limit(1);

    if (allError) {
      console.error("Supabase error fetching oldest transaction:", allError);
    }

    // Calculate available days
    let availableDays = 0;
    if (allTransactions && allTransactions.length > 0) {
      const oldestDate = new Date(allTransactions[0].date);
      const today = new Date();
      const diffTime = today.getTime() - oldestDate.getTime();
      availableDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    }

    // Fetch transactions based on days parameter
    let transactions;
    let usedDays = 0;

    if (useAll) {
      // Fetch all transactions, capped at 2000 most recent
      const { data, error: supabaseError } = await supabase
        .from("transactions")
        .select("id, date, amount, description, category")
        .eq("user_id", userId)
        .order("date", { ascending: false })
        .limit(2000);

      if (supabaseError) {
        console.error("Supabase error:", supabaseError);
        return NextResponse.json(
          { error: "Failed to fetch transactions" },
          { status: 500 }
        );
      }

      transactions = data || [];
      usedDays = availableDays;
    } else {
      // Fetch transactions from last N days
      const daysToUse = selectedDays || 60;
      const fromDate = new Date();
      fromDate.setDate(fromDate.getDate() - daysToUse);
      const fromDateStr = fromDate.toISOString().split("T")[0];

      const { data, error: supabaseError } = await supabase
        .from("transactions")
        .select("id, date, amount, description, category")
        .eq("user_id", userId)
        .gte("date", fromDateStr)
        .order("date", { ascending: false })
        .limit(200);

      if (supabaseError) {
        console.error("Supabase error:", supabaseError);
        return NextResponse.json(
          { error: "Failed to fetch transactions" },
          { status: 500 }
        );
      }

      transactions = data || [];
      usedDays = daysToUse;
    }

    if (!transactions || transactions.length < 5) {
      return NextResponse.json({
        status: "not_enough_data",
        notEnoughData: true,
        message: "Not enough recent transactions to estimate risk. Upload more data to get insights.",
        available_days: availableDays,
      });
    }

    // Compute aggregates (rounded to avoid float drift)
    let totalIncome = 0;
    let totalExpenses = 0;
    const categoryExpenses: Record<string, number> = {};

    transactions.forEach((tx) => {
      if (tx.amount > 0) {
        totalIncome += tx.amount;
      } else {
        totalExpenses += tx.amount; // negative value
        const category = tx.category || "Uncategorized";
        categoryExpenses[category] =
          (categoryExpenses[category] || 0) + Math.abs(tx.amount);
      }
    });

    totalIncome = round2(totalIncome);
    totalExpenses = round2(totalExpenses);

    const netCashFlow = round2(totalIncome + totalExpenses);
    const incomeToExpenseRatio = round2(totalIncome / Math.abs(totalExpenses || 1));

    // Get top 3 spending categories
    const topCategories = Object.entries(categoryExpenses)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 3)
      .map(([category, amount]) => ({ category, amount }));

    // Compute risk drivers
    // 1. Income concentration (single vs multiple income sources) - percentage by amount share
    const incomeTransactions = transactions.filter((tx) => tx.amount > 0);
    const incomeBySource: Record<string, number> = {};
    incomeTransactions.forEach((tx) => {
      const source = tx.description || tx.category || "Unknown";
      incomeBySource[source] = (incomeBySource[source] || 0) + tx.amount;
    });
    const incomeTotals = Object.values(incomeBySource);
    const topIncomeShare =
      incomeTotals.length > 0
        ? (Math.max(...incomeTotals) / incomeTotals.reduce((a, b) => a + b, 0)) *
          100
        : 0;
    const incomeConcentration = round2(topIncomeShare);
    const hasSingleIncomeSource = incomeConcentration > 70;

    // 2. Discretionary spending percentage
    // Assume categories like "Entertainment", "Dining", "Shopping" are discretionary
    const discretionaryCategories = ["entertainment", "dining", "shopping", "hobbies", "recreation", "travel"];
    const discretionarySpending = Object.entries(categoryExpenses)
      .filter(([cat]) =>
        discretionaryCategories.some((dc) => cat.toLowerCase().includes(dc))
      )
      .reduce((sum, [, amount]) => sum + amount, 0);
    const totalExpensesAbs = Math.abs(totalExpenses);
    const discretionaryPercentage =
      totalExpensesAbs > 0
        ? round2((discretionarySpending / totalExpensesAbs) * 100)
        : 0;

    // 3. Expense volatility (coefficient of variation of daily expenses)
    const dailyExpenses: Record<string, number> = {};
    transactions.forEach((tx) => {
      if (tx.amount < 0) {
        const date = tx.date;
        dailyExpenses[date] = (dailyExpenses[date] || 0) + Math.abs(tx.amount);
      }
    });
    const dailyExpenseValues = Object.values(dailyExpenses);
    const avgDailyExpense =
      dailyExpenseValues.length > 0
        ? dailyExpenseValues.reduce((a, b) => a + b, 0) /
          dailyExpenseValues.length
        : 0;
    const variance =
      dailyExpenseValues.length > 0
        ? dailyExpenseValues.reduce(
            (sum, val) => sum + Math.pow(val - avgDailyExpense, 2),
            0
          ) / dailyExpenseValues.length
        : 0;
    const stdDev = Math.sqrt(variance);
    const expenseVolatility =
      avgDailyExpense > 0 ? round2((stdDev / avgDailyExpense) * 100) : 0;
    const hasHighVolatility = expenseVolatility > 50;

    // 4. Cash buffer proxy (net cash flow vs expenses)
    const monthlyExpense = totalExpensesAbs / Math.max(1, usedDays / 30);
    const monthlyNetCashFlow = netCashFlow / Math.max(1, usedDays / 30);
    const rawBufferMonths =
      monthlyExpense > 0 ? monthlyNetCashFlow / monthlyExpense : 0;
    const cashBufferMonths = round2(Math.max(0, rawBufferMonths));
    const hasLowBuffer = cashBufferMonths < 1;

    // 5. Recurring charges detection (used for driver and UI)
    const merchantFrequency: Record<
      string,
      { count: number; totalAmount: number; lastDate: string; category: string }
    > = {};
    transactions.forEach((tx) => {
      if (tx.amount < 0) {
        const desc = (tx.description || "").toLowerCase().trim();
        if (desc.length > 3) {
          const normalized = desc
            .replace(/\d{1,2}\/\d{1,2}\/\d{2,4}/g, "")
            .replace(/\d{4}-\d{2}-\d{2}/g, "")
            .replace(/^\w{3,4}\s+\d{1,2}\s+/, "")
            .trim();

          if (normalized.length > 3) {
            if (!merchantFrequency[normalized]) {
              merchantFrequency[normalized] = {
                count: 0,
                totalAmount: 0,
                lastDate: tx.date,
                category: tx.category || "Uncategorized",
              };
            }
            merchantFrequency[normalized].count++;
            merchantFrequency[normalized].totalAmount += Math.abs(tx.amount);
            if (tx.date > merchantFrequency[normalized].lastDate) {
              merchantFrequency[normalized].lastDate = tx.date;
            }
          }
        }
      }
    });

    const likelySubscriptions = Object.entries(merchantFrequency)
      .filter(([_, data]) => data.count >= 2)
      .map(([desc, data]) => ({
        description: desc,
        count: data.count,
        avgAmount: round2(data.totalAmount / data.count),
        category: data.category,
        lastDate: data.lastDate,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5); // Top 5 most frequent

    const hasRecurringSpend = likelySubscriptions.length > 0;

    // Classify risk type
    let riskType: string;
    if (netCashFlow < 0 && incomeToExpenseRatio < 0.9) {
      riskType = "Expense Heavy";
    } else if (hasSingleIncomeSource && incomeToExpenseRatio < 1.1) {
      riskType = "Income Fragile";
    } else if (hasHighVolatility && cashBufferMonths < 2) {
      riskType = "Volatile Spending";
    } else if (netCashFlow > 0 && incomeToExpenseRatio > 1.2) {
      riskType = "Stable Cashflow";
    } else {
      riskType = "Moderate Risk";
    }

    // Build risk drivers array
    const riskDrivers: string[] = [];
    if (hasSingleIncomeSource) {
      riskDrivers.push(
        `Single income source (${incomeConcentration.toFixed(0)}% from one source)`
      );
    }
    if (discretionaryPercentage > 30) {
      riskDrivers.push(
        `High discretionary spending (${discretionaryPercentage.toFixed(0)}% of expenses)`
      );
    }
    if (hasHighVolatility) {
      riskDrivers.push(
        `High expense volatility (${expenseVolatility.toFixed(0)}% variation)`
      );
    }
    if (hasLowBuffer) {
      riskDrivers.push(
        `Low cash buffer (${cashBufferMonths.toFixed(1)} months coverage)`
      );
    }
    if (incomeToExpenseRatio < 0.9) {
      riskDrivers.push(
        `Expenses exceed income (${(incomeToExpenseRatio * 100).toFixed(0)}% ratio)`
      );
    }
    if (hasRecurringSpend) {
      riskDrivers.push("Recurring charges detected; review for cancellations");
    }
    // Ensure we have at least 2-3 drivers
    if (riskDrivers.length === 0) {
      riskDrivers.push("Moderate financial stability");
      if (netCashFlow > 0) {
        riskDrivers.push("Positive cash flow maintained");
      }
    }

    // Determine baseline risk level
    let baselineRiskLevel: "low" | "medium" | "high";
    if (netCashFlow < 0 || incomeToExpenseRatio < 0.8) {
      baselineRiskLevel = "high";
    } else if (incomeToExpenseRatio >= 0.8 && incomeToExpenseRatio <= 1.2) {
      baselineRiskLevel = "medium";
    } else {
      baselineRiskLevel = "low";
    }

    // Get sample of recent transactions (up to 10)
    const sampleTransactions = transactions.slice(0, 10).map((tx) => ({
      date: tx.date,
      description: tx.description || "No description",
      category: tx.category || "Uncategorized",
      amount: tx.amount,
    }));

    // Fetch user profile fresh from DB (no caching) - needed for cache key
    let profile = null;
    let profileUpdatedAt: string | null = null;
    try {
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("employment_status, monthly_support, monthly_rent, monthly_fixed_costs, goal_summary, risk_preference, updated_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (!profileError && profileData) {
        profile = profileData;
        profileUpdatedAt = profileData.updated_at || null;
        if (profile.goal_summary) {
          console.log("[Insights API] Profile fetched with goal:", profile.goal_summary);
        }
      } else if (profileError && profileError.code !== "PGRST116") {
        console.warn("Error fetching profile (non-critical):", profileError);
      }
    } catch (profileErr) {
      console.warn("Failed to fetch profile (non-critical):", profileErr);
    }

    // Check cache
    const cacheKey = generateCacheKey(userId, selectedDays, profileUpdatedAt);
    const cached = await getCachedInsights(userId, cacheKey);
    if (cached) {
      console.log("[Insights API] Returning cached response");
      return NextResponse.json(cached, { status: 200 });
    }

    // Check for in-flight request
    const inFlight = getInFlightRequest(cacheKey);
    if (inFlight) {
      console.log("[Insights API] Request in-flight, waiting...");
      try {
        const result = await inFlight;
        return NextResponse.json(result, { status: 200 });
      } catch (err) {
        // If in-flight fails, continue with new request
        console.warn("[Insights API] In-flight request failed, starting new request");
      }
    }

    // Calculate goal plan BEFORE building prompt
    const goalPlan = calculateGoalPlan(profile?.goal_summary || null);
    console.log("[Insights API] Goal plan calculated:", JSON.stringify(goalPlan, null, 2));

    // Build prompt using shared builder
    const timeframeText = useAll 
      ? `all available data (${usedDays} days)`
      : `the last ${usedDays} days`;
    
    const { system, user } = buildInsightsPrompt({
      timeframeText,
      usedDays,
      totalIncome,
      totalExpenses,
      netCashFlow,
      incomeToExpenseRatio,
      topCategories,
      riskType,
      riskDrivers,
      sampleTransactions,
      likelySubscriptions,
      profile,
      goalPlan,
    });

    // Calculate confidence based on transaction count and available days
    const transactionCount = transactions.length;
    let confidence: "low" | "medium" | "high";
    if (transactionCount < 10 || usedDays < 30) {
      confidence = "low";
    } else if (transactionCount < 30 || usedDays < 60) {
      confidence = "medium";
    } else {
      confidence = "high";
    }

    // Helper function to check string similarity (simple word overlap)
    function calculateSimilarity(str1: string, str2: string): number {
      const words1 = new Set(str1.toLowerCase().split(/\s+/));
      const words2 = new Set(str2.toLowerCase().split(/\s+/));
      const intersection = new Set([...words1].filter(w => words2.has(w)));
      const union = new Set([...words1, ...words2]);
      return intersection.size / union.size;
    }

    // Validation function for goal-specific output and duplicates
    function validateGoalResponse(
      response: any,
      goalText: string | null | undefined,
      goalPlan: any
    ): { valid: boolean; reason?: string } {
      if (!goalText) return { valid: true }; // No goal, validation passes
      
      const parsed = parseGoal(goalText);
      const hasGoalKeywords = parsed.amounts.length > 0 || 
                              parsed.services.length > 0 || 
                              parsed.categories.length > 0;
      
      if (!hasGoalKeywords) return { valid: true }; // Goal has no extractable details
      
      // Check goal_alignment_summary mentions goal
      const alignment = response.goal_alignment_summary?.toLowerCase() || "";
      const mentionsGoal = parsed.amounts.some(a => alignment.includes(a.toLowerCase())) ||
                          parsed.services.some(s => alignment.includes(s.toLowerCase())) ||
                          parsed.categories.some(c => alignment.includes(c.toLowerCase()));
      
      if (!mentionsGoal && alignment.length > 0) {
        return { valid: false, reason: "goal_alignment_summary does not mention goal" };
      }
      
      // Check suggestions for goal mentions and duplicates
      const suggestions = response.suggestions || [];
      let goalMentionCount = 0;
      suggestions.forEach((sug: string) => {
        const sugLower = sug.toLowerCase();
        if (parsed.amounts.some(a => sugLower.includes(a.toLowerCase())) ||
            parsed.services.some(s => sugLower.includes(s.toLowerCase())) ||
            parsed.categories.some(c => sugLower.includes(c.toLowerCase()))) {
          goalMentionCount++;
        }
      });
      
      if (goalMentionCount < 2) {
        return { valid: false, reason: "less than 2 suggestions mention goal details" };
      }
      
      // Check for duplicate/repetitive suggestions
      for (let i = 0; i < suggestions.length; i++) {
        for (let j = i + 1; j < suggestions.length; j++) {
          const similarity = calculateSimilarity(suggestions[i], suggestions[j]);
          if (similarity > 0.6) { // More than 60% word overlap
            return { valid: false, reason: `suggestions[${i}] and suggestions[${j}] are too similar (${(similarity * 100).toFixed(0)}% overlap)` };
          }
        }
      }
      
      // CRITICAL: Check for invented cadence - FORBID if no due_date exists
      // Check BOTH suggestions AND goal_specific_actions
      if (goalPlan) {
        const allText = [...suggestions, ...(response.goal_specific_actions || [])].join(" ");
        const cadencePattern = /(?:week|weekly|\/week|per week|month|monthly|\/month|per month)/i;
        const hasCadence = cadencePattern.test(allText);
        
        // If no due_date, absolutely no cadence language is allowed
        if (!goalPlan.due_date) {
          if (hasCadence) {
            const matches = allText.match(cadencePattern);
            console.log(`[Validation] REJECTED: Goal has no due_date but cadence found: "${matches?.[0]}" in text: "${allText.substring(0, 100)}..."`);
            return { 
              valid: false, 
              reason: `goal has no due_date but output contains cadence language (weekly/monthly). Cadence is FORBIDDEN when no timeframe exists. Found in: ${suggestions.find(s => cadencePattern.test(s)) || response.goal_specific_actions?.find(a => cadencePattern.test(a)) || 'unknown'}` 
            };
          }
        } else {
          // If due_date exists, only allow cadence if goalPlan provides it
          const hasWeekly = /(?:week|weekly|\/week|per week)/i.test(allText);
          const hasMonthly = /(?:month|monthly|\/month|per month)/i.test(allText);
          
          if (hasWeekly && !goalPlan.required_weekly) {
            console.log(`[Validation] REJECTED: Weekly cadence mentioned but goalPlan has no required_weekly`);
            return { valid: false, reason: "suggestions mention weekly amounts but goalPlan has no required_weekly" };
          }
          if (hasMonthly && !goalPlan.required_monthly) {
            console.log(`[Validation] REJECTED: Monthly cadence mentioned but goalPlan has no required_monthly`);
            return { valid: false, reason: "suggestions mention monthly amounts but goalPlan has no required_monthly" };
          }
        }
      }
      
      return { valid: true };
    }

    // Call OpenAI with structured output, retry, and 429 handling
    let aiResponse: {
      summary: string;
      riskLevel: "low" | "medium" | "high";
      cashflow_outlook: string;
      cashflowOutlook?: string; // backward compat
      general_suggestions: string[];
      suggestions?: string[]; // backward compat
      watchouts: string[];
      goal_alignment_summary?: string;
      goal_specific_actions?: string[];
    };

    const callOpenAI = async (retryCount = 0): Promise<any> => {
    try {
      const openai = new OpenAI({ apiKey: openaiApiKey });
      const completion = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: system,
          },
          {
            role: "user",
            content: user,
          },
        ],
        temperature: 0.7,
        max_tokens: 600,
        response_format: { type: "json_object" },
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) {
        throw new Error("No content from OpenAI");
      }

        const parsed = JSON.parse(content);
        const parsedSuggestions = Array.isArray(parsed.general_suggestions)
          ? parsed.general_suggestions
          : Array.isArray(parsed.suggestions)
            ? parsed.suggestions
            : [];
        const parsedWatchouts = Array.isArray(parsed.watchouts)
          ? parsed.watchouts
          : [];

        const response = {
          summary: parsed.summary || "Unable to generate summary.",
          riskLevel: parsed.riskLevel || baselineRiskLevel,
          cashflow_outlook:
            parsed.cashflow_outlook ||
            parsed.cashflowOutlook ||
            "Unable to generate outlook.",
          cashflowOutlook:
            parsed.cashflow_outlook ||
            parsed.cashflowOutlook ||
            "Unable to generate outlook.",
          general_suggestions: parsedSuggestions.slice(0, 5),
          suggestions: parsedSuggestions.slice(0, 5),
          watchouts: parsedWatchouts.slice(0, 3),
          goal_alignment_summary: parsed.goal_alignment_summary || "",
          goal_specific_actions: Array.isArray(parsed.goal_specific_actions)
            ? parsed.goal_specific_actions.slice(0, 4)
            : [],
        };

        // Validate goal-specific output and duplicates
        const validation = validateGoalResponse(
          response,
          profile?.goal_summary || null,
          goalPlan
        );
        if (!validation.valid) {
          if (retryCount < 1) {
            console.log(`[Insights API] Validation failed: ${validation.reason}, retrying with stricter prompt (retryCount: ${retryCount})`);
            // Retry with repair prompt
            const { system: repairSystem, user: repairUser } =
              buildInsightsPrompt({
                timeframeText,
                usedDays,
                totalIncome,
                totalExpenses,
                netCashFlow,
                incomeToExpenseRatio,
                topCategories,
                riskType,
                riskDrivers,
                sampleTransactions,
                likelySubscriptions,
                profile,
                goalPlan,
              });
            const cadenceWarning = goalPlan && !goalPlan.due_date 
              ? `\n- ABSOLUTE RULE: Goal has NO due_date. DO NOT use "weekly", "monthly", "per week", "per month" in ANY suggestion or goal_specific_action. The amount ${goalPlan.target_amount ? `($${goalPlan.target_amount.toFixed(2)})` : ""} is a CUMULATIVE TOTAL, not periodic.`
              : "";
            const repairPrompt = `${repairUser}\n\nCRITICAL REPAIR: The previous response failed validation: ${validation.reason}. Regenerate with:\n- suggestions[0] and suggestions[1] MUST mention specific details from the goal (amounts, services, categories, or dates)\n- All suggestions must be DISTINCT (no repeating the same idea)${cadenceWarning}\n- Each suggestion must have a different intent (savings approach, category reduction, behavior change)\n- Be specific and actionable, not generic`;
            
            const openai = new OpenAI({ apiKey: openaiApiKey });
            const repairCompletion = await openai.chat.completions.create({
              model: "gpt-4o-mini",
              messages: [
                { role: "system", content: repairSystem },
                { role: "user", content: repairPrompt },
              ],
              temperature: 0.7,
              max_tokens: 600,
              response_format: { type: "json_object" },
            });
            
            const repairContent = repairCompletion.choices[0]?.message?.content;
            if (repairContent) {
              const repairParsed = JSON.parse(repairContent);
              return {
                summary: repairParsed.summary || response.summary,
                riskLevel: repairParsed.riskLevel || response.riskLevel,
                cashflow_outlook:
                  repairParsed.cashflow_outlook ||
                  repairParsed.cashflowOutlook ||
                  response.cashflow_outlook,
                cashflowOutlook:
                  repairParsed.cashflow_outlook ||
                  repairParsed.cashflowOutlook ||
                  response.cashflowOutlook,
                general_suggestions: Array.isArray(repairParsed.suggestions)
                  ? repairParsed.suggestions.slice(0, 5)
                  : response.general_suggestions,
                suggestions: Array.isArray(repairParsed.suggestions)
                  ? repairParsed.suggestions.slice(0, 5)
                  : response.suggestions,
                watchouts: Array.isArray(repairParsed.watchouts) ? repairParsed.watchouts.slice(0, 3) : response.watchouts,
                goal_alignment_summary: repairParsed.goal_alignment_summary || response.goal_alignment_summary,
                goal_specific_actions: Array.isArray(repairParsed.goal_specific_actions) ? repairParsed.goal_specific_actions.slice(0, 4) : response.goal_specific_actions,
              };
            }
            throw new Error("Validation failed");
          } else {
            console.warn("[Insights API] Validation failed after retry, using deterministic fallback");
            throw new Error("Validation failed");
          }
        }

        return response;
      } catch (error: any) {
        // Handle 429 rate limit
        if (error?.status === 429 || error?.message?.includes("429")) {
          console.warn("[Insights API] OpenAI 429 rate limit, using deterministic fallback");
          throw new Error("RATE_LIMIT");
        }
        throw error;
      }
    };

    // Create in-flight promise
    const aiCallPromise = (async () => {
      try {
        return await callOpenAI();
      } catch (error: any) {
        // Use deterministic fallback for 429 or validation failures
        if (error?.message === "RATE_LIMIT" || error?.message === "Validation failed") {
          const parsedGoal = parseGoal(profile?.goal_summary || null);
          const deterministic = generateDeterministicGoalActions(
            parsedGoal,
            profile?.goal_summary || "",
            netCashFlow,
            topCategories,
            profile?.employment_status
          );
          
          return {
            summary: `Your net cash flow over the last ${usedDays} days is $${netCashFlow.toFixed(2)}. ${netCashFlow < 0 ? "You're spending more than you're earning." : "You're maintaining positive cash flow."}`,
          riskLevel: baselineRiskLevel,
            cashflow_outlook:
              netCashFlow < 0
                ? "Your expenses exceed income, creating a negative cash flow trend."
                : "Your cash flow is positive, indicating good financial health.",
            cashflowOutlook:
              netCashFlow < 0
                ? "Your expenses exceed income, creating a negative cash flow trend."
                : "Your cash flow is positive, indicating good financial health.",
            general_suggestions: deterministic.suggestions,
            suggestions: deterministic.suggestions,
            watchouts:
              netCashFlow < 0 ? ["Negative cash flow increases overdraft risk"] : [],
            goal_alignment_summary: deterministic.goal_alignment_summary,
            goal_specific_actions: deterministic.goal_specific_actions,
          };
        }
        throw error;
      }
    })();

    setInFlightRequest(cacheKey, aiCallPromise);

    try {
      aiResponse = await aiCallPromise;
    } catch (error: any) {
      console.error("OpenAI API error:", error);
      // Final fallback
      const parsedGoal = parseGoal(profile?.goal_summary || null);
      const deterministic = generateDeterministicGoalActions(
        parsedGoal,
        profile?.goal_summary || "",
        netCashFlow,
        topCategories,
        profile?.employment_status
      );
      
      aiResponse = {
        summary: `Your net cash flow over the last ${usedDays} days is $${netCashFlow.toFixed(2)}. ${netCashFlow < 0 ? "You're spending more than you're earning." : "You're maintaining positive cash flow."}`,
        riskLevel: baselineRiskLevel,
        cashflow_outlook:
          netCashFlow < 0
            ? "Your expenses exceed income, creating a negative cash flow trend."
            : "Your cash flow is positive, indicating good financial health.",
        cashflowOutlook:
          netCashFlow < 0
            ? "Your expenses exceed income, creating a negative cash flow trend."
            : "Your cash flow is positive, indicating good financial health.",
        general_suggestions: deterministic.suggestions,
        suggestions: deterministic.suggestions,
        watchouts:
          netCashFlow < 0 ? ["Negative cash flow increases overdraft risk"] : [],
        goal_alignment_summary: deterministic.goal_alignment_summary,
        goal_specific_actions: deterministic.goal_specific_actions,
      };
    } finally {
      clearInFlightRequest(cacheKey);
    }

    const finalResponse = {
      ...aiResponse,
      risk_type: riskType,
      risk_drivers: riskDrivers.slice(0, 3),
      confidence: confidence,
      selected_days: useAll ? null : selectedDays,
      used_days: usedDays,
      available_days: availableDays,
      // Backward compatibility for UI while we migrate
      cashflowOutlook: aiResponse.cashflow_outlook,
      suggestions: aiResponse.general_suggestions,
    };

    // Cache the response
    await setCachedInsights(userId, cacheKey, finalResponse, 5);

    return NextResponse.json(finalResponse, { status: 200 });
  } catch (error) {
    console.error("Insights API unexpected error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

// Reject other methods
export async function POST() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}

