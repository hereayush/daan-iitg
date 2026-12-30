import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getCachedEvents } from "@/lib/data-cache";
import { redirect } from "next/navigation";
import EventsAdmin from "./EventsAdmin";

export default async function AdminEventsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const [profile, events] = await Promise.all([
    getCurrentProfile(),
    getCachedEvents(),
  ]);
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) redirect("/dashboard");
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <EventsAdmin events={events} isAdmin={profile.role === "admin"} />
    </div>
  );
}
