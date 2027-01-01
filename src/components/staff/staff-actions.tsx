"use client";

import { useState, useTransition } from "react";
import { EllipsisVertical, Pencil, Trash2, UserCheck, UserX } from "lucide-react";

import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StaffDialog } from "@/components/staff/staff-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";
import { deleteStaff, setStaffActive } from "@/features/staff/actions";
import { attempt } from "@/lib/attempt";
import type { Service, StaffMember } from "@/types";

export function StaffActions({
  member,
  performs,
  services,
}: {
  member: StaffMember;
  performs: string[];
  services: Service[];
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [dialog, setDialog] = useState<"edit" | "leave" | "delete" | null>(null);
  const { id, name, isActive } = member;
  const toggle = (which: typeof dialog) => (open: boolean) => setDialog(open ? which : null);

  function welcomeBack() {
    startTransition(async () => {
      const result = await attempt(setStaffActive(id, true));
      toast.add({ title: result.error ?? `${name} is back on the team` });
    });
  }

  return (
    <>
      <Button variant="outline" onClick={() => setDialog("edit")}>
        <Pencil data-icon="inline-start" />
        Edit
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="outline" size="icon" aria-label={`More for ${name}`} />}
        >
          <EllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {isActive ? (
            <DropdownMenuItem onClick={() => setDialog("leave")}>
              <UserX />
              No longer works here
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem disabled={pending} onClick={welcomeBack}>
              <UserCheck />
              Works here again
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <StaffDialog
        member={member}
        performs={performs}
        services={services}
        open={dialog === "edit"}
        onOpenChange={toggle("edit")}
      />
      <ConfirmDialog
        open={dialog === "leave"}
        onOpenChange={toggle("leave")}
        title={`${name} no longer works here?`}
        description="Nobody can book them any more. Their past appointments and takings stay, and so do upcoming ones, for you to move to somebody else."
        confirmLabel="Take off the team"
        onConfirm={() => setStaffActive(id, false)}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={toggle("delete")}
        title={`Delete ${name}?`}
        description="This is for somebody added by mistake. Anyone with appointments can't be deleted; mark them as no longer working here instead."
        confirmLabel="Delete"
        onConfirm={async () => {
          const result = await deleteStaff(id);
          if (!result.error) toast.add({ title: `Deleted ${name}` });
          return result;
        }}
      />
    </>
  );
}
