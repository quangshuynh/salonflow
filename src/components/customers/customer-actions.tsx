"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";

import { CustomerDialog } from "@/components/customers/customer-dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { deleteCustomer } from "@/features/customers/actions";
import type { Customer } from "@/types";

export function CustomerActions({ customer }: { customer: Customer }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
        description="This also deletes every appointment they've had, and takes what they paid out of your reports. It can't be undone."
        confirmLabel="Delete customer"
        onConfirm={() => deleteCustomer(customer.id)}
      />
    </>
  );
}
