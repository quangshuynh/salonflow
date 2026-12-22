import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { OnboardingForm } from "@/components/auth/onboarding-form";
import { getSignedIn } from "@/features/auth/session";
import { getSupabaseEnv } from "@/lib/db/env";
import { createClient } from "@/lib/db/server";

export const metadata: Metadata = { title: "Set up your salon" };

export default async function OnboardingPage() {
  if (!getSupabaseEnv()) redirect("/dashboard");

  const supabase = await createClient();
  const user = await getSignedIn(supabase);
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw error;
  if (profile) redirect("/dashboard");

  // What they typed when they signed up, before confirming their address.
  const typed = (key: string) => {
    const value: unknown = user.user_metadata?.[key];
    return typeof value === "string" ? value : "";
  };
  return (
    <OnboardingForm
      email={user.email ?? ""}
      defaultValues={{ fullName: typed("full_name"), businessName: typed("business_name") }}
    />
  );
}
