"use client";

import { useState, useTransition } from "react";

import { badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover";
import { resetDemo } from "@/features/demo/actions";
import { cn } from "@/lib/utils";

/** Says that none of this is real, on every page and every size of screen. */
export function DemoNotice({ changed }: { changed: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function startOver() {
    startTransition(async () => {
      await resetDemo().catch(() => undefined);
      setOpen(false);
    });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(
          badgeVariants({ variant: "secondary" }),
          "h-6 cursor-pointer outline-none hover:bg-muted-foreground/20 focus-visible:ring-3 focus-visible:ring-ring/50"
        )}
      >
        Demo data
      </PopoverTrigger>
      <PopoverContent align="start">
        <PopoverTitle>This salon is made up</PopoverTitle>
        <PopoverDescription>
          Glow &amp; Co. and everyone in it are sample data. Appointments you book or change are
          kept in this browser for three days and seen by nobody else. The menu, team, customers
          and settings can&apos;t be edited here.
        </PopoverDescription>
        {changed && (
          <Button
            variant="outline"
            size="sm"
            className="self-start"
            disabled={pending}
            onClick={startOver}
          >
            {pending ? "Resetting…" : "Undo everything I changed"}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
