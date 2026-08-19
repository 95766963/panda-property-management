import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { query, withTransaction } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
export const runtime="nodejs";
const allowed=new Map([["application/pdf",{ext:"pdf",type:"INVOICE",max:20*1024*1024}],["image/jpeg",{ext:"jpg",type:"PHOTO",max:10*1024*1024}],["image/png",{ext:"png",type:"PHOTO",max:10*1024*1024}],["image/webp",{ext:"webp",type:"PHOTO",max:10*1024*1024}]]);

export async function GET(_request:Request,context:{params:Promise<{id:string}>}){
  const auth=await requireAdmin();if(auth.error)return auth.error;const{id}=await context.params;
  try{const result=await query(`SELECT md.id,md.document_type,md.created_at,mf.id AS media_file_id,mf.original_name,mf.size_bytes FROM maintenance_documents md JOIN media_files mf ON mf.id=md.media_file_id AND mf.archived_at IS NULL WHERE md.work_order_id=$1 AND md.archived_at IS NULL ORDER BY md.created_at DESC`,[id]);return NextResponse.json({documents:result.rows.map(row=>({...row,url:`/api/media/${row.media_file_id}`}))});}catch(error){return apiError(error);}
}

export async function POST(request:Request,context:{params:Promise<{id:string}>}){
  const auth=await requireAdmin();if(auth.error)return auth.error;const{id}=await context.params,form=await request.formData(),file=form.get("file");
  if(!(file instanceof File))return NextResponse.json({error:"Choose a photo or PDF invoice."},{status:400});
  const rule=allowed.get(file.type);if(!rule)return NextResponse.json({error:"Use JPG, PNG, WebP, or PDF files."},{status:415});
  if(file.size<=0||file.size>rule.max)return NextResponse.json({error:`File exceeds the ${rule.max/1024/1024} MB limit.`},{status:413});
  const bytes=new Uint8Array(await file.arrayBuffer()),storageKey=`maintenance/${randomUUID()}.${rule.ext}`,absolute=path.resolve(process.cwd(),"uploads",storageKey);
  await mkdir(path.dirname(absolute),{recursive:true});await writeFile(absolute,bytes,{flag:"wx"});
  try{const document=await withTransaction(async client=>{const order=await client.query(`SELECT id FROM maintenance_work_orders WHERE id=$1 AND archived_at IS NULL`,[id]);if(!order.rows[0])return null;const media=await client.query<{id:string}>(`INSERT INTO media_files(storage_key,original_name,mime_type,size_bytes,checksum,uploaded_by)VALUES($1,$2,$3,$4,$5,$6)RETURNING id`,[storageKey,file.name.slice(0,255),file.type,file.size,createHash("sha256").update(bytes).digest("hex"),auth.session.userId]);const linked=await client.query<{id:string}>(`INSERT INTO maintenance_documents(work_order_id,media_file_id,document_type,uploaded_by)VALUES($1,$2,$3,$4)RETURNING id`,[id,media.rows[0].id,rule.type,auth.session.userId]);await writeAudit(client,{userId:auth.session.userId,action:"UPLOAD",entityType:"MAINTENANCE_DOCUMENT",entityId:linked.rows[0].id,after:{workOrderId:id,documentType:rule.type,originalName:file.name,size:file.size}});return{id:linked.rows[0].id,mediaFileId:media.rows[0].id,url:`/api/media/${media.rows[0].id}`};});if(!document){await unlink(absolute);return NextResponse.json({error:"Work order not found."},{status:404});}return NextResponse.json({document},{status:201});}catch(error){await unlink(absolute).catch(()=>undefined);return apiError(error);}
}
