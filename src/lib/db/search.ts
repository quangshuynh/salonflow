/** Searching by a piece of text the user typed. */

export function matchesText(text: string, values: string[]): boolean {
  const wanted = text.trim().toLowerCase();
  return !wanted || values.some((value) => value.toLowerCase().includes(wanted));
}

/**
 * A PostgREST `or` filter for rows where any column contains the text, or
 * null when there is nothing to look for.
 *
 * Commas, brackets and quotes mean something in that syntax, and % _ and \
 * in LIKE patterns, so both layers are escaped: what was typed is only ever
 * text to look for.
 */
export function anyColumnContains(columns: string[], text: string): string | null {
  const wanted = text.trim().slice(0, 100);
  if (!wanted) return null;
  const pattern = `%${wanted.replace(/[\\%_]/g, "\\$&")}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, "\\$&")}"`;
  return columns.map((column) => `${column}.ilike.${quoted}`).join(",");
}
