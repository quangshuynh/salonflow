/** Where the owner's side starts, and what needs signing in to be seen. */
export const HOME = "/dashboard";

const PROTECTED = [
  HOME,
  "/calendar",
  "/appointments",
  "/customers",
  "/staff",
  "/services",
  "/reports",
  "/settings",
  "/onboarding",
];

const under = (pathname: string, prefix: string) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

export const needsSignIn = (pathname: string) =>
  PROTECTED.some((prefix) => under(pathname, prefix));

/** Where nobody who is signed in already has any business. */
export const isForStrangers = (pathname: string) =>
  under(pathname, "/login") || under(pathname, "/signup");

/**
 * The page to go to after signing in: the one somebody was sent away from,
 * as long as it is one of ours. It arrives in the address of the sign-in
 * page, so anybody could have written it.
 */
export function afterSignIn(next: unknown): string {
  const here = "http://here.invalid";
  if (typeof next !== "string" || !next.startsWith("/") || !URL.canParse(next, here)) return HOME;
  const { origin, pathname, search } = new URL(next, here);
  return origin === here && needsSignIn(pathname) ? `${pathname}${search}` : HOME;
}
