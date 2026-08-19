import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { query } from "@/lib/db";

export const runtime = "nodejs";
type MediaRow = { storage_key: string; mime_type: string; original_name: string };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const result = await query<MediaRow>("SELECT storage_key, mime_type, original_name FROM media_files WHERE id=$1 AND archived_at IS NULL", [id]);
    const media = result.rows[0]; if (!media) return NextResponse.json({ error: "File not found." }, { status: 404 });
    const root = path.resolve(process.cwd(), "uploads");
    const absolute = path.resolve(root, media.storage_key);
    if (!absolute.startsWith(`${root}${path.sep}`)) return NextResponse.json({ error: "Invalid file path." }, { status: 400 });
    const bytes = await readFile(absolute);
    return new Response(bytes, { headers: { "content-type": media.mime_type, "content-disposition": `inline; filename*=UTF-8''${encodeURIComponent(media.original_name)}`, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" } });
  } catch (error) { return apiError(error); }
}
