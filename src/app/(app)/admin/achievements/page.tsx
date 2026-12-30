import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getCachedAchievements } from "@/lib/data-cache";
import { redirect } from "next/navigation";
import AchievementsAdmin from "./AchievementsAdmin";

export default async function AdminAchievementsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const [profile, achievements] = await Promise.all([
    getCurrentProfile(),
    getCachedAchievements(),
  ]);
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) redirect("/dashboard");
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <AchievementsAdmin achievements={achievements} isAdmin={profile.role === "admin"} />
    </div>
  );
}
