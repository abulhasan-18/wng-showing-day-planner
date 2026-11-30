import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getSupabaseServerClient,
  SupabaseConfigError,
} from "@/lib/supabase";

const uuidSchema = z.string().uuid();

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid showing ID." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseServerClient();
    const { error } = await supabase
      .from("saved_showings")
      .delete()
      .eq("id", id);

    if (error) {
      console.error("Supabase saved_showings delete error:", error.message);
      return NextResponse.json(
        { error: "Could not remove showing. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true }, { status: 200 });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("Unexpected DELETE /api/showings/[id] error:", err);
    return NextResponse.json(
      { error: "Could not remove showing. Please try again." },
      { status: 500 }
    );
  }
}
