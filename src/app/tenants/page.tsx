import{DashboardShell}from"@/components/dashboard-shell";import{DirectoryView}from"@/components/directory-view";import{getSession}from"@/lib/auth";
export default async function TenantsPage(){const session=await getSession();return <DashboardShell active="tenants" email={session?.email}><DirectoryView kind="tenants"/></DashboardShell>}
