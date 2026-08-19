import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth";
import { query } from "@/lib/db";

const credentials = z.object({ email: z.email(), password: z.string().min(1).max(256) });
type UserRow = { id: string; email: string; password_hash: string; role: "ADMIN" };

export async function POST(request: NextRequest) {
  try {
    const parsed = credentials.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email and password." }, { status: 400 });

    const result = await query<UserRow>(
      `SELECT id, email, password_hash, role FROM users
       WHERE lower(email) = lower($1) AND is_active = true AND archived_at IS NULL LIMIT 1`,
      [parsed.data.email],
    );
    const user = result.rows[0];
    const valid = user ? await bcrypt.compare(parsed.data.password, user.password_hash) : false;
    if (!valid) return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });

    const token = await createSessionToken({ userId: user.id, email: user.email, role: user.role });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 60 * 60 * 8,
    });
    await query("UPDATE users SET last_login_at = now() WHERE id = $1", [user.id]);
    await query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, ip_address, user_agent)
       VALUES ($1, 'LOGIN', 'USER', $1, $2, $3)`,
      [user.id, request.headers.get("x-forwarded-for")?.split(",")[0] || null, request.headers.get("user-agent")],
    );
    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Sign in is temporarily unavailable." }, { status: 500 });
  }
}
