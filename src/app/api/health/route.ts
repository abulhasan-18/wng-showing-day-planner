import { NextResponse } from "next/server";
import {
  getSupabaseServerClient,
  SupabaseConfigError,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();
    const { error } = await supabase
      .from("saved_showings")
      .select("id")
      .limit(1);

    if (error) {
      return NextResponse.json(
        { status: "degraded", database: "error", detail: error.message },
        { status: 503 }
      );
    }

    return NextResponse.json(
      { status: "ok", database: "connected" },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json(
        { status: "unconfigured", database: "missing_env" },
        { status: 503 }
      );
    }
    return NextResponse.json({ status: "error" }, { status: 503 });
  }
}
