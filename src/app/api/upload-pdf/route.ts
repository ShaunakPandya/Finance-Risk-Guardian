import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { supabase } from "@/lib/supabase";
import { parsePdfTransactions } from "@/lib/pdfParser";
import { markDuplicates, roundCurrency } from "@/lib/ingestionUtils";

export const dynamic = "force-dynamic";

type ReviewRow = {
  id?: string;
  date: string;
  amount: number;
  description: string | null;
  category: string | null;
  source: "pdf";
  flags: string[];
  confidence: "high" | "medium" | "low";
  isDuplicate?: boolean;
  keep?: boolean;
};

export async function POST(request: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = request.headers.get("content-type") || "";

    // Commit mode: application/json with reviewed rows
    if (contentType.includes("application/json")) {
      const body = await request.json();
      const rows: ReviewRow[] = Array.isArray(body.rows) ? body.rows : [];

      if (rows.length === 0) {
        return NextResponse.json(
          { error: "No rows provided for commit" },
          { status: 400 }
        );
      }

      const sanitized = rows
        .filter((row) => row.keep !== false) // auto-drop duplicates unless restored
        .map((row) => ({
          date: row.date,
          amount: roundCurrency(Number(row.amount)),
          description: row.description?.trim() || null,
          category: row.category?.trim() || null,
        }))
        .filter((row) => !!row.date && !!row.description && !isNaN(row.amount));

      if (sanitized.length === 0) {
        return NextResponse.json(
          { error: "No valid rows to insert" },
          { status: 400 }
        );
      }

      const payload = sanitized.map((row) => ({
        user_id: userId,
        ...row,
        source: "pdf",
      }));

      const { error: insertError } = await supabase
        .from("transactions")
        .insert(payload);

      if (insertError) {
        console.error("Supabase insert error (PDF commit):", insertError);
        return NextResponse.json(
          { error: "Failed to insert transactions" },
          { status: 500 }
        );
      }

      return NextResponse.json(
        { success: true, inserted: payload.length },
        { status: 200 }
      );
    }

    // Preview mode: expect FormData with a PDF file
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    if (file.type !== "application/pdf") {
      return NextResponse.json(
        { error: "File must be a PDF" },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { rows: parsedRows, summary } = await parsePdfTransactions(buffer);

    // Fetch existing transactions for duplicate detection (capped)
    const { data: existing, error: existingError } = await supabase
      .from("transactions")
      .select("date, amount, description")
      .eq("user_id", userId)
      .order("date", { ascending: false })
      .limit(2000);

    if (existingError) {
      console.error("Supabase fetch error (for duplicates):", existingError);
    }

    const withDuplicates = markDuplicates(
      parsedRows,
      (existing || []).map((row) => ({
        date: row.date as string,
        amount: Number(row.amount),
        description: (row.description as string) || "",
      }))
    );

    const enhanced: ReviewRow[] = withDuplicates.map((row, idx) => ({
      ...row,
      id: `pdf-${idx}`,
      keep: !row.isDuplicate,
    }));

    const duplicatesCount = enhanced.filter((r) => r.isDuplicate).length;

    return NextResponse.json(
      {
        rows: enhanced,
        summary: {
          ...summary,
          duplicates: duplicatesCount,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Upload PDF error:", error);
    return NextResponse.json(
      { error: "Failed to process PDF" },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { error: "Method not allowed" },
    { status: 405 }
  );
}

