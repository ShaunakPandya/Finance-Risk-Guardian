-- Create profiles table
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id text PRIMARY KEY,
  employment_status text CHECK (employment_status IN ('employed', 'student', 'unemployed', 'self_employed')),
  monthly_support numeric,
  monthly_rent numeric,
  monthly_fixed_costs numeric,
  goal_summary text,
  risk_preference text CHECK (risk_preference IN ('low', 'medium', 'high')),
  updated_at timestamptz DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Note: Since we're using Clerk (text user_id) instead of Supabase Auth (auth.uid()),
-- RLS policies work differently. We'll use a function-based approach that accepts user_id.

-- Create a function to check if user can access a profile
-- This function will be used by RLS policies
CREATE OR REPLACE FUNCTION public.can_access_profile(profile_user_id text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
AS $$
DECLARE
  current_user_id text;
BEGIN
  -- Get the current user ID from the JWT claim or session variable
  -- For Clerk integration, this will be set by the application
  current_user_id := current_setting('request.jwt.claims', true)::json->>'user_id';
  
  -- If not found in JWT, try session variable (set by application)
  IF current_user_id IS NULL THEN
    current_user_id := current_setting('app.current_user_id', true);
  END IF;
  
  -- Return true if user_id matches (or if using service role)
  RETURN (profile_user_id = current_user_id) OR (current_user_id IS NULL);
END;
$$;

-- Policy: Users can SELECT their own profile
CREATE POLICY "Users can view own profile"
  ON public.profiles
  FOR SELECT
  USING (can_access_profile(user_id));

-- Policy: Users can INSERT their own profile
CREATE POLICY "Users can insert own profile"
  ON public.profiles
  FOR INSERT
  WITH CHECK (can_access_profile(user_id));

-- Policy: Users can UPDATE their own profile
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  USING (can_access_profile(user_id))
  WITH CHECK (can_access_profile(user_id));

-- Create trigger to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

