/**
 * What somebody can do about each refusal of the auth service, by its code.
 * Its own wording is for developers and changes between versions.
 */
const EXPLANATIONS: Record<string, string> = {
  invalid_credentials: "That email and password don't match. Check both, or reset your password.",
  email_not_confirmed:
    "Confirm your email address first, with the link we sent when you signed up. If you can't find it, reset your password and we'll send a new one.",
  user_already_exists: "There's already an account with this email address. Sign in instead.",
  email_exists: "There's already an account with this email address. Sign in instead.",
  email_address_invalid: "We can't send email to this address. Check it for mistakes.",
  weak_password: "That password is easy to guess. Make it longer, or use a few words together.",
  same_password: "That's the password you have now. Choose a different one.",
  signup_disabled: "New accounts can't be made at the moment.",
  over_request_rate_limit: "That's a lot of tries in a row. Wait a few minutes, then try again.",
  over_email_send_rate_limit:
    "We've sent an email to this address just now. Wait a minute before asking for another.",
};

/** What the auth service answers when a link or a session is no good any more. */
const EXPIRED = new Set([
  "otp_expired",
  "reauthentication_needed",
  "session_not_found",
  "session_expired",
  "refresh_token_not_found",
  "user_not_found",
]);

type AuthFailure = { code?: string; name?: string };

export const explain = ({ code }: AuthFailure): string | undefined =>
  code === undefined ? undefined : EXPLANATIONS[code];

export const isExpired = ({ code, name }: AuthFailure): boolean =>
  name === "AuthSessionMissingError" || (code !== undefined && EXPIRED.has(code));
