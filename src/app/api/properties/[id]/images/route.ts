import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { query, withTransaction } from "@/lib/db";

export const runtime="nodejs";
const types=new Map([["image/jpeg","jpg"],["image/png","png"],["image/webp","webp"]]);
type ImageRow={id:string;media_file_id:string;caption:string|null;display_order:number;is_cover:boolean;original_name:string;size_bytes:string};
function valid(bytes:Uint8Array,mime:string){if(mime==="image/jpeg")return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(mime==="image/png")return new TextDecoder().decode(bytes.slice(1,4))==="PNG";if(mime==="image/webp")return new TextDecoder().decode(bytes.slice(8,12))==="WEBP";return false;}

export async function GET(_request:Request,context:{params:Promise<{id:string}>}){
  const auth=await requireAdmin();if(auth.error)return auth.error;const{id}=await context.params;
  try{const result=await query<ImageRow>(`SELECT pi.id,pi.media_file_id,pi.caption,pi.display_order,pi.is_cover,mf.original_name,mf.size_bytes FROM property_images pi JOIN media_files mf ON mf.id=pi.media_file_id AND mf.archived_at IS NULL WHERE pi.property_id=$1 AND pi.archived_at IS NULL ORDER BY pi.display_order,pi.created_at`,[id]);return NextResponse.json({images:result.rows.map(row=>({...row,url:`/api/media/${row.media_file_id}`}))});}catch(error){return apiError(error);}
}
export async function POST(request:Request,context:{params:Promise<{id:string}>}){
  const auth=await requireAdmin();if(auth.error)return auth.error;const{id:propertyId}=await context.params;const form=await request.formData();const file=form.get("file");
  if(!(file instanceof File))return NextResponse.json({error:"Choose an image."},{status:400});const ext=types.get(file.type);if(!ext)return NextResponse.json({error:"Only JPEG, PNG, and WebP images are allowed."},{status:415});if(file.size<=0||file.size>10*1024*1024)return NextResponse.json({error:"Images must be no larger than 10 MB."},{status:413});
  const bytes=new Uint8Array(await file.arrayBuffer());if(!valid(bytes,file.type))return NextResponse.json({error:"The file content does not match its image type."},{status:415});const storageKey=`property-images/${randomUUID()}.${ext}`;const absolute=path.resolve(process.cwd(),"uploads",storageKey);await mkdir(path.dirname(absolute),{recursive:true});await writeFile(absolute,bytes,{flag:"wx"});
  try{const image=await withTransaction(async client=>{const property=await client.query("SELECT id FROM properties WHERE id=$1 AND archived_at IS NULL",[propertyId]);if(!property.rows[0])return null;const count=await client.query<{count:string}>("SELECT count(*) FROM property_images WHERE property_id=$1 AND archived_at IS NULL",[propertyId]);if(Number(count.rows[0].count)>=30)throw Object.assign(new Error("limit"),{code:"IMAGE_LIMIT"});const media=await client.query<{id:string}>(`INSERT INTO media_files(storage_key,original_name,mime_type,size_bytes,checksum,uploaded_by)VALUES($1,$2,$3,$4,$5,$6)RETURNING id`,[storageKey,file.name.slice(0,255),file.type,file.size,createHash("sha256").update(bytes).digest("hex"),auth.session.userId]);const linked=await client.query<ImageRow>(`INSERT INTO property_images(property_id,media_file_id,display_order,is_cover)VALUES($1,$2,$3,$3=0)RETURNING id,media_file_id,caption,display_order,is_cover,$4::text AS original_name,$5::bigint AS size_bytes`,[propertyId,media.rows[0].id,Number(count.rows[0].count),file.name.slice(0,255),file.size]);await writeAudit(client,{userId:auth.session.userId,action:"UPLOAD",entityType:"PROPERTY_IMAGE",entityId:linked.rows[0].id,after:{propertyId,originalName:file.name}});return{...linked.rows[0],url:`/api/media/${media.rows[0].id}`};});if(!image){await unlink(absolute);return NextResponse.json({error:"Property not found."},{status:404});}return NextResponse.json({image},{status:201});}catch(error){await unlink(absolute).catch(()=>undefined);if((error as{code?:string}).code==="IMAGE_LIMIT")return NextResponse.json({error:"A property can have at most 30 images."},{status:409});return apiError(error);}
}
