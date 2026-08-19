import { getSession } from "@/lib/auth";
import { RentalsView } from "@/components/rentals-view";
import { DashboardShell } from "@/components/dashboard-shell";

export default async function RentalsPage() {
  const session = await getSession();
  return <DashboardShell active="rentals" email={session?.email}><RentalsView /></DashboardShell>;
}
