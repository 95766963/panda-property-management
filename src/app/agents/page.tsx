import{DashboardShell}from"@/components/dashboard-shell";import{DirectoryView}from"@/components/directory-view";import{getSession}from"@/lib/auth";
export default async function AgentsPage(){const session=await getSession();return <DashboardShell active="agents" email={session?.email}><DirectoryView kind="agents"/></DashboardShell>}
