// Cache management for insights API
import { supabase } from "./supabase";
import { createHash } from "crypto";

export interface CacheEntry {
  response_data: any;
  expires_at: string;
}

// In-flight request tracking
const inFlightRequests = new Map<string, Promise<any>>();

export function generateCacheKey(
  userId: string,
  days: number | null,
  profileUpdatedAt: string | null
): string {
  const keyString = `${userId}:${days}:${profileUpdatedAt || "no-profile"}`;
  return createHash("sha256").update(keyString).digest("hex");
}

export async function getCachedInsights(
  userId: string,
  cacheKey: string
): Promise<any | null> {
  try {
    const { data, error } = await supabase
      .from("insights_cache")
      .select("response_data, expires_at")
      .eq("user_id", userId)
      .eq("cache_key", cacheKey)
      .single();

    if (error || !data) {
      return null;
    }

    // Check if expired
    const expiresAt = new Date(data.expires_at);
    if (expiresAt < new Date()) {
      // Delete expired entry
      await supabase
        .from("insights_cache")
        .delete()
        .eq("user_id", userId)
        .eq("cache_key", cacheKey);
      return null;
    }

    return data.response_data;
  } catch (err) {
    console.warn("Cache read error:", err);
    return null;
  }
}

export async function setCachedInsights(
  userId: string,
  cacheKey: string,
  responseData: any,
  ttlMinutes: number = 5
): Promise<void> {
  try {
    const expiresAt = new Date();
    expiresAt.setMinutes(expiresAt.getMinutes() + ttlMinutes);

    await supabase
      .from("insights_cache")
      .upsert({
        user_id: userId,
        cache_key: cacheKey,
        response_data: responseData,
        expires_at: expiresAt.toISOString(),
      });
  } catch (err) {
    console.warn("Cache write error:", err);
    // Non-critical - continue without caching
  }
}

export function getInFlightRequest(cacheKey: string): Promise<any> | null {
  return inFlightRequests.get(cacheKey) || null;
}

export function setInFlightRequest(cacheKey: string, promise: Promise<any>): void {
  inFlightRequests.set(cacheKey, promise);
  // Clean up after 2 minutes
  setTimeout(() => {
    inFlightRequests.delete(cacheKey);
  }, 120000);
}

export function clearInFlightRequest(cacheKey: string): void {
  inFlightRequests.delete(cacheKey);
}

