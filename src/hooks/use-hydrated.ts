import { useSyncExternalStore } from "react";

const never = () => () => {};

/**
 * False on the server and for the first client render, true from then on. For
 * anything only the browser knows, so that the first render still matches the
 * server's.
 */
export function useHydrated() {
  return useSyncExternalStore(
    never,
    () => true,
    () => false
  );
}
