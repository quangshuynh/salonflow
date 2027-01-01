"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { CustomerDialog } from "@/components/customers/customer-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteCustomer } from "@/features/customers/actions";
import type { Customer } from "@/types";

export function CustomerActions({
  customer,
  toCome,
}: {
  customer: Customer;
  /** How many visits they still have ahead of them. */
  toCome: number;
}) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const alsoGone =
    toCome === 0
      ? ""
      : toCome === 1
        ? " The visit they still have coming up goes too, and they aren't told."
        : ` The ${toCome} visits they still have coming up go too, and they aren't told.`;

  return (
    <>
      <Button variant="outline" onClick={() => setEditing(true)}>
        <Pencil data-icon="inline-start" />
        Edit
      </Button>
      <Button variant="destructive" onClick={() => setDeleting(true)}>
        <Trash2 data-icon="inline-start" />
        Delete
      </Button>
      <CustomerDialog customer={customer} open={editing} onOpenChange={setEditing} />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${customer.name}?`}
        description={`This also deletes every appointment they've had, and takes what they paid out of your reports.${alsoGone} It can't be undone.`}
        confirmLabel="Delete customer"
        onConfirm={() => deleteCustomer(customer.id)}
      />
    </>
  );
}
