import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import NotificationsAdmin from "./NotificationsAdmin";

export default async function AdminNotificationsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const profile = await getCurrentProfile();
  if (!profile || profile.role !== "admin") redirect("/dashboard");
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <NotificationsAdmin />
    </div>
  );
}
