import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";

export const runtime = "nodejs";
const MAX_PDF_BYTES = 20 * 1024 * 1024;
type DocumentRow = { id: string; media_file_id: string; description: string | null; original_name: string; size_bytes: string; created_at: string };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id } = await context.params;
  try {
    const result = await query<DocumentRow>(
      `SELECT ld.id, ld.media_file_id, ld.description, mf.original_name, mf.size_bytes, ld.created_at
       FROM lease_documents ld JOIN media_files mf ON mf.id=ld.media_file_id AND mf.archived_at IS NULL
       WHERE ld.lease_id=$1 AND ld.archived_at IS NULL ORDER BY ld.created_at DESC`, [id],
    );
    return NextResponse.json({ documents: result.rows.map((row) => ({ ...row, url: `/api/media/${row.media_file_id}` })) });
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(); if (auth.error) return auth.error;
  const { id: leaseId } = await context.params; const form = await request.formData(); const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a PDF document." }, { status: 400 });
  if (file.type !== "application/pdf") return NextResponse.json({ error: "Lease documents must be PDF files." }, { status: 415 });
  if (file.size <= 0 || file.size > MAX_PDF_BYTES) return NextResponse.json({ error: "PDF files must be no larger than 20 MB." }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0,5)) !== "%PDF-") return NextResponse.json({ error: "The selected file is not a valid PDF." }, { status: 415 });
  const storageKey = `lease-documents/${randomUUID()}.pdf`; const absolute = path.resolve(process.cwd(), "uploads", storageKey);
  await mkdir(path.dirname(absolute), { recursive:true }); await writeFile(absolute, bytes, { flag:"wx" });
  try {
    const document = await withTransaction(async (client) => {
      const lease = await client.query("SELECT id FROM leases WHERE id=$1 AND archived_at IS NULL", [leaseId]); if (!lease.rows[0]) return null;
      const media = await client.query<{ id:string }>(
        `INSERT INTO media_files (storage_key,original_name,mime_type,size_bytes,checksum,uploaded_by) VALUES ($1,$2,'application/pdf',$3,$4,$5) RETURNING id`,
        [storageKey,file.name.slice(0,255),file.size,createHash("sha256").update(bytes).digest("hex"),auth.session.userId],
      );
      const linked = await client.query<{ id:string }>("INSERT INTO lease_documents (lease_id,media_file_id,uploaded_by) VALUES ($1,$2,$3) RETURNING id", [leaseId,media.rows[0].id,auth.session.userId]);
      await writeAudit(client,{ userId:auth.session.userId,action:"UPLOAD",entityType:"LEASE_DOCUMENT",entityId:linked.rows[0].id,after:{leaseId,originalName:file.name,size:file.size} });
      return { id:linked.rows[0].id,mediaFileId:media.rows[0].id,url:`/api/media/${media.rows[0].id}` };
    });
    if (!document) { await unlink(absolute); return NextResponse.json({error:"Lease not found."},{status:404}); }
    return NextResponse.json({document},{status:201});
  } catch (error) { await unlink(absolute).catch(()=>undefined); return apiError(error); }
}
