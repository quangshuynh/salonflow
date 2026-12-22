/**
 * For what only the server has to read. Whether it may travel without
 * encryption follows the request: a developer's own machine has none.
 */
export const privateCookie = (headers: Headers) =>
  ({
    httpOnly: true,
    sameSite: "lax",
    secure: headers.get("x-forwarded-proto")?.split(",")[0] === "https",
    path: "/",
  }) as const;
