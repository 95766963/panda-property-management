import { NextRequest, NextResponse } from "next/server";
import { apiError, requireAdmin } from "@/lib/api";
import { query } from "@/lib/db";

type AgentRow = Record<string, unknown>;
export async function GET(request: NextRequest) {
  const auth=await requireAdmin(); if(auth.error)return auth.error;
  const search=request.nextUrl.searchParams.get("search")?.trim()||"";
  try { const result=await query<AgentRow>(
    `SELECT a.id,a.first_name,a.last_name,a.email,a.phone,a.licence_number,a.notes,a.created_at,
      count(uaa.unit_id) FILTER(WHERE uaa.assigned_until IS NULL AND uaa.archived_at IS NULL) AS active_units
     FROM agents a LEFT JOIN unit_agent_assignments uaa ON uaa.agent_id=a.id
     WHERE a.archived_at IS NULL AND ($1='' OR concat(a.first_name,' ',a.last_name) ILIKE '%'||$1||'%' OR a.email ILIKE '%'||$1||'%')
     GROUP BY a.id ORDER BY a.last_name,a.first_name`,[search]);
    return NextResponse.json({agents:result.rows});
  } catch(error){return apiError(error);}
}
