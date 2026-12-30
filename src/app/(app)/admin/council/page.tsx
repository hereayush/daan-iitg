import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getCachedCouncilMembers } from "@/lib/data-cache";
import { redirect } from "next/navigation";
import CouncilAdmin from "./CouncilAdmin";
export default async function AdminCouncilPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const [profile, members] = await Promise.all([
    getCurrentProfile(),
    getCachedCouncilMembers(),
  ]);
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) redirect("/dashboard");
  return <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10"><CouncilAdmin members={members} isAdmin={profile.role === "admin"} /></div>;
}
