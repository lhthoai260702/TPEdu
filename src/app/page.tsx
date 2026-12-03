import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "admin" || user.role === "superadmin") {
    redirect("/admin/users");
  }
  if (user.role === "teacher") {
    redirect("/admin/dashboard-welcome");
  }
  redirect("/student");
}
