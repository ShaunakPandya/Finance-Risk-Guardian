import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    // Authenticate user
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
    }

    // Validate Supabase configuration
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      console.error("Missing Supabase environment variables");
      return NextResponse.json(
        { error: "Server configuration error" },
        { status: 500 }
      );
    }

    // Read form data
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch (error) {
      console.error("Error reading form data:", error);
      return NextResponse.json(
        { error: "Invalid request format" },
        { status: 400 }
      );
    }

    const file = formData.get("file") as Blob | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    // Parse CSV as text
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      console.error("Error reading file:", error);
      return NextResponse.json(
        { error: "Failed to read file" },
        { status: 400 }
      );
    }

    const lines = text.split("\n").map((line) => line.trim()).filter((line) => line.length > 0);

    if (lines.length === 0) {
      return NextResponse.json(
        { error: "CSV file is empty" },
        { status: 400 }
      );
    }

    // Parse header row (case-insensitive)
    const headerLine = lines[0];
    const headers = headerLine.split(",").map((h) => h.trim().toLowerCase());

    // Find column indices
    const dateIndex = headers.findIndex((h) => h === "date");
    const amountIndex = headers.findIndex((h) => h === "amount");
    const descriptionIndex = headers.findIndex((h) => h === "description");
    const categoryIndex = headers.findIndex((h) => h === "category");

    if (dateIndex === -1 || amountIndex === -1) {
      return NextResponse.json(
        { error: "CSV must contain 'date' and 'amount' columns" },
        { status: 400 }
      );
    }

    // Parse data rows
    const transactions: Array<{
      user_id: string;
      date: string;
      description: string | null;
      category: string | null;
      amount: number;
    }> = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line || line.trim().length === 0) {
        continue; // Skip empty rows
      }

      try {
        // Split CSV line (handling quoted values)
        const values = parseCSVLine(line);

        // Extract values
        const dateValue = values[dateIndex]?.trim();
        const amountValue = values[amountIndex]?.trim();
        const descriptionValue =
          descriptionIndex !== -1 ? values[descriptionIndex]?.trim() || null : null;
        const categoryValue =
          categoryIndex !== -1 ? values[categoryIndex]?.trim() || null : null;

        // Validate date
        if (!dateValue) {
          continue; // Skip rows without date
        }

        // Validate and convert amount
        const amount = parseFloat(amountValue);
        if (isNaN(amount)) {
          continue; // Skip rows where amount is not a valid number
        }

        // Validate date format (expecting YYYY-MM-DD or similar)
        let formattedDate: string;
        try {
          // Try to parse and format the date
          const dateObj = new Date(dateValue);
          if (isNaN(dateObj.getTime())) {
            continue; // Skip invalid dates
          }
          formattedDate = dateObj.toISOString().split("T")[0]; // YYYY-MM-DD
        } catch {
          continue; // Skip rows with invalid date format
        }

        transactions.push({
          user_id: userId,
          date: formattedDate,
          description: descriptionValue || null,
          category: categoryValue || null,
          amount: amount,
        });
      } catch (rowError) {
        // Log but continue processing other rows
        console.warn(`Error parsing row ${i + 1}:`, rowError);
        continue;
      }
    }

    if (transactions.length === 0) {
      return NextResponse.json(
        { error: "No valid transactions found in CSV" },
        { status: 400 }
      );
    }

    // Insert into Supabase
    let data, error;
    try {
      const result = await supabase
        .from("transactions")
        .insert(transactions)
        .select();
      
      data = result.data;
      error = result.error;
    } catch (supabaseError) {
      console.error("Supabase operation error:", supabaseError);
      return NextResponse.json(
        { 
          error: "Database operation failed", 
          details: supabaseError instanceof Error ? supabaseError.message : "Unknown database error" 
        },
        { status: 500 }
      );
    }

    if (error) {
      console.error("Supabase insert error:", {
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint,
      });
      
      // Handle RLS errors specifically
      if (error.code === "42501" || error.message?.includes("permission denied") || error.message?.includes("RLS")) {
        return NextResponse.json(
          { 
            error: "Permission denied. Please ensure your user has access to insert transactions.",
            details: "This may be a Row Level Security (RLS) policy issue."
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { 
          error: "Failed to insert transactions", 
          details: error.message || "Database error occurred"
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      { success: true, inserted: transactions.length },
      { status: 200 }
    );
  } catch (error) {
    // Catch any unexpected errors
    console.error("Upload transactions unexpected error:", error);
    
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    if (errorStack) {
      console.error("Error stack:", errorStack);
    }

    return NextResponse.json(
      { 
        error: "Internal server error", 
        details: errorMessage
      },
      { status: 500 }
    );
  }
}

// Helper function to parse CSV line, handling quoted values
function parseCSVLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        // Escaped quote
        current += '"';
        i++; // Skip next quote
      } else {
        // Toggle quote state
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      // End of field
      values.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  // Add last field
  values.push(current.trim());

  return values;
}

