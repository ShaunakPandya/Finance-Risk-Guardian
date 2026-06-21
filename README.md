# Finance Risk Guardian

A personal cash-flow risk engine that flags overdraft risk from real transaction
data. Risk is computed **deterministically** from the numbers; an LLM only
explains and contextualizes what was computed — it is explicitly blocked from
inventing risk drivers, fabricating numbers, or giving investment advice.

The design goal was a system where the model operates **inside guardrails with a
clear audit trail**, not a free-roaming chatbot wrapped around a balance.

---

## What it does

1. User uploads transaction history (CSV).
2. The engine computes risk metrics deterministically over a selectable window
   (7/30/60/90/180 days or all).
3. An LLM turns those computed metrics into a plain-language summary, a short
   list of actionable suggestions, and flagged watch-outs — constrained to only
   reference metrics that were actually computed.
4. Output includes a risk level, risk type, the specific risk drivers behind it,
   and a confidence score based on data quality.

---

## Architecture

| Layer | Tech |
|---|---|
| Framework | Next.js 16 (App Router), TypeScript |
| Auth | Clerk (session + user identity) |
| Database | Supabase / PostgreSQL with Row Level Security |
| AI | OpenAI `gpt-4o-mini`, structured JSON output |
| Styling | Tailwind CSS (dark mode) |

Two tables, `transactions` and `profiles`, both protected with RLS so a user can
only ever read or write their own rows. API routes additionally enforce
`user_id` matching at the application layer as the primary guard (Clerk uses
text IDs rather than Supabase Auth UUIDs).

---

## The risk engine (the actual logic)

Deterministic drivers computed per window:

- **Income concentration** — share of income from a single source (>70% flags
  single-source risk)
- **Discretionary spending %** — share of expenses in discretionary categories
- **Expense volatility** — coefficient of variation of daily expenses (>50% =
  high)
- **Cash buffer proxy** — months of buffer from net cash flow vs. monthly
  expenses (<1 month = low)
- **Income-to-expense ratio** — total income / total expenses

Baseline risk level:

- **High** if net cash flow < 0 **or** income/expense ratio < 0.8
- **Medium** if ratio between 0.8 and 1.2
- **Low** if ratio > 1.2 **and** net cash flow ≥ 0

Risk is then classified into a type (Expense Heavy, Income Fragile, Volatile
Spending, Stable Cashflow, Moderate Risk), and a confidence score is attached
based on transaction count and days of history.

---

## Guardrails (why this is the interesting part)

The LLM call runs under hard constraints enforced in the system prompt:

- No investment advice, no specific products
- No claims of certainty about the future
- Cannot invent risk drivers — only explains the ones computed above
- Cannot invent or assume numbers not present in the data
- Falls back to a server-computed summary if the model output fails

This is the **deterministic-first, AI-second** pattern: the math is trustworthy
and reproducible, and the model is confined to translation, not judgment.

---

## API routes

- `GET /api/profile` — fetch the authed user's profile (returns `null`, not an
  error, when absent)
- `POST /api/profile` — upsert profile; validates enums and numeric fields,
  forces `user_id` to the authenticated user
- `GET /api/insights?days=60` — computes metrics, fetches profile (non-critical),
  calls the model, returns structured insights

All routes require Clerk auth and always return JSON.

---

## Running locally

```bash
npm install
cp .env.example .env.local     # add Clerk, Supabase, and OpenAI keys
npm run dev                    # http://localhost:3000
```

Requires a Supabase project (with the `transactions` and `profiles` tables +
RLS policies), a Clerk application, and an OpenAI API key.

---

## Not built yet (by design)

No budgeting UI, no balance forecasting, no notifications, no multi-account
support, no product recommendations. Scope was kept deliberately narrow:
cash-flow awareness and overdraft prevention, done trustworthily.
