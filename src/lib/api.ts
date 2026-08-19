import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";

export async function requireAdmin() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const active = await query<{ id: string }>(
    "SELECT id FROM users WHERE id = $1 AND role = 'ADMIN' AND is_active = true AND archived_at IS NULL",
    [session.userId],
  );
  if (active.rowCount === 0) {
    return { error: NextResponse.json({ error: "Account is inactive" }, { status: 403 }) };
  }
  return { session };
}

export function apiError(error: unknown) {
  console.error(error);
  return NextResponse.json({ error: "The server could not complete this request." }, { status: 500 });
}
