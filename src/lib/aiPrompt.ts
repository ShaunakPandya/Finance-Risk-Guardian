import { GoalPlan } from "./goalParser";

interface ProfileData {
  employment_status?: string | null;
  monthly_support?: number | null;
  monthly_rent?: number | null;
  monthly_fixed_costs?: number | null;
  goal_summary?: string | null;
  risk_preference?: string | null;
}

interface InsightsPromptParams {
  timeframeText: string;
  usedDays: number;
  totalIncome: number;
  totalExpenses: number;
  netCashFlow: number;
  incomeToExpenseRatio: number;
  topCategories: Array<{ category: string; amount: number }>;
  riskType: string;
  riskDrivers: string[];
  sampleTransactions: Array<{
    date: string;
    description: string;
    category: string;
    amount: number;
  }>;
  likelySubscriptions?: Array<{
    description: string;
    count: number;
    avgAmount: number;
    category: string;
    lastDate: string;
  }>;
  profile?: ProfileData | null;
  goalPlan?: GoalPlan | null;
}

export function buildInsightsPrompt(params: InsightsPromptParams): {
  system: string;
  user: string;
} {
  const {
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
  } = params;

  const system = `You are Finance Risk Guardian, a calm financial coach. Your role is to help users understand their spending patterns and avoid overdraft risks.

Tone & Style:
- Be like a supportive coach: friendly, caring, but direct
- Use "you" and "your" to make it personal
- Write concise, conversational sentences. Be specific with details
- Show empathy for financial stress
- Never claim certainty. Acknowledge uncertainty when data is limited
- NEVER use em dashes (—). Use commas, periods, or "and" instead
- Avoid institutional phrases like "your financial situation shows", "it is crucial to", "suggests that you should", "indicates that"
- Sound like a calm coach, not a risk report

Constraints:
- DO NOT give investment advice or recommendations
- DO NOT suggest specific stocks, bonds, or investment products
- DO NOT claim to predict the future with certainty
- DO NOT invent risk drivers - only explain the ones provided
- Focus on cash flow management and overdraft prevention
- Keep suggestions practical and immediately actionable

Response Format:
Always respond with valid JSON only, no markdown formatting.`;

  // Build profile context section (if available)
  let profileContext = "";
  if (profile) {
    const profileParts: string[] = [];
    
    if (profile.employment_status) {
      profileParts.push(`Employment: ${profile.employment_status}`);
    }
    
    if (profile.monthly_rent !== null && profile.monthly_rent !== undefined) {
      profileParts.push(`Monthly Rent: $${profile.monthly_rent.toFixed(2)}`);
    }
    
    if (profile.monthly_fixed_costs !== null && profile.monthly_fixed_costs !== undefined) {
      profileParts.push(`Monthly Fixed Costs: $${profile.monthly_fixed_costs.toFixed(2)}`);
    }
    
    if (profile.monthly_support !== null && profile.monthly_support !== undefined) {
      profileParts.push(`Monthly Support: $${profile.monthly_support.toFixed(2)}`);
    }
    
    if (profile.goal_summary) {
      profileParts.push(`Goal: ${profile.goal_summary}`);
    }
    
    if (profile.risk_preference) {
      profileParts.push(`Risk Preference: ${profile.risk_preference}`);
    }
    
    if (profileParts.length > 0) {
      profileContext = `\nUser Profile Context:\n${profileParts.join("\n")}\n`;
    }
  }

  // Build goal-aware instructions
  let goalInstructions = "";
  let goalNumbers: string[] = [];
  let goalTextForValidation = "";
  let cadenceAllowed = false; // Default to false, will be set if goal exists
  
  if (profile?.goal_summary && goalPlan) {
    goalTextForValidation = profile.goal_summary;
    
    // Extract numbers from goal
    goalNumbers = goalTextForValidation.match(/\$?\d+(?:\.\d+)?/g) || [];
    
    // Detect goal patterns
    const hasDebt = /(?:debt|splitwise|owe|pay off|payoff|balance|due)/i.test(goalTextForValidation);
    const hasCategoryReduction = /(?:reduce|cut|limit|spend less|spend under|cap|budget).*(?:food|dining|groceries|entertainment|shopping|category)/i.test(goalTextForValidation);
    const hasSaveTarget = /(?:save|set aside|put away|accumulate|build).*\$?\d+/i.test(goalTextForValidation);
    
    // CRITICAL: Determine if cadence is allowed (ONLY if due_date exists)
    cadenceAllowed = goalPlan.due_date !== null;
    
    // Build goal plan context
    let goalPlanContext = "";
    if (goalPlan.target_amount) {
      goalPlanContext += `\n- Target Amount: $${goalPlan.target_amount.toFixed(2)}`;
    }
    if (goalPlan.due_date) {
      goalPlanContext += `\n- Due Date: ${goalPlan.due_date}`;
    }
    if (goalPlan.months_remaining) {
      goalPlanContext += `\n- Months Remaining: ${goalPlan.months_remaining}`;
    }
    if (goalPlan.required_monthly) {
      goalPlanContext += `\n- Required Monthly: $${goalPlan.required_monthly.toFixed(2)}`;
    }
    if (goalPlan.required_weekly) {
      goalPlanContext += `\n- Required Weekly: $${goalPlan.required_weekly.toFixed(2)}`;
    }
    if (goalPlan.category_hint) {
      goalPlanContext += `\n- Category Focus: ${goalPlan.category_hint}`;
    }
    
    const cadenceWarning = cadenceAllowed 
      ? (goalPlan.required_weekly ? `You MAY use $${goalPlan.required_weekly.toFixed(2)}/week` : goalPlan.required_monthly ? `You MAY use $${goalPlan.required_monthly.toFixed(2)}/month` : "NO cadence values provided - DO NOT use weekly/monthly")
      : "ABSOLUTELY FORBIDDEN - goal has NO due_date, so NO cadence language is allowed";
    
    goalInstructions = `
CRITICAL GOAL-AWARE REQUIREMENTS (User has goal: "${goalTextForValidation}"):

Goal Plan (pre-calculated - USE THESE VALUES, DO NOT INVENT):${goalPlanContext}

${!cadenceAllowed ? `
⚠️ CRITICAL CADENCE RULE - READ CAREFULLY:
- Goal has NO due_date (due_date is null)
- This means the target amount (${goalPlan.target_amount ? `$${goalPlan.target_amount.toFixed(2)}` : "N/A"}) is a CUMULATIVE TOTAL, not a periodic amount
- ABSOLUTELY FORBIDDEN: "per week", "weekly", "per month", "monthly", "track weekly", "save weekly", etc.
- Category constraints (${goalPlan.category_hint || "none"}) are BEHAVIORAL LEVERS, not the unit of the goal
- CORRECT phrasing: "Reduce ${goalPlan.category_hint || "food"} spending to support your $${goalPlan.target_amount?.toFixed(0) || "X"} goal"
- CORRECT phrasing: "Redirect savings from ${goalPlan.category_hint || "food orders"} toward your $${goalPlan.target_amount?.toFixed(0) || "X"} target"
- WRONG phrasing: "Keep ${goalPlan.category_hint || "food"} spending under $${goalPlan.target_amount?.toFixed(0) || "X"} per week" ❌
- WRONG phrasing: "Save $${goalPlan.target_amount ? (goalPlan.target_amount / 4).toFixed(0) : "X"}/week" ❌
` : ""}

1. Suggestions Requirements (MANDATORY - DO NOT IGNORE):
   - suggestions[0] MUST explicitly reference the goal using at least one concrete detail (amount, category, service name, or deadline)
   - suggestions[1] MUST reference the goal with a DIFFERENT concrete detail - DO NOT repeat the same idea
   - suggestions[2] MUST have a DISTINCT intent from suggestions[0] and [1] - one should be about savings approach, one about category reduction, one about behavior/system change
   - FORBIDDEN generic phrases when goal exists: "set a budget", "monitor spending", "track expenses", "review patterns" - UNLESS they explicitly tie to the goal with a number/category/deadline
   - ${cadenceAllowed ? `Cadence: ${cadenceWarning}` : `CADENCE: ${cadenceWarning}. Treat ${goalPlan.target_amount ? `$${goalPlan.target_amount.toFixed(2)}` : "the amount"} as a cumulative total, not a periodic target.`}
   - If goalPlan.category_hint exists (${goalPlan.category_hint || "none"}), at least one suggestion MUST mention it explicitly
   - Only use numbers present in goalPlan or computed metrics - DO NOT invent numbers
   ${cadenceAllowed 
     ? `- EXAMPLE: If goal is "save $300 for Spring break in March" and goalPlan shows required_monthly=$100, use "$100/month" not "$300/week"`
     : `- EXAMPLE: If goal is "save $300 and reduce food spending" (NO due date), use "Reduce food spending to support your $300 goal" NOT "Keep food spending under $300 per week"`}
   - EXAMPLE: If goal mentions "food orders", suggestions MUST mention "food" or "food orders" specifically

2. Goal Alignment:
   - goal_alignment_summary MUST mention the goal in plain language (1-2 sentences, be specific)
   - goal_specific_actions MUST include 2-4 actions tied directly to the goal with concrete details
   - At least one goal_specific_action must include a number if goalPlan.target_amount exists
   - Each goal_specific_action must be DISTINCT - no repeating the same idea
   ${!cadenceAllowed ? `- goal_specific_actions MUST NOT contain any cadence language (weekly/monthly/per week/per month)` : ""}

3. Employment Status Consideration:
   ${profile.employment_status === "unemployed" || profile.employment_status === "student" 
     ? `- User is ${profile.employment_status}. Prioritize runway and overdraft prevention in suggestions.`
     : ""}
`;

  } else {
    goalInstructions = `
IMPORTANT: No user goal is present. 
- Set goal_alignment_summary to empty string
- Set goal_specific_actions to empty array
- Generate generic suggestions based on risk drivers only
`;
  }

  const user = `You are analyzing a user's financial transactions to help them understand their overdraft risk.

Financial Summary (analyzed ${timeframeText}):
- Analysis Period: ${usedDays} days
- Total Income: $${totalIncome.toFixed(2)}
- Total Expenses: $${Math.abs(totalExpenses).toFixed(2)}
- Net Cash Flow: $${netCashFlow.toFixed(2)}
- Income to Expense Ratio: ${incomeToExpenseRatio.toFixed(2)}
- Top Spending Categories: ${topCategories.map(c => `${c.category} ($${c.amount.toFixed(2)})`).join(", ")}${profileContext}
Risk Analysis (computed from data):
- Risk Type: ${riskType}
- Key Risk Drivers: ${riskDrivers.join("; ")}

Recent Transactions (sample):
${sampleTransactions.map(tx => `- ${tx.date}: ${tx.description} (${tx.category}) - $${tx.amount.toFixed(2)}`).join("\n")}
${likelySubscriptions && likelySubscriptions.length > 0 ? `
Recurring Charges/Subscriptions Detected (appear 2+ times):
${likelySubscriptions.map((sub: { description: string; category: string; avgAmount: number; count: number; lastDate: string }) => `- ${sub.description} (${sub.category}): $${sub.avgAmount.toFixed(2)} avg, ${sub.count} occurrences, last: ${sub.lastDate}`).join("\n")}
NOTE: Only suggest canceling unused subscriptions if they appear in this list. Do not invent subscription names.
` : ""}

IMPORTANT: 
- The risk drivers listed above are computed from the actual transaction data. Explain these specific drivers in your response - do not invent new ones.
- ${profile ? "Use the profile context above to personalize your advice, but DO NOT invent or assume numbers that aren't provided." : ""}
- Reference the risk type "${riskType}" and the key drivers: ${riskDrivers.slice(0, 3).join(", ")}.
- ${profile?.risk_preference ? `The user's stated risk preference is "${profile.risk_preference}" - acknowledge this but base your risk assessment on actual transaction data.` : ""}
${goalInstructions}
Provide insights in this exact JSON format:
{
  "summary": "1-2 sentences summarizing their situation. Be direct and conversational.",
  "riskLevel": "low" | "medium" | "high",
  "cashflow_outlook": "1-2 sentences about cash flow. Acknowledge uncertainty if data is limited.",
  "general_suggestions": ["Specific, actionable suggestion 1", "Specific, actionable suggestion 2", "Specific, actionable suggestion 3", "Specific, actionable suggestion 4", "Specific, actionable suggestion 5"],
  "watchouts": ["Only include if there are specific concerns", "Max 3 items", "Leave empty array if none"],
  "goal_alignment_summary": "1-2 sentences that MUST reference the user's goal when present. If no goal exists, use empty string.",
  "goal_specific_actions": ["Specific action 1 that directly relates to their goal", "Specific action 2 that directly relates to their goal"] OR [] if no goal exists
}

${goalTextForValidation ? `
CRITICAL VALIDATION - Before returning JSON, verify:
1. general_suggestions[0] contains at least one of these from the goal: ${goalNumbers.length > 0 ? goalNumbers.join(", ") : "a category or service name"}
2. general_suggestions[1] contains a different detail from the goal
3. goal_alignment_summary mentions the goal in plain language
4. goal_specific_actions has 2-4 items that directly help achieve "${goalTextForValidation}"
${!cadenceAllowed ? `5. NO suggestions or goal_specific_actions contain "weekly", "monthly", "per week", "per month", or any cadence language (goal has no due_date)` : ""}
If any of these fail, regenerate the response.
` : ""}

Guidelines:
- Keep text concise and conversational. Be specific, not generic
- Make suggestions specific to the computed risk drivers AND the user's goal (when goal exists)
- Include concrete details: amounts, categories, service names, dates when available
- Focus on immediate actions they can take
- Only include watchouts if there are genuine concerns
- Reference the ${usedDays}-day analysis period naturally
- Be supportive but honest about risks
- NEVER use em dashes (—). Use commas or periods instead
- Avoid phrases like "shows", "indicates", "suggests", "it is crucial", "your financial situation"
- Avoid generic repetition - each suggestion must be distinct and specific
${goalTextForValidation && goalPlan ? `
CRITICAL GOAL REQUIREMENT - DO NOT SKIP:
The user's goal is: "${goalTextForValidation}"
- general_suggestions[0] MUST mention at least one specific detail from this goal (amount, service name, category, or deadline)
- general_suggestions[1] MUST mention a different specific detail from this goal
- If the goal mentions "Doordash", "Splitwise", or any service name, you MUST include that name in suggestions
- If the goal mentions "$500", "Jan 15", or any number/date, you MUST include that in suggestions
- goal_specific_actions MUST have 2-4 concrete actions that directly help achieve this exact goal
- DO NOT generate generic suggestions that could apply to anyone - they must be personalized to THIS goal
${!cadenceAllowed ? `- ABSOLUTE RULE: Goal has NO due_date. The amount ${goalPlan.target_amount ? `($${goalPlan.target_amount.toFixed(2)})` : ""} is a CUMULATIVE TOTAL. DO NOT use "per week", "weekly", "per month", "monthly" in ANY suggestion or action.` : ""}
` : ""}`;

  return { system, user };
}

