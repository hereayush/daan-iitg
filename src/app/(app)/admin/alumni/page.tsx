import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getCachedAlumni } from "@/lib/data-cache";
import { redirect } from "next/navigation";
import AlumniUploadClient from "./AlumniUploadClient";

export default async function AdminAlumniPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const [profile, alumni] = await Promise.all([
    getCurrentProfile(),
    getCachedAlumni(),
  ]);
  if (!profile || !["admin", "sub_admin"].includes(profile.role)) redirect("/dashboard");
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <AlumniUploadClient currentCount={alumni.length} alumni={alumni} />
    </div>
  );
}
