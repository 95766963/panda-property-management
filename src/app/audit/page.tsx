import{DashboardShell}from"@/components/dashboard-shell";import{AuditView}from"@/components/audit-view";import{getSession}from"@/lib/auth";
export default async function AuditPage(){const session=await getSession();return <DashboardShell active="audit" email={session?.email}><AuditView/></DashboardShell>}
