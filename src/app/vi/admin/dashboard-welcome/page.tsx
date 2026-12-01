import { redirect } from "next/navigation";

export default function ViDashboardRedirect() {
  redirect("/admin/dashboard-welcome");
}
