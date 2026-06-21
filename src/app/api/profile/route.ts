import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    // Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Validate Supabase configuration
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.error("Missing Supabase environment variables");
      return NextResponse.json(
        { error: "Server configuration error" },
        { status: 500 }
      );
    }

    // Helper function to round currency to 2 decimal places (fixes precision drift)
    const roundCurrency = (value: number | null): number | null => {
      if (value === null || value === undefined) return null;
      return Math.round(value * 100) / 100;
    };

    // Fetch profile for current user
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .single();

    if (error) {
      // If no rows found, return null (not an error)
      if (error.code === "PGRST116") {
        return NextResponse.json({ profile: null }, { status: 200 });
      }

      console.error("Supabase error:", error);
      return NextResponse.json(
        { error: "Failed to fetch profile" },
        { status: 500 }
      );
    }

    // Round currency fields to 2 decimal places before returning
    if (data) {
      data.monthly_support = roundCurrency(data.monthly_support);
      data.monthly_rent = roundCurrency(data.monthly_rent);
      data.monthly_fixed_costs = roundCurrency(data.monthly_fixed_costs);
    }

    return NextResponse.json({ profile: data }, { status: 200 });
  } catch (error) {
    console.error("Profile GET error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    // Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Validate Supabase configuration
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.error("Missing Supabase environment variables");
      return NextResponse.json(
        { error: "Server configuration error" },
        { status: 500 }
      );
    }

    // Parse request body
    let body;
    try {
      body = await request.json();
    } catch (error) {
      console.error("Error parsing request body:", error);
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }

    // Validate employment_status
    const validEmploymentStatuses = ["employed", "student", "unemployed", "self_employed"];
    if (body.employment_status && !validEmploymentStatuses.includes(body.employment_status)) {
      return NextResponse.json(
        { error: `Invalid employment_status. Must be one of: ${validEmploymentStatuses.join(", ")}` },
        { status: 400 }
      );
    }

    // Validate risk_preference
    const validRiskPreferences = ["low", "medium", "high"];
    if (body.risk_preference && !validRiskPreferences.includes(body.risk_preference)) {
      return NextResponse.json(
        { error: `Invalid risk_preference. Must be one of: ${validRiskPreferences.join(", ")}` },
        { status: 400 }
      );
    }

    // Helper function to round currency to 2 decimal places (fixes precision drift)
    const roundCurrency = (value: number): number => {
      return Math.round(value * 100) / 100;
    };

    // Validate numeric fields (allow null, but must be numeric if provided)
    const numericFields = ["monthly_support", "monthly_rent", "monthly_fixed_costs"];
    for (const field of numericFields) {
      if (body[field] !== null && body[field] !== undefined) {
        const numValue = Number(body[field]);
        if (isNaN(numValue) || numValue < 0) {
          return NextResponse.json(
            { error: `${field} must be a non-negative number or null` },
            { status: 400 }
          );
        }
      }
    }

    // Prepare profile data (only include allowed fields)
    const profileData: {
      user_id: string;
      employment_status?: string | null;
      monthly_support?: number | null;
      monthly_rent?: number | null;
      monthly_fixed_costs?: number | null;
      goal_summary?: string | null;
      risk_preference?: string | null;
    } = {
      user_id: userId,
    };

    // Add fields if provided (allow null to clear values)
    if (body.employment_status !== undefined) {
      profileData.employment_status = body.employment_status || null;
    }
    if (body.monthly_support !== undefined) {
      profileData.monthly_support = body.monthly_support === null ? null : roundCurrency(Number(body.monthly_support));
    }
    if (body.monthly_rent !== undefined) {
      profileData.monthly_rent = body.monthly_rent === null ? null : roundCurrency(Number(body.monthly_rent));
    }
    if (body.monthly_fixed_costs !== undefined) {
      profileData.monthly_fixed_costs = body.monthly_fixed_costs === null ? null : roundCurrency(Number(body.monthly_fixed_costs));
    }
    if (body.goal_summary !== undefined) {
      profileData.goal_summary = body.goal_summary || null;
    }
    if (body.risk_preference !== undefined) {
      profileData.risk_preference = body.risk_preference || null;
    }

    // Upsert profile (insert or update)
    const { data, error } = await supabase
      .from("profiles")
      .upsert(profileData, {
        onConflict: "user_id",
      })
      .select()
      .single();

    if (error) {
      console.error("Supabase upsert error:", error);
      return NextResponse.json(
        { error: "Failed to save profile" },
        { status: 500 }
      );
    }

    return NextResponse.json({ profile: data }, { status: 200 });
  } catch (error) {
    console.error("Profile POST error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

