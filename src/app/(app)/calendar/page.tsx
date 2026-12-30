import { getCurrentProfile, getCurrentUser } from "@/lib/supabase/server";
import { getCachedCalendarEvents } from "@/lib/data-cache";
import { redirect } from "next/navigation";
import CalendarClient from "./CalendarClient";
import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import PageIntro from "@/components/PageIntro";

export const metadata: Metadata = {
  title: "Academic Calendar",
  description: "DAAN IITG academic calendar with events, holidays, and exam schedules.",
};

export default async function CalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, calendarEvents] = await Promise.all([
    getCurrentProfile(),
    getCachedCalendarEvents(),
  ]);

  const isAdmin = profile?.role === "admin" || profile?.role === "sub_admin";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <PageIntro eyebrow="Plan the semester" title="Academic Calendar" description="Holidays, exams, events, and important dates at a glance." icon={CalendarDays} tone="sage" />
      <CalendarClient events={calendarEvents || []} isAdmin={isAdmin} />
    </div>
  );
}
