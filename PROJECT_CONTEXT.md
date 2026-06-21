# Finance Risk Guardian - Project Context

## Project Overview

**Finance Risk Guardian** is a personal finance risk prediction tool that helps users understand their spending patterns and avoid overdraft risks. The core goal is to provide cash flow awareness and overdraft prevention through transaction analysis and AI-powered insights.

**Key Principles:**
- Focus on cash flow management and overdraft prevention
- No investment advice or recommendations
- Risk assessment based on actual transaction data
- Personalized insights when user profile is available

## Architecture

**Framework:** Next.js 16 (App Router) with TypeScript

**Authentication:** Clerk - provides user authentication and session management. User IDs from Clerk are stored as text in database tables.

**Database:** Supabase (PostgreSQL) - provides database, Row Level Security, and API access

**AI Integration:** OpenAI (gpt-4o-mini) - used for generating personalized financial insights via a shared prompt builder (`src/lib/aiPrompt.ts`)

**Styling:** Tailwind CSS with dark mode support

## Database Schema

### transactions Table

**Purpose:** Stores user transaction history uploaded via CSV files.

**Key Fields:**
- `id` (uuid, PK) - Primary key
- `created_at` (timestamptz) - Record creation timestamp
- `user_id` (uuid/text) - Clerk user ID (matches authenticated user)
- `date` (date) - Transaction date
- `amount` (numeric) - Transaction amount (positive = income, negative = expense)
- `description` (text, nullable) - Transaction description
- `category` (text, nullable) - Transaction category

**RLS:** Enabled - users can only SELECT/INSERT rows where `user_id` matches their Clerk user ID

### profiles Table

**Purpose:** Stores user profile information to personalize AI insights and risk analysis.

**Fields:**
- `user_id` (text, PK) - Clerk user ID (primary key, matches `transactions.user_id`)
- `employment_status` (text) - One of: 'employed', 'student', 'unemployed', 'self_employed'
- `monthly_support` (numeric, nullable) - Monthly support income amount
- `monthly_rent` (numeric, nullable) - Monthly rent expense
- `monthly_fixed_costs` (numeric, nullable) - Monthly fixed costs total
- `goal_summary` (text, nullable) - User's financial goals description
- `risk_preference` (text, nullable) - One of: 'low', 'medium', 'high' (user's stated risk tolerance)
- `updated_at` (timestamptz) - Auto-updated timestamp (via trigger)

**Relationship:** `profiles.user_id` always equals the Clerk `userId` from authentication. This is the same value stored in `transactions.user_id`.

## Security Model (RLS)

**Row Level Security** is enabled on both `transactions` and `profiles` tables.

### profiles Table RLS

**Policies:**
- **SELECT:** Users can view their own profile (filtered by `user_id`)
- **INSERT:** Users can insert their own profile (validated by `user_id`)
- **UPDATE:** Users can update their own profile (validated by `user_id`)

**Implementation Note:** Since Clerk uses text-based user IDs (not Supabase Auth UUIDs), RLS policies compare `profiles.user_id` directly against the authenticated user context. Application-level validation in API routes provides the primary security layer.


**User Isolation:** Each user can only access/modify their own profile row where `user_id` matches their Clerk authentication ID.

## API Routes

### GET /api/profile

**Purpose:** Fetch the authenticated user's profile.

**Authentication:** Requires Clerk authentication via `auth()` from `@clerk/nextjs/server`. Returns 401 if not authenticated.

**Behavior:**
- Queries `profiles` table where `user_id = userId` (from Clerk)
- Returns `{ profile: {...} }` if found
- Returns `{ profile: null }` if not found (not an error)
- Returns 500 on database errors

**Error Handling:** Always returns JSON. Logs errors but returns user-friendly messages.

### POST /api/profile

**Purpose:** Create or update the authenticated user's profile (upsert).

**Authentication:** Requires Clerk authentication. Returns 401 if not authenticated.

**Behavior:**
- Validates all input fields (employment_status, risk_preference enums, numeric fields)
- Always sets `user_id` to authenticated Clerk `userId` (prevents manipulation)
- Upserts profile (inserts if new, updates if exists)
- Returns `{ profile: {...} }` on success

**Validation:**
- `employment_status`: Must be one of allowed values or null
- `risk_preference`: Must be 'low', 'medium', 'high', or null
- Numeric fields: Must be non-negative numbers or null

**Error Handling:** Returns 400 for validation errors, 500 for database errors. Always returns JSON.

### GET /api/insights

**Purpose:** Generate AI-powered financial insights based on transaction data and optional user profile.

**Authentication:** Requires Clerk authentication. Returns 401 if not authenticated.

**Behavior:**
1. Fetches transactions from last N days (or all, capped at 2000) based on `?days=` query parameter
2. Computes deterministic risk metrics (income, expenses, cash flow, volatility, etc.)
3. Fetches user profile (non-critical - proceeds without it if missing)
4. Calls OpenAI API with structured prompt via `buildInsightsPrompt()`
5. Returns insights with risk level, summary, suggestions, watchouts, and confidence

**Query Parameters:**
- `days`: Number of days (7, 30, 60, 90, 180) or "all" (default: 60)

**Response Includes:**
- `summary` - 1-2 sentence financial situation summary
- `riskLevel` - "low" | "medium" | "high"
- `cashflow_outlook` - 1 sentence cash flow trend
- `suggestions` - Array of 3-5 actionable suggestions
- `watchouts` - Array of 0-3 concerns (only if relevant)
- `confidence` - "low" | "medium" | "high" (based on data quality)
- `risk_type` - Computed risk classification
- `risk_drivers` - Array of 2-3 key risk drivers
- `selected_days`, `used_days`, `available_days` - Analysis window metadata

**Error Handling:** Profile fetch is non-critical - if it fails, insights are generated without profile context. Always returns JSON.

## Insights Generation Logic

### Deterministic Risk Drivers

Computed from transaction data (last 30-60 days or selected window):

1. **Income Concentration:** Percentage of income from single source (>70% = single source risk)
2. **Discretionary Spending Percentage:** % of expenses in discretionary categories (entertainment, dining, shopping, etc.)
3. **Expense Volatility:** Coefficient of variation of daily expenses (>50% = high volatility)
4. **Cash Buffer Proxy:** Months of cash buffer based on net cash flow vs monthly expenses (<1 month = low buffer)
5. **Income to Expense Ratio:** Total income / total expenses (<0.9 = expenses exceed income)

### Baseline Risk Computation

**Risk Level Determination:**
- **High:** `netCashFlow < 0` OR `incomeToExpenseRatio < 0.8`
- **Medium:** `0.8 <= incomeToExpenseRatio <= 1.2`
- **Low:** `incomeToExpenseRatio > 1.2` AND `netCashFlow >= 0`

### Risk Type Classification

**Deterministic classification based on computed metrics:**
- **"Expense Heavy":** Negative cash flow and ratio < 0.9
- **"Income Fragile":** Single income source and ratio < 1.1
- **"Volatile Spending":** High volatility and low buffer (<2 months)
- **"Stable Cashflow":** Positive cash flow and ratio > 1.2
- **"Moderate Risk":** Default for other cases

### Confidence Calculation

Based on data quality:
- **Low:** <10 transactions OR <30 days of data
- **Medium:** 10-29 transactions OR 30-59 days of data
- **High:** ≥30 transactions AND ≥60 days of data

## AI Prompting Rules

### Tone and Role

The AI acts as **Finance Risk Guardian** - a friendly financial risk coach with a "supportive big brother/coach" personality:
- Uses "you" and "your" for personalization
- Concise but actionable (no fluff)
- Shows empathy for financial stress
- Never claims certainty - acknowledges uncertainty when data is limited

### Explicit Guardrails

**Strict constraints enforced in system prompt:**
- **DO NOT** give investment advice or recommendations
- **DO NOT** suggest specific stocks, bonds, or investment products
- **DO NOT** claim to predict the future with certainty
- **DO NOT** invent risk drivers - only explain computed ones
- **DO NOT** invent or assume numbers that aren't provided in profile
- Focus on cash flow management and overdraft prevention
- Keep suggestions practical and immediately actionable

### Profile Context Integration

**When profile exists:**
- Profile context is injected into the prompt (employment status, fixed costs, goals, risk preference)
- AI is instructed to use profile to personalize advice
- AI is explicitly told NOT to invent numbers - only use provided profile data
- User's stated `risk_preference` is acknowledged but risk assessment is based on actual transaction data

**When profile is missing:**
- Insights are generated without profile context
- No error is thrown - system proceeds gracefully

## Key Design Decisions & Constraints

1. **User ID Consistency:** `profiles.user_id` always equals Clerk `userId` (same as `transactions.user_id`). This ensures data isolation and simplifies queries.

2. **Profile as Enhancement, Not Requirement:** The system works without user profiles. Profile data personalizes insights but never overrides transaction-based risk calculations.

3. **Deterministic First, AI Second:** Risk drivers and baseline risk levels are computed deterministically from transaction data. The AI explains and contextualizes these drivers but does not invent new ones.

4. **Non-Critical Profile Fetch:** Profile fetching in `/api/insights` is wrapped in try-catch and proceeds without profile if fetch fails. This ensures insights are always generated even if profile table is unavailable.

5. **Structured AI Output:** OpenAI API uses `response_format: { type: "json_object" }` to ensure consistent JSON responses. Fallback summaries are generated server-side if AI fails.

6. **RLS + Application-Level Security:** RLS policies provide database-level protection, but API routes enforce user_id matching at the application level as the primary security mechanism (especially important for Clerk integration).

7. **No Investment Advice:** System prompt explicitly prohibits investment recommendations. Focus is strictly on cash flow management and overdraft prevention.

## Explicit Non-Goals / Not Implemented (Yet)

- No budgeting UI or editable budgets
- No forecasting or prediction of future balances
- No alerts, notifications, or scheduled checks
- No multi-account or household support
- No financial product recommendations

## How to Resume Work in a New Chat

Load this file as context. Then continue from the latest implemented feature: profile-aware insights generation in `/api/insights`.
