// Goal parsing and deterministic fallback generation

export interface ParsedGoal {
  amounts: string[];
  services: string[];
  categories: string[];
  dates: string[];
  hasDebt: boolean;
  hasSave: boolean;
  hasReduce: boolean;
}

export interface GoalPlan {
  target_amount: number | null;
  due_date: string | null;
  category_hint: string | null;
  required_monthly: number | null;
  required_weekly: number | null;
  months_remaining: number | null;
}

export function parseGoal(goalText: string | null | undefined): ParsedGoal {
  if (!goalText) {
    return {
      amounts: [],
      services: [],
      categories: [],
      dates: [],
      hasDebt: false,
      hasSave: false,
      hasReduce: false,
    };
  }

  const text = goalText.toLowerCase();
  
  // Extract dollar amounts
  const amounts = goalText.match(/\$?\d+(?:\.\d+)?/g) || [];
  
  // Extract service names
  const services: string[] = [];
  const serviceKeywords = ['doordash', 'splitwise', 'uber', 'lyft', 'grubhub', 'instacart'];
  serviceKeywords.forEach(service => {
    if (text.includes(service)) {
      services.push(service.charAt(0).toUpperCase() + service.slice(1));
    }
  });
  
  // Extract categories
  const categories: string[] = [];
  const categoryKeywords = ['food', 'dining', 'groceries', 'entertainment', 'shopping', 'travel', 'transport'];
  categoryKeywords.forEach(cat => {
    if (text.includes(cat)) {
      categories.push(cat);
    }
  });
  
  // Extract dates (simple patterns)
  const dates: string[] = [];
  const datePatterns = [
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\s+\d{1,2}\b/i,
    /\b\d{1,2}\/\d{1,2}\b/,
    /\b\d{4}\b/,
  ];
  datePatterns.forEach(pattern => {
    const matches = goalText.match(pattern);
    if (matches) {
      dates.push(...matches);
    }
  });
  
  return {
    amounts,
    services,
    categories,
    dates,
    hasDebt: /(?:debt|splitwise|owe|pay off|payoff|balance|due|clear)/i.test(goalText),
    hasSave: /(?:save|set aside|put away|accumulate|build)/i.test(goalText),
    hasReduce: /(?:reduce|cut|limit|spend less|spend under|cap|budget)/i.test(goalText),
  };
}

// Parse month names to month numbers
const monthMap: { [key: string]: number } = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

// Calculate goal plan with cadence
export function calculateGoalPlan(goalText: string | null | undefined): GoalPlan {
  if (!goalText) {
    return {
      target_amount: null,
      due_date: null,
      category_hint: null,
      required_monthly: null,
      required_weekly: null,
      months_remaining: null,
    };
  }

  const parsed = parseGoal(goalText);
  const text = goalText.toLowerCase();

  // Extract target amount (first amount found)
  let target_amount: number | null = null;
  if (parsed.amounts.length > 0) {
    const amountStr = parsed.amounts[0].replace('$', '').trim();
    target_amount = parseFloat(amountStr);
    if (isNaN(target_amount)) {
      target_amount = null;
    }
  }

  // Extract category hint (first category or service)
  let category_hint: string | null = null;
  if (parsed.categories.length > 0) {
    category_hint = parsed.categories[0];
  } else if (parsed.services.length > 0) {
    category_hint = parsed.services[0];
  }

  // Extract and parse due date
  let due_date: string | null = null;
  let months_remaining: number | null = null;
  let required_monthly: number | null = null;
  let required_weekly: number | null = null;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1; // 1-12

  // Try to parse month names (e.g., "March", "in March", "by March")
  const monthPattern = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[uary]*\b/i;
  const monthMatch = goalText.match(monthPattern);
  
  if (monthMatch) {
    const monthName = monthMatch[1].toLowerCase();
    const targetMonth = monthMap[monthName];
    
    if (targetMonth) {
      // Assume current year if month hasn't passed, otherwise next year
      let targetYear = currentYear;
      if (targetMonth < currentMonth) {
        targetYear = currentYear + 1;
      }
      
      // Create date for the 1st of that month
      const targetDate = new Date(targetYear, targetMonth - 1, 1);
      due_date = `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`;
      
      // Calculate months remaining
      const monthsDiff = (targetYear - currentYear) * 12 + (targetMonth - currentMonth);
      months_remaining = Math.max(1, monthsDiff); // At least 1 month
      
      // Calculate required monthly if we have target amount and months
      if (target_amount && months_remaining > 0) {
        required_monthly = Math.round((target_amount / months_remaining) * 100) / 100;
        required_weekly = Math.round((required_monthly / 4.33) * 100) / 100; // Approx 4.33 weeks per month
      }
    }
  } else if (parsed.dates.length > 0) {
    // Try to parse other date formats
    const dateStr = parsed.dates[0];
    try {
      const parsedDate = new Date(dateStr);
      if (!isNaN(parsedDate.getTime())) {
        due_date = parsedDate.toISOString().split('T')[0];
        const monthsDiff = (parsedDate.getFullYear() - currentYear) * 12 + 
                          (parsedDate.getMonth() + 1 - currentMonth);
        months_remaining = Math.max(1, monthsDiff);
        
        if (target_amount && months_remaining > 0) {
          required_monthly = Math.round((target_amount / months_remaining) * 100) / 100;
          required_weekly = Math.round((required_monthly / 4.33) * 100) / 100;
        }
      }
    } catch (e) {
      // Date parsing failed, ignore
    }
  }

  return {
    target_amount,
    due_date,
    category_hint,
    required_monthly,
    required_weekly,
    months_remaining,
  };
}

export function generateDeterministicGoalActions(
  parsedGoal: ParsedGoal,
  goalText: string,
  netCashFlow: number,
  topCategories: Array<{ category: string; amount: number }>,
  employmentStatus?: string | null
): {
  goal_alignment_summary: string;
  goal_specific_actions: string[];
  suggestions: string[];
} {
  const actions: string[] = [];
  const suggestions: string[] = [];
  
  // Build goal alignment summary
  let alignmentSummary = "";
  if (parsedGoal.hasSave && parsedGoal.amounts.length > 0) {
    alignmentSummary = `Your goal to save ${parsedGoal.amounts[0]} aligns with your current cash flow.`;
  } else if (parsedGoal.hasDebt && parsedGoal.amounts.length > 0) {
    alignmentSummary = `Paying off ${parsedGoal.amounts[0]} will improve your financial stability.`;
  } else if (parsedGoal.hasReduce && parsedGoal.categories.length > 0) {
    alignmentSummary = `Reducing ${parsedGoal.categories[0]} spending supports your goal.`;
  } else if (parsedGoal.services.length > 0) {
    alignmentSummary = `Cutting back on ${parsedGoal.services[0]} helps achieve your goal.`;
  } else {
    alignmentSummary = "Your goal aligns with improving your financial health.";
  }
  
  // Generate goal-specific actions
  if (parsedGoal.hasDebt && parsedGoal.amounts.length > 0) {
    const debtAmount = parsedGoal.amounts[0];
    actions.push(`Set aside $${parseFloat(debtAmount.replace('$', '')).toFixed(0)}/month to pay off ${parsedGoal.services.length > 0 ? parsedGoal.services[0] : 'debt'}`);
    if (parsedGoal.dates.length > 0) {
      actions.push(`Create a payoff plan with ${parsedGoal.dates[0]} as your target deadline`);
    } else {
      actions.push(`Create a monthly payment plan to clear the ${debtAmount} balance`);
    }
  }
  
  if (parsedGoal.hasSave && parsedGoal.amounts.length > 0) {
    const saveAmount = parsedGoal.amounts[0];
    const monthlyTarget = parseFloat(saveAmount.replace('$', '')) / 3; // Rough 3-month target
    actions.push(`Save $${monthlyTarget.toFixed(0)} per month to reach ${saveAmount} goal`);
    if (parsedGoal.dates.length > 0) {
      actions.push(`Track progress weekly toward your ${parsedGoal.dates[0]} deadline`);
    }
  }
  
  if (parsedGoal.hasReduce) {
    if (parsedGoal.services.length > 0) {
      const service = parsedGoal.services[0];
      actions.push(`Limit ${service} orders to once per week`);
      if (parsedGoal.amounts.length > 1) {
        actions.push(`Cap weekly ${parsedGoal.categories.length > 0 ? parsedGoal.categories[0] : 'spending'} at ${parsedGoal.amounts[1]}`);
      }
    } else if (parsedGoal.categories.length > 0) {
      const category = parsedGoal.categories[0];
      if (parsedGoal.amounts.length > 0) {
        actions.push(`Keep ${category} spending under ${parsedGoal.amounts[0]} per week`);
      } else {
        actions.push(`Reduce ${category} spending by 20% this month`);
      }
    }
  }
  
  // Ensure we have at least 2 actions
  if (actions.length < 2) {
    if (parsedGoal.amounts.length > 0) {
      actions.push(`Track progress toward your ${parsedGoal.amounts[0]} goal weekly`);
    }
    if (parsedGoal.services.length > 0) {
      actions.push(`Review ${parsedGoal.services[0]} spending in your transactions`);
    }
  }
  
  // Generate goal-aware suggestions (first 2 must reference goal)
  if (parsedGoal.services.length > 0) {
    suggestions.push(`Cut back on ${parsedGoal.services[0]} orders to save money`);
  } else if (parsedGoal.hasDebt && parsedGoal.amounts.length > 0) {
    suggestions.push(`Prioritize paying off ${parsedGoal.amounts[0]} to reduce debt`);
  } else if (parsedGoal.hasSave && parsedGoal.amounts.length > 0) {
    suggestions.push(`Set aside ${parsedGoal.amounts[0]} monthly toward your savings goal`);
  } else if (parsedGoal.categories.length > 0) {
    suggestions.push(`Reduce ${parsedGoal.categories[0]} spending to meet your goal`);
  }
  
  if (parsedGoal.amounts.length > 0 && suggestions.length < 2) {
    suggestions.push(`Track your progress toward ${parsedGoal.amounts[0]} weekly`);
  }
  
  // Add employment-aware suggestions
  if (employmentStatus === "unemployed" || employmentStatus === "student") {
    if (suggestions.length < 2) {
      suggestions.push(`Focus on maintaining runway while working toward your goal`);
    }
  }
  
  // Fill remaining slots with generic but relevant suggestions
  while (suggestions.length < 3) {
    if (netCashFlow < 0) {
      suggestions.push(`Reduce spending in ${topCategories[0]?.category || 'top categories'} to improve cash flow`);
    } else {
      suggestions.push(`Continue monitoring spending to stay on track`);
    }
  }
  
  return {
    goal_alignment_summary: alignmentSummary,
    goal_specific_actions: actions.slice(0, 4),
    suggestions: suggestions.slice(0, 5),
  };
}

