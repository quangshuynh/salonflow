/** Where a salon's customers book. */
export function bookingPath(slug: string): string {
  return `/book/${slug}`;
}

/** Where one customer sees and changes one booking. The token is the only key. */
export function managePath(token: string): string {
  return `/booking/${token}`;
}
