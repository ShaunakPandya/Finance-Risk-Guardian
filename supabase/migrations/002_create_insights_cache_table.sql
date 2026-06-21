-- Create insights_cache table for caching LLM responses
CREATE TABLE IF NOT EXISTS insights_cache (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  cache_key TEXT NOT NULL, -- hash of user_id + days + profile_updated_at
  response_data JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  UNIQUE(user_id, cache_key)
);

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_insights_cache_user_key ON insights_cache(user_id, cache_key);
CREATE INDEX IF NOT EXISTS idx_insights_cache_expires ON insights_cache(expires_at);

-- RLS policies (using same function-based approach as profiles table)
ALTER TABLE insights_cache ENABLE ROW LEVEL SECURITY;

-- Use the same can_access_profile function for consistency
CREATE POLICY "Users can view own cache"
  ON insights_cache FOR SELECT
  USING (can_access_profile(user_id));

CREATE POLICY "Users can insert own cache"
  ON insights_cache FOR INSERT
  WITH CHECK (can_access_profile(user_id));

CREATE POLICY "Users can update own cache"
  ON insights_cache FOR UPDATE
  USING (can_access_profile(user_id))
  WITH CHECK (can_access_profile(user_id));

CREATE POLICY "Users can delete own cache"
  ON insights_cache FOR DELETE
  USING (can_access_profile(user_id));

