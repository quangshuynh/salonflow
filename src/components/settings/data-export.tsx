"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";

const FILES = [
  {
    file: "customers.csv",
    label: "Customers",
    hint: "Contact details, visits and what they've spent, for a spreadsheet.",
  },
  {
    file: "appointments.csv",
    label: "Appointments",
    hint: "Every one of them, past and upcoming, for a spreadsheet.",
  },
  {
    file: "everything.json",
    label: "Everything",
    hint: "Those two, your team, services, hours and settings, for moving to another system.",
  },
];

/** Asks for the file first, so that a page saying what went wrong isn't saved as one. */
async function download(file: string): Promise<void> {
  const response = await fetch(`/settings/export/${file}`, { cache: "no-store" });
  const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  if (!response.ok || !name) throw new Error(`export answered ${response.status}`);

  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function DataExport() {
  const [preparing, setPreparing] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string } | null>(null);

  async function save(file: string) {
    setPreparing(file);
    setError(null);
    try {
      await download(file);
    } catch {
      setError({
        message:
          "Couldn't prepare that file. Try again, or reload the page if you've been away a while.",
      });
    }
    setPreparing(null);
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="divide-y rounded-lg border">
        {FILES.map(({ file, label, hint }) => (
          <li key={file} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{label}</p>
              <p className="text-pretty text-muted-foreground">{hint}</p>
            </div>
            <Button
              variant="outline"
              disabled={preparing !== null}
              onClick={() => save(file)}
            >
              <Download data-icon="inline-start" />
              {preparing === file ? "Preparing…" : "Download"}
              <span className="sr-only"> {label.toLowerCase()}</span>
            </Button>
          </li>
        ))}
      </ul>
      <FormError error={error} />
      <p className="text-sm text-pretty text-muted-foreground">
        These files hold your customers&apos; personal details. Keep them somewhere safe, and delete
        them when you&apos;re done.
      </p>
    </div>
  );
}
