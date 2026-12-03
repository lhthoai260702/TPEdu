import { redirect } from "next/navigation";

export default function StatisticsRedirectPage() {
  redirect("/admin/classes");
}
