import type { Metadata } from "next";

import { AppearanceForm } from "@/components/settings/appearance-form";
import { BusinessProfileForm } from "@/components/settings/business-profile-form";
import { CloseAccount } from "@/components/settings/close-account";
import { ClosedDays } from "@/components/settings/closed-days";
import { CustomerEmail } from "@/components/settings/customer-email";
import { DataExport } from "@/components/settings/data-export";
import { HoursForm } from "@/components/settings/hours-form";
import { OnlineBookingForm } from "@/components/settings/online-booking-form";
import { PlanSummary } from "@/components/settings/plan-summary";
import { SettingsSection } from "@/components/settings/settings-section";
import { TimeZoneForm } from "@/components/settings/time-zone-form";
import { PageHeader } from "@/components/shared/page-header";
import { emailReachesCustomers } from "@/features/notifications/provider";
import { getSampleEmails } from "@/features/notifications/queries";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { getStaff } from "@/features/staff/queries";
import { formatDate } from "@/lib/format";
import { addDays, timeZones, todayIn, zonedToInstant } from "@/lib/time";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const [settings, now, samples, team] = await Promise.all([
    getBusinessSettings(),
    getNow(),
    getSampleEmails(),
    getStaff(),
  ]);
  const { name, email, phone, address, about, timeZone, account } = settings;
  const today = todayIn(timeZone, now);
  // Closed days can be entered up to two years out; past ones are done with.
  const { hours, closures } = await getSalonSchedule(
    now,
    zonedToInstant(addDays(today, 730), 0, timeZone)
  );

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Settings" />

      <SettingsSection
        id="details"
        title="Your salon"
        description="Shown to customers on your booking page and in their confirmation."
      >
        <BusinessProfileForm defaultValues={{ name, email, phone, address, about }} />
      </SettingsSection>

      <SettingsSection
        id="time-zone"
        title="Time zone"
        description="Your calendar and your booking page both run on your salon's clock, wherever they're opened."
      >
        <TimeZoneForm key={timeZone} current={timeZone} zones={timeZones()} />
      </SettingsSection>

      <SettingsSection
        id="hours"
        title="Opening hours"
        description="When customers can come in. Anyone on your team can have hours of their own instead."
      >
        <HoursForm hours={hours} />
      </SettingsSection>

      <SettingsSection
        id="closed-days"
        title="Closed days"
        description="Holidays and any other days you're shut."
      >
        <ClosedDays closures={closures.filter(({ endsOn }) => endsOn >= today)} today={today} />
      </SettingsSection>

      <SettingsSection
        id="online-booking"
        title="Online booking"
        description="Your own page where customers pick a service, a person and a time."
      >
        <OnlineBookingForm
          defaultValues={{
            enabled: settings.onlineBookingEnabled,
            slug: settings.slug ?? "",
            brandColor: settings.brandColor,
            intervalMin: settings.bookingIntervalMin,
            minNoticeMin: settings.bookingMinNoticeMin,
            maxAdvanceDays: settings.bookingMaxAdvanceDays,
            changeNoticeMin: settings.bookingChangeNoticeMin,
            autoConfirm: settings.bookingAutoConfirm,
          }}
        />
      </SettingsSection>

      <SettingsSection
        id="customer-email"
        title="Customer email"
        description="Written for you whenever somebody books online, or their booking changes."
      >
        <CustomerEmail
          key={settings.reminderLeadMin}
          delivered={emailReachesCustomers()}
          reminderLeadMin={settings.reminderLeadMin}
          samples={samples}
        />
      </SettingsSection>

      <SettingsSection
        id="appearance"
        title="Appearance"
        description="How SalonFlow looks on this device. Nobody else sees the change."
      >
        <AppearanceForm />
      </SettingsSection>

      <SettingsSection id="plan" title="Plan" description="What your salon has with SalonFlow.">
        <PlanSummary
          plan={account.plan}
          staffLimit={account.staffLimit}
          teamSize={team.filter(({ isActive }) => isActive).length}
        />
      </SettingsSection>

      <SettingsSection
        id="records"
        title="Your records"
        description="They're yours. Take a copy whenever you like."
      >
        <DataExport />
      </SettingsSection>

      <SettingsSection
        id="close"
        title="Close your salon"
        description="For when you're leaving SalonFlow."
      >
        <CloseAccount
          salonName={name}
          lastDay={account.deleteAfter && formatDate(account.deleteAfter, timeZone)}
        />
      </SettingsSection>
    </div>
  );
}
