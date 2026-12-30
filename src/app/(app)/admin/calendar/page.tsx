import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import CalendarAdminClient from "./CalendarAdminClient";

export default async function AdminCalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const profile = await getCurrentProfile();
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) redirect("/dashboard");
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <CalendarAdminClient />
    </div>
  );
}
