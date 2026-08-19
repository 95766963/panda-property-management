import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";

const patchSchema = z.object({ isCover: z.boolean().optional(), displayOrder: z.number().int().min(0).optional(), caption: z.string().trim().max(300).nullable().optional() });
type ImageRow = Record<string, unknown> & { id: string; unit_id: string; media_file_id: string };

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params; const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Invalid image update." }, { status: 400 });
  try {
    const image = await withTransaction(async (client) => {
      const before = await client.query<ImageRow>("SELECT * FROM unit_images WHERE id=$1 AND archived_at IS NULL FOR UPDATE", [id]);
      if (!before.rows[0]) return null;
      if (parsed.data.isCover) await client.query("UPDATE unit_images SET is_cover=false WHERE unit_id=$1 AND archived_at IS NULL", [before.rows[0].unit_id]);
      if (parsed.data.displayOrder !== undefined) {
        await client.query(
          `UPDATE unit_images SET display_order=$3
           WHERE unit_id=$1 AND id<>$2 AND display_order=$4 AND archived_at IS NULL`,
          [before.rows[0].unit_id, id, before.rows[0].display_order, parsed.data.displayOrder],
        );
      }
      const updated = await client.query<ImageRow>(
        `UPDATE unit_images SET is_cover=COALESCE($2,is_cover), display_order=COALESCE($3,display_order), caption=CASE WHEN $4::boolean THEN $5 ELSE caption END WHERE id=$1 RETURNING *`,
        [id, parsed.data.isCover, parsed.data.displayOrder, parsed.data.caption !== undefined, parsed.data.caption],
      );
      await writeAudit(client, { userId: auth.session.userId, action: "UPDATE", entityType: "UNIT_IMAGE", entityId: id, before: before.rows[0], after: updated.rows[0] });
      return updated.rows[0];
    });
    if (!image) return NextResponse.json({ error: "Image not found." }, { status: 404 });
    return NextResponse.json({ image });
  } catch (error) { return apiError(error); }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const found = await withTransaction(async (client) => {
      const before = await client.query<ImageRow>("SELECT * FROM unit_images WHERE id=$1 AND archived_at IS NULL FOR UPDATE", [id]);
      if (!before.rows[0]) return null;
      await client.query("UPDATE unit_images SET archived_at=now(), is_cover=false WHERE id=$1", [id]);
      await client.query("UPDATE media_files SET archived_at=now() WHERE id=$1", [before.rows[0].media_file_id]);
      if (before.rows[0].is_cover) {
        await client.query(
          `UPDATE unit_images SET is_cover=true WHERE id=(
             SELECT id FROM unit_images WHERE unit_id=$1 AND archived_at IS NULL ORDER BY display_order, created_at LIMIT 1
           )`,
          [before.rows[0].unit_id],
        );
      }
      await writeAudit(client, { userId: auth.session.userId, action: "ARCHIVE", entityType: "UNIT_IMAGE", entityId: id, before: before.rows[0] });
      return true;
    });
    if (!found) return NextResponse.json({ error: "Image not found." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) { return apiError(error); }
}
