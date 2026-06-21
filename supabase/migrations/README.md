# Supabase Migrations

## Running Migrations

To apply the migrations to your Supabase database:

1. **Via Supabase Dashboard:**
   - Go to your Supabase project dashboard
   - Navigate to SQL Editor
   - Copy and paste the contents of `001_create_profiles_table.sql`
   - Execute the SQL

2. **Via Supabase CLI:**
   ```bash
   supabase db push
   ```

## Migration: 001_create_profiles_table.sql

Creates the `profiles` table with the following structure:

- `user_id` (text, primary key) - Stores Clerk user ID
- `employment_status` (text) - One of: employed, student, unemployed, self_employed
- `monthly_support` (numeric, nullable)
- `monthly_rent` (numeric, nullable)
- `monthly_fixed_costs` (numeric, nullable)
- `goal_summary` (text, nullable)
- `risk_preference` (text) - One of: low, medium, high
- `updated_at` (timestamptz) - Auto-updated on changes

### Row Level Security (RLS)

RLS is enabled with policies that use a function-based approach for Clerk integration.

**Note:** Since Clerk uses text user IDs (not Supabase Auth UUIDs), the RLS policies use a helper function `can_access_profile()`. For server-side operations, the API routes enforce user_id matching at the application level, which provides an additional security layer.

The API routes (`/api/profile`) ensure that:
- Users can only access their own profile (user_id matches authenticated Clerk userId)
- All operations validate user_id before executing

