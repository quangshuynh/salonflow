import { redirect } from "next/navigation";

import { AppointmentDesk } from "@/components/appointments/appointment-desk";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { ClosingNotice } from "@/components/layout/closing-notice";
import { SignedInElsewhere } from "@/components/layout/signed-in-elsewhere";
import { SiteHeader, type HeaderUser } from "@/components/layout/site-header";
import { SalonClockProvider } from "@/components/shared/salon-clock";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { getBookingOptions } from "@/features/appointments/options";
import { getSignedIn } from "@/features/auth/session";
import { bookingPath } from "@/features/booking/paths";
import { getDemo } from "@/features/demo/store";
import { getBusinessSettings, getClock } from "@/features/settings/queries";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";
import { formatDate } from "@/lib/format";

/** Who is signed in; sends anyone who isn't ready to use the app elsewhere. */
async function getUser(): Promise<HeaderUser & { id: string }> {
  const supabase = await createClient();
  const user = await getSignedIn(supabase);
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", user.id)
    .maybeSingle();
  // Not knowing whether they have a salon isn't the same as their not having one.
  if (error) throw error;
  if (!profile) redirect("/onboarding");

  return {
    id: user.id,
    email: user.email ?? "",
    name: profile.full_name ?? user.email ?? "Account",
  };
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // Without Supabase credentials the app runs unauthenticated on demo data.
  const demoMode = !getSupabaseEnv();
  const user = demoMode ? null : await getUser();
  const [settings, clock, options, demo] = await Promise.all([
    getBusinessSettings(),
    getClock(),
    getBookingOptions(),
    demoMode ? getDemo() : null,
  ]);

  const { deleteAfter } = settings.account;
  return (
    <SalonClockProvider clock={clock}>
      <ToastProvider>
        <AppointmentDesk options={options}>
          <SidebarProvider>
            <a
              href="#dashboard-content"
              className="sr-only rounded-lg bg-background px-3 py-2 text-sm font-medium ring-3 ring-ring/50 focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50"
            >
              Skip to content
            </a>
            <AppSidebar
              salonName={settings.name}
              bookingHref={
                settings.onlineBookingEnabled && settings.slug ? bookingPath(settings.slug) : null
              }
            />
            {/* As narrow as its room, so that what is wide scrolls by itself. */}
            <SidebarInset className="min-w-0">
              <SiteHeader user={user} demo={demo && { changed: demo.changes !== null }} />
              {deleteAfter && <ClosingNotice lastDay={formatDate(deleteAfter, settings.timeZone)} />}
              {/* SidebarInset is already the <main> landmark; this is its target. */}
              <div id="dashboard-content" className="flex min-w-0 flex-1 flex-col p-4 lg:p-6">
                {children}
              </div>
            </SidebarInset>
          </SidebarProvider>
        </AppointmentDesk>
        {user && <SignedInElsewhere user={user.id} />}
      </ToastProvider>
    </SalonClockProvider>
  );
}
