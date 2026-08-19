import { NextResponse } from "next/server";
import { z } from "zod";
import type { PoolClient } from "pg";
import { apiError, requireAdmin } from "@/lib/api";
import { withTransaction } from "@/lib/db";
import { writeAudit } from "@/lib/audit";

const schema = z.object({ fileName:z.string().min(1).max(255), fileType:z.enum(["CSV","XLSX"]), rows:z.array(z.object({ action:z.enum(["CREATE","UPDATE","SKIP"]), conflict:z.object({property_id:z.string().uuid(),unit_id:z.string().uuid()}).nullable(), data:z.record(z.string(),z.unknown()) })).max(1000) });
const value=(v:unknown)=>String(v??"").trim();
const addressKey=(d:Record<string,unknown>)=>["street_address","city","province_code","postal_code"].map(k=>value(d[k]).toUpperCase().replace(/\s+/g,"")).join("|");

async function findOrCreateProperty(client:PoolClient,d:Record<string,unknown>,cache:Map<string,string>){
  const key=addressKey(d);
  if(cache.has(key))return cache.get(key)!;
  const existing=await client.query<{id:string}>(`SELECT id FROM properties WHERE upper(regexp_replace(street_address,'\\s+','','g'))=$1 AND upper(city)=$2 AND upper(province_code)=$3 AND upper(regexp_replace(postal_code,'\\s+','','g'))=$4 AND archived_at IS NULL LIMIT 1`,[value(d.street_address).toUpperCase().replace(/\s+/g,""),value(d.city).toUpperCase(),value(d.province_code).toUpperCase(),value(d.postal_code).toUpperCase().replace(/\s+/g,"")]);
  if(existing.rows[0]){cache.set(key,existing.rows[0].id);return existing.rows[0].id;}
  const created=await client.query<{id:string}>(`INSERT INTO properties(name,property_type,street_address,city,province_code,postal_code) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[value(d.property_name),value(d.property_type),value(d.street_address),value(d.city),value(d.province_code).toUpperCase(),value(d.postal_code).toUpperCase()]);
  cache.set(key,created.rows[0].id);return created.rows[0].id;
}

async function assignAgent(client:PoolClient,unitId:string,d:Record<string,unknown>,userId:string){
  const email=value(d.agent_email).toLowerCase(),first=value(d.agent_first_name),last=value(d.agent_last_name);
  if(!email&&!first&&!last)return;
  let agent=email?await client.query<{id:string}>(`SELECT id FROM agents WHERE lower(email)=$1 AND archived_at IS NULL LIMIT 1`,[email]):await client.query<{id:string}>(`SELECT id FROM agents WHERE lower(first_name)=lower($1) AND lower(last_name)=lower($2) AND archived_at IS NULL LIMIT 1`,[first,last]);
  if(!agent.rows[0])agent=await client.query<{id:string}>(`INSERT INTO agents(first_name,last_name,email) VALUES($1,$2,$3) RETURNING id`,[first||"Imported",last||"Agent",email||null]);
  await client.query(`UPDATE unit_agent_assignments SET assigned_until=current_date WHERE unit_id=$1 AND assigned_until IS NULL AND archived_at IS NULL`,[unitId]);
  await client.query(`INSERT INTO unit_agent_assignments(unit_id,agent_id,created_by) VALUES($1,$2,$3)`,[unitId,agent.rows[0].id,userId]);
}

export async function POST(request:Request){
  const auth=await requireAdmin();if(auth.error)return auth.error;
  const parsed=schema.safeParse(await request.json());if(!parsed.success)return NextResponse.json({error:"Invalid import confirmation."},{status:400});
  try{
    const result=await withTransaction(async client=>{
      const batch=await client.query<{id:string}>(`INSERT INTO import_batches(file_name,file_type,status,total_rows,created_by) VALUES($1,$2,'PREVIEWED',$3,$4) RETURNING id`,[parsed.data.fileName,parsed.data.fileType,parsed.data.rows.length,auth.session.userId]);
      const cache=new Map<string,string>();let imported=0,skipped=0,errors=0;
      for(const row of parsed.data.rows){
        if(row.action==="SKIP"){skipped++;continue;}const d=row.data;
        try{
          let unitId:string;
          if(row.action==="UPDATE"&&row.conflict){unitId=row.conflict.unit_id;await client.query(`UPDATE units SET bedrooms=$2,bathrooms=$3,area_sq_ft=$4,parking_spaces=$5,furnishing_status=$6,pet_policy=$7,asking_monthly_rent=$8,default_deposit=$9 WHERE id=$1`,[unitId,Number(d.bedrooms||0),Number(d.bathrooms||0),d.area_sq_ft?Number(d.area_sq_ft):null,Number(d.parking_spaces||0),value(d.furnishing_status)||"UNFURNISHED",value(d.pet_policy)||"NOT_ALLOWED",Number(d.monthly_rent),Number(d.deposit||0)]);
          }else{const propertyId=await findOrCreateProperty(client,d,cache);const unit=await client.query<{id:string}>(`INSERT INTO units(property_id,unit_number,bedrooms,bathrooms,area_sq_ft,parking_spaces,furnishing_status,pet_policy,asking_monthly_rent,default_deposit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,[propertyId,value(d.unit_number),Number(d.bedrooms||0),Number(d.bathrooms||0),d.area_sq_ft?Number(d.area_sq_ft):null,Number(d.parking_spaces||0),value(d.furnishing_status)||"UNFURNISHED",value(d.pet_policy)||"NOT_ALLOWED",Number(d.monthly_rent),Number(d.deposit||0)]);unitId=unit.rows[0].id;}
          await assignAgent(client,unitId,d,auth.session.userId);imported++;
        }catch{errors++;}
      }
      await client.query(`UPDATE import_batches SET status='COMPLETED',imported_rows=$2,skipped_rows=$3,error_rows=$4,completed_at=now() WHERE id=$1`,[batch.rows[0].id,imported,skipped,errors]);
      await writeAudit(client,{userId:auth.session.userId,action:"IMPORT",entityType:"IMPORT_BATCH",entityId:batch.rows[0].id,after:{imported,skipped,errors}});
      return{batchId:batch.rows[0].id,imported,skipped,errors};
    });
    return NextResponse.json(result);
  }catch(error){return apiError(error);}
}
