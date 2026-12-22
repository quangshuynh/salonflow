import { z } from "zod";

const email = z.email("Enter a valid email address");
const newPassword = z
  .string()
  .min(8, "Use at least 8 characters")
  // The most the auth service can take into account.
  .max(72, "Use 72 characters or fewer");
const fullName = z.string().trim().min(2, "Enter your name").max(80, "Name is too long");
const businessName = z
  .string()
  .trim()
  .min(2, "Enter your salon's name")
  .max(80, "Name is too long");
/** Of the device, to start the salon on. The database ignores one it doesn't know. */
const timeZone = z.string().max(64).optional();

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export type LoginValues = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  fullName,
  businessName,
  email,
  password: newPassword,
  timeZone,
});

export type SignupValues = z.infer<typeof signupSchema>;

export const onboardingSchema = z.object({ fullName, businessName, timeZone });

export type OnboardingValues = z.infer<typeof onboardingSchema>;

export const forgotPasswordSchema = z.object({ email });

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const newPasswordSchema = z.object({ password: newPassword });

export type NewPasswordValues = z.infer<typeof newPasswordSchema>;
