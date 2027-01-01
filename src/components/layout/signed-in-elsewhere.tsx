"use client";

import { useEffect, useState } from "react";

import { Button, ButtonLink } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HOME } from "@/features/auth/paths";

/** Where every tab of this browser can see who is signed in. */
const KEY = "salonflow.signed-in";

function remember(user: string | null) {
  try {
    if (user) localStorage.setItem(KEY, user);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage is turned off, so tabs can't tell each other.
  }
}

/** Null for nobody, undefined for no way to know. */
function signedInNow(): string | null | undefined {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return undefined;
  }
}

/** For the page that signing out leads to. */
export function NobodySignedIn() {
  useEffect(() => remember(null), []);
  return null;
}

/**
 * Covers a page once somebody else is signed in, or nobody is.
 *
 * Tabs share a sign-in. Whoever looks after two salons and signs in to the
 * second in another tab would still see the first one's settings here, and
 * save them into the second. The database can't tell: it is their salon too.
 *
 * The page is left as it was underneath, so whoever signs in to the same
 * salon again goes on with what they were typing.
 */
export function SignedInElsewhere({ user }: { user: string }) {
  // Whose page this was when it opened. Fetching it again can change `user`.
  const [owner] = useState(user);
  const [seen, setSeen] = useState<string | null | undefined>(user);

  useEffect(() => {
    remember(owner);
    const look = () => setSeen(signedInNow());
    // Tabs that were asleep may have missed the first.
    const windowEvents = ["storage", "focus", "pageshow"];
    windowEvents.forEach((name) => window.addEventListener(name, look));
    document.addEventListener("visibilitychange", look);
    return () => {
      windowEvents.forEach((name) => window.removeEventListener(name, look));
      document.removeEventListener("visibilitychange", look);
    };
  }, [owner]);

  const now = user === owner ? seen : user;
  if (now === owner || now === undefined) return null;
  return (
    <Dialog open>
      <DialogContent showCloseButton={false} overlayClassName="bg-background">
        {now === null ? (
          <>
            <DialogHeader>
              <DialogTitle>You&apos;re signed out</DialogTitle>
              <DialogDescription>
                Somebody signed out in this browser. Sign in again, and this page is as you left it.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <ButtonLink href="/login" target="_blank">
                Sign in
                <span className="sr-only"> (opens in a new tab)</span>
              </ButtonLink>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Another salon is signed in</DialogTitle>
              <DialogDescription>
                This browser has signed in to a different salon since you opened this page, so
                nothing on it can be saved any more.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              {/* Loaded afresh, so that nothing of the other salon stays behind. */}
              <Button onClick={() => window.location.assign(HOME)}>Go to that salon</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
