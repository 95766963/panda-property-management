import { NextResponse } from "next/server";
import { readSheet } from "read-excel-file/node";
import { parse } from "csv-parse/sync";
import { apiError, requireAdmin } from "@/lib/api";
import { query } from "@/lib/db";
export const runtime="nodejs";
type Existing={property_id:string;unit_id:string};
const required=["property_name","property_type","street_address","city","province_code","postal_code","unit_number","monthly_rent"];

export async function POST(request:Request){
  const auth=await requireAdmin();if(auth.error)return auth.error;
  const form=await request.formData(),file=form.get("file");
  if(!(file instanceof File))return NextResponse.json({error:"Choose a CSV or XLSX file."},{status:400});
  if(file.size>5*1024*1024)return NextResponse.json({error:"Import files must be no larger than 5 MB."},{status:413});
  try{
    const bytes=Buffer.from(await file.arrayBuffer());let matrix:unknown[][];
    if(file.name.toLowerCase().endsWith(".csv"))matrix=parse(bytes.toString("utf8"),{skip_empty_lines:true,relax_column_count:true});
    else if(file.name.toLowerCase().endsWith(".xlsx"))matrix=await readSheet(bytes);
    else return NextResponse.json({error:"Only CSV and XLSX files are supported."},{status:415});
    if(matrix.length<2)return NextResponse.json({error:"The file has no data rows."},{status:400});
    if(matrix.length>1001)return NextResponse.json({error:"Imports are limited to 1,000 rows per batch."},{status:400});
    const headers=matrix[0].map(v=>String(v??"").trim().toLowerCase()),missing=required.filter(n=>!headers.includes(n));
    if(missing.length)return NextResponse.json({error:`Missing columns: ${missing.join(", ")}`},{status:400});
    const rows=[];
    for(let index=1;index<matrix.length;index++){
      const raw=Object.fromEntries(headers.map((header,col)=>[header,matrix[index][col]??""])),errors:string[]=[];
      for(const key of required)if(String(raw[key]).trim()==="")errors.push(`${key} is required`);
      if(raw.monthly_rent!==""&&(!Number.isFinite(Number(raw.monthly_rent))||Number(raw.monthly_rent)<0))errors.push("monthly_rent must be a positive number");
      const existing=await query<Existing>(`SELECT p.id AS property_id,u.id AS unit_id FROM properties p JOIN units u ON u.property_id=p.id WHERE p.archived_at IS NULL AND u.archived_at IS NULL AND upper(regexp_replace(p.street_address,'\\s+','','g'))=upper(regexp_replace($1,'\\s+','','g')) AND lower(u.unit_number)=lower($2) LIMIT 1`,[String(raw.street_address).trim(),String(raw.unit_number).trim()]);
      rows.push({rowNumber:index+1,data:raw,errors,conflict:existing.rows[0]||null,recommendedAction:errors.length?"SKIP":existing.rows[0]?"REVIEW":"CREATE"});
    }
    return NextResponse.json({fileName:file.name,rows,summary:{total:rows.length,valid:rows.filter(r=>!r.errors.length).length,conflicts:rows.filter(r=>r.conflict).length,errors:rows.filter(r=>r.errors.length).length}});
  }catch(error){return apiError(error);}
}
