import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";

export const runtime = "nodejs";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const allowed = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"]]);
type ImageRow = { id: string; media_file_id: string; caption: string | null; display_order: number; is_cover: boolean; original_name: string; size_bytes: string };

function hasValidSignature(bytes: Uint8Array, mime: string) {
  if (mime === "image/jpeg") return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === "image/png") return bytes.slice(0, 8).every((value, index) => value === [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a][index]);
  if (mime === "image/webp") return new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  return false;
}

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const result = await query<ImageRow>(
      `SELECT ui.id, ui.media_file_id, ui.caption, ui.display_order, ui.is_cover, mf.original_name, mf.size_bytes
       FROM unit_images ui JOIN media_files mf ON mf.id=ui.media_file_id AND mf.archived_at IS NULL
       WHERE ui.unit_id=$1 AND ui.archived_at IS NULL ORDER BY ui.display_order, ui.created_at`, [id],
    );
    return NextResponse.json({ images: result.rows.map((row) => ({ ...row, url: `/api/media/${row.media_file_id}` })) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id: unitId } = await context.params;
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  const extension = allowed.get(file.type);
  if (!extension) return NextResponse.json({ error: "Only JPEG, PNG, and WebP images are allowed." }, { status: 415 });
  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) return NextResponse.json({ error: "Images must be no larger than 10 MB." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!hasValidSignature(bytes, file.type)) return NextResponse.json({ error: "The file content does not match its image type." }, { status: 415 });
  const storageKey = `unit-images/${randomUUID()}.${extension}`;
  const absolute = path.resolve(process.cwd(), "uploads", storageKey);
  await mkdir(path.dirname(absolute), { recursive: true });
  await writeFile(absolute, bytes, { flag: "wx" });
  try {
    const image = await withTransaction(async (client) => {
      const unit = await client.query("SELECT id FROM units WHERE id=$1 AND archived_at IS NULL", [unitId]);
      if (!unit.rows[0]) return null;
      const count = await client.query<{ count: string }>("SELECT count(*) FROM unit_images WHERE unit_id=$1 AND archived_at IS NULL", [unitId]);
      if (Number(count.rows[0].count) >= 30) throw Object.assign(new Error("image-limit"), { code: "IMAGE_LIMIT" });
      const media = await client.query<{ id: string }>(
        `INSERT INTO media_files (storage_key, original_name, mime_type, size_bytes, checksum, uploaded_by)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [storageKey, file.name.slice(0, 255), file.type, file.size, createHash("sha256").update(bytes).digest("hex"), auth.session.userId],
      );
      const linked = await client.query<ImageRow>(
        `INSERT INTO unit_images (unit_id, media_file_id, display_order, is_cover)
         VALUES ($1,$2,$3,$3=0) RETURNING id, media_file_id, caption, display_order, is_cover, $4::text AS original_name, $5::bigint AS size_bytes`,
        [unitId, media.rows[0].id, Number(count.rows[0].count), file.name.slice(0,255), file.size],
      );
      await writeAudit(client, { userId: auth.session.userId, action: "UPLOAD", entityType: "UNIT_IMAGE", entityId: linked.rows[0].id, after: { unitId, originalName: file.name, size: file.size } });
      return { ...linked.rows[0], url: `/api/media/${media.rows[0].id}` };
    });
    if (!image) { await unlink(absolute); return NextResponse.json({ error: "Unit not found." }, { status: 404 }); }
    return NextResponse.json({ image }, { status: 201 });
  } catch (error) {
    await unlink(absolute).catch(() => undefined);
    if ((error as { code?: string }).code === "IMAGE_LIMIT") return NextResponse.json({ error: "A unit can have at most 30 active images." }, { status: 409 });
    return apiError(error);
  }
}
