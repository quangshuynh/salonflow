import { useState } from "react";

/**
 * Something being changed before it is saved. When what is saved changes, by
 * this form or in some other way, it starts again from there. The form stays
 * as it is meanwhile, and so does whatever has focus in it.
 */
export function useDraft<T extends string | number | null>(saved: T) {
  const [seen, setSeen] = useState(saved);
  const [draft, setDraft] = useState(saved);
  if (saved !== seen) {
    setSeen(saved);
    setDraft(saved);
  }
  return [draft, setDraft] as const;
}
