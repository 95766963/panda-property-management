import{DashboardShell}from"@/components/dashboard-shell";import{DashboardView}from"@/components/dashboard-view";import{getSession}from"@/lib/auth";
export default async function DashboardPage(){const session=await getSession();return <DashboardShell active="dashboard" email={session?.email}><DashboardView/></DashboardShell>}
