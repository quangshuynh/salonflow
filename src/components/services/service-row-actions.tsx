"use client";

import { useState, useTransition } from "react";
import { EllipsisVertical, Eye, EyeOff, Pencil, Trash2 } from "lucide-react";

import { ServiceDialog } from "@/components/services/service-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";
import { deleteService, setServiceActive } from "@/features/services/actions";
import { attempt } from "@/lib/attempt";
import type { Service, StaffMember } from "@/types";

export function ServiceRowActions({
  service,
  performedBy,
  team,
}: {
  service: Service;
  performedBy: string[];
  team: StaffMember[];
}) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { id, name, isActive } = service;

  function toggleOffered() {
    startTransition(async () => {
      const result = await attempt(setServiceActive(id, !isActive));
      toast.add({
        title:
          result.error ?? (isActive ? `Took ${name} off the menu` : `Put ${name} back on the menu`),
      });
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="icon" aria-label={`Actions for ${name}`} />
          }
        >
          <EllipsisVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => setEditing(true)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onClick={toggleOffered}>
            {isActive ? <EyeOff /> : <Eye />}
            {isActive ? "Take off the menu" : "Put back on the menu"}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(true)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ServiceDialog
        service={service}
        performedBy={performedBy}
        team={team}
        open={editing}
        onOpenChange={setEditing}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${name}?`}
        description="This is for something added by mistake. A service that has been booked can't be deleted; take it off the menu instead."
        confirmLabel="Delete service"
        onConfirm={async () => {
          const result = await deleteService(id);
          if (!result.error) toast.add({ title: `Deleted ${name}` });
          return result;
        }}
      />
    </>
  );
}
