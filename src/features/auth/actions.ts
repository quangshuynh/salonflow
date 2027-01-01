"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { explain, isExpired } from "@/features/auth/messages";
import { afterSignIn, HOME } from "@/features/auth/paths";
import { getChoosingPassword } from "@/features/auth/session";
import { createClient, forgetSession } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import {
  forgotPasswordSchema,
  loginSchema,
  newPasswordSchema,
  onboardingSchema,
  signupSchema,
  type ForgotPasswordValues,
  type LoginValues,
  type NewPasswordValues,
  type OnboardingValues,
  type SignupValues,
} from "@/lib/validations/auth";

export type AuthActionResult = {
  error?: string;
  /** Signup succeeded but email confirmation is required before sign-in. */
  confirmEmail?: boolean;
};

const CHECK_FORM = "Check the form for errors.";
/** What the database raises when somebody belongs to a salon already. */
const HAS_SALON = "Profile already exists";
/**
 * Asked for another email too soon, or for more than the whole project may
 * send. Which addresses this happens to says who has an account, so nobody
 * is told; the second case has to be noticed in the log.
 */
const TOO_MANY_EMAILS = "over_email_send_rate_limit";

/**
 * A page of ours for a link in an email. Supabase only goes to addresses its
 * settings allow, so a made-up origin leads back to the real site.
 */
async function linkTo(path: string): Promise<string | undefined> {
  const origin = (await headers()).get("origin");
  return origin && URL.canParse(path, origin) ? new URL(path, origin).href : undefined;
}

export async function signIn(values: LoginValues, next?: string): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(values);
  if (!parsed.success) return { error: "Check your email and password." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    const explanation = explain(error);
    if (!explanation) logFailure("auth", "sign in", error);
    return { error: explanation ?? "Couldn't sign you in. Try again." };
  }

  // The dashboard sends anybody without a salon on to make one.
  redirect(afterSignIn(next));
}

export async function signUp(values: SignupValues): Promise<AuthActionResult> {
  const parsed = signupSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  const { email, password, fullName, businessName, timeZone } = parsed.data;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Both are filled in for them if the salon can only be made later.
      data: { full_name: fullName, business_name: businessName },
      emailRedirectTo: await linkTo("/auth/confirm"),
    },
  });
  if (error) {
    const explanation = explain(error);
    if (!explanation) logFailure("auth", "sign up", error);
    if (error.code === TOO_MANY_EMAILS) return { confirmEmail: true };
    return { error: explanation ?? "Couldn't create your account. Try again." };
  }

  // With email confirmation enabled there is no session yet; the business
  // gets created on first sign-in via the onboarding step instead.
  if (!data.session) return { confirmEmail: true };

  // The account exists now, so there is no trying this form again.
  if (!(await makeSalon({ fullName, businessName, timeZone }))) redirect("/onboarding");
  redirect(HOME);
}

export async function completeOnboarding(values: OnboardingValues): Promise<AuthActionResult> {
  const parsed = onboardingSchema.safeParse(values);
  if (!parsed.success) return { error: CHECK_FORM };
  if (!(await makeSalon(parsed.data))) return { error: "Couldn't set up your salon. Try again." };
  redirect(HOME);
}

/** Whether whoever is signed in now has a salon. */
async function makeSalon({ fullName, businessName, timeZone }: OnboardingValues): Promise<boolean> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_business_with_owner", {
    business_name: businessName,
    owner_name: fullName,
    business_timezone: timeZone,
  });
  if (!error || error.message === HAS_SALON) return true;
  logFailure("auth", "make salon", error);
  return false;
}

/** The answer is the same whether or not there is an account. */
export async function requestPasswordReset(values: ForgotPasswordValues): Promise<AuthActionResult> {
  const parsed = forgotPasswordSchema.safeParse(values);
  if (!parsed.success) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: await linkTo("/auth/confirm?for=password"),
  });
  if (!error || error.code === "user_not_found") return {};
  const explanation = explain(error);
  if (!explanation) logFailure("auth", "request password reset", error);
  if (error.code === TOO_MANY_EMAILS) return {};
  return { error: explanation ?? "Couldn't send the email. Try again." };
}

export type NewPasswordResult = {
  error?: string;
  /** The link was good, and has been used up: go on without it. */
  verified?: boolean;
  /** There's no telling whose password this is, so a new link is needed. */
  expired?: boolean;
  done?: boolean;
};

/**
 * Sets the password of whoever a link was sent to or, without one, of
 * whoever has just opened theirs here. Never the second because the first
 * didn't work out: they needn't be the same person.
 */
export async function setNewPassword({
  password,
  token,
}: NewPasswordValues & { token?: string }): Promise<NewPasswordResult> {
  const parsed = newPasswordSchema.safeParse({ password });
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const supabase = await createClient();
  if (token) {
    const { error } = await supabase.auth.verifyOtp({
      type: "recovery",
      token_hash: String(token),
    });
    if (error && isExpired(error)) return { expired: true };
    if (error) {
      logFailure("auth", "check reset link", error);
      return { error: explain(error) ?? "Couldn't change your password. Try again." };
    }
  } else if (!(await getChoosingPassword(supabase))) {
    return { expired: true };
  }

  const { error } = await supabase.auth.updateUser(parsed.data);
  if (!error) return { done: true };
  if (isExpired(error)) return { expired: true };
  const explanation = explain(error);
  if (!explanation) logFailure("auth", "change password", error);
  return {
    error: explanation ?? "Couldn't change your password. Try again.",
    ...(token && { verified: true }),
  };
}

/** On this device only: everybody at the salon shares the account. */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    logFailure("auth", "sign out", error);
    await forgetSession();
  }
  redirect("/login");
}
