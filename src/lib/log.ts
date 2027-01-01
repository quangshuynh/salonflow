/**
 * Server-side failure logging.
 *
 * Salons hold other people's names, addresses, and phone numbers, and logs
 * tend to be kept longer and read by more people than the database is. So a
 * failure is recorded by where it happened and its code, any personal detail
 * a message happens to quote is masked, and the fields the database uses to
 * repeat the offending row (`details`, `hint`) are left out altogether.
 */

const EMAIL = /[^\s"'(<,;:]+@[^\s"')>,;:]+/g;
/** Long unbroken strings with no dashes at UUID positions: keys and links. */
const SECRET = /\b(?![0-9a-f]{8}-[0-9a-f]{4}-)[A-Za-z0-9_-]{32,}\b/gi;
/** Seven or more digits written the way people write phone numbers. */
const PHONE = /(?<![\w-])\+?\(?\d{1,4}\)?[ .-]?\d{3}[ .-]?\d{3,4}(?:[ .-]?\d{2,4})?(?![\w:-])/g;

function mask(text: string): string {
  return text
    .replace(EMAIL, "[email]")
    .replace(SECRET, "[secret]")
    .replace(PHONE, "[phone]")
    .slice(0, 300);
}

function describe(error: unknown): { code?: string; message: string } {
  if (typeof error === "object" && error !== null) {
    const { code, name, message, digest } = error as Record<string, unknown>;
    return {
      code: [code, name, digest].find((value) => typeof value === "string") as
        | string
        | undefined,
      message: mask(typeof message === "string" ? message : "unknown error"),
    };
  }
  return { message: error === undefined ? "unknown error" : mask(String(error)) };
}

export function logFailure(scope: string, action: string, error: unknown): void {
  console.error(`[${scope}] ${action} failed`, describe(error));
}
