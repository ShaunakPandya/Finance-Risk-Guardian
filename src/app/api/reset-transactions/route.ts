import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { NextResponse } from "next/server";

export async function POST() {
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
        { success: false, error: "Server configuration error" },
        { status: 500 }
      );
    }

    // Delete all transactions for this user
    const { data, error } = await supabase
      .from("transactions")
      .delete()
      .eq("user_id", userId)
      .select();

    if (error) {
      console.error("Supabase delete error:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
        userId: userId,
      });

      // Handle RLS/permission errors specifically
      if (error.code === "42501" || error.message?.includes("permission denied") || error.message?.includes("RLS")) {
        return NextResponse.json(
          {
            success: false,
            error: "Permission denied. Unable to delete transactions.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { success: false, error: "Failed to delete transactions" },
        { status: 500 }
      );
    }

    // Count deleted rows (data will be an array of deleted rows)
    const deletedCount = data?.length || 0;

    return NextResponse.json(
      { success: true, deleted: deletedCount },
      { status: 200 }
    );
  } catch (error) {
    console.error("Reset transactions unexpected error:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

