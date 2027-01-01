"use client";

import { useEffect, useRef, useState, useTransition } from "react";

import { FormDialog } from "@/components/shared/form-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogFooter } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { closeAccount, keepAccount } from "@/features/account/actions";
import { attempt } from "@/lib/attempt";

/** The way out, and for thirty days the way back. */
export function CloseAccount({
  salonName,
  lastDay,
}: {
  salonName: string;
  /** From when everything can be deleted, spelled out. Null unless it's closing. */
  lastDay: string | null;
}) {
  const [asking, setAsking] = useState(false);

  // Either way the button that was pressed is gone, so carry on from here.
  const section = useRef<HTMLDivElement>(null);
  const known = useRef(lastDay);
  useEffect(() => {
    if (known.current === lastDay) return;
    known.current = lastDay;
    section.current?.focus();
  }, [lastDay]);

  return (
    <div ref={section} tabIndex={-1} className="outline-none">
      {lastDay ? (
        <KeepOpen lastDay={lastDay} />
      ) : (
        <Button variant="destructive" onClick={() => setAsking(true)}>
          Close this salon
        </Button>
      )}
      <FormDialog
        open={asking}
        onOpenChange={setAsking}
        title={`Close ${salonName}?`}
        description="Online booking stops now. Everything else works as before for 30 days, and until then you can change your mind."
      >
        <CloseForm salonName={salonName} onDone={() => setAsking(false)} />
      </FormDialog>
    </div>
  );
}

function CloseForm({ salonName, onDone }: { salonName: string; onDone: () => void }) {
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string } | null>(null);

  function close(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await attempt(closeAccount(typed));
      if (result.error) setError({ message: result.error });
      else onDone();
    });
  }

  return (
    <form onSubmit={close} aria-busy={pending}>
      <FieldGroup>
        <p className="text-sm text-pretty">
          After that, your customers, appointments, team and sign-in can all be deleted for good.
          Nobody can bring them back, so download your records first.
        </p>
        <FormField label={`Type ${salonName} to confirm`}>
          {(field) => (
            <Input
              {...field}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </FormField>
        <FormError error={error} />
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Keep it open</DialogClose>
          <Button type="submit" variant="destructive" disabled={pending || !typed.trim()}>
            {pending ? "Closing…" : "Close this salon"}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}

function KeepOpen({ lastDay }: { lastDay: string }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message: string } | null>(null);

  function keep() {
    setError(null);
    startTransition(async () => {
      const result = await attempt(keepAccount());
      if (result.error) setError({ message: result.error });
      else {
        toast.add({
          title: "Your salon stays open",
          description: "Online booking is still off. Turn it back on when you're ready.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-pretty">
        <strong className="font-medium">Your salon is closing.</strong>{" "}
        Everything in it can be deleted from {lastDay}. Until then it works as before, except that
        customers can&apos;t book online.
      </p>
      <FormError error={error} />
      <Button onClick={keep} disabled={pending}>
        {pending ? "One moment…" : "Keep my salon open"}
      </Button>
    </div>
  );
}
