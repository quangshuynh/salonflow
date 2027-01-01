"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { searchCustomers } from "@/features/customers/queries";
import { getBusinessId } from "@/lib/db/context";
import { getSupabaseEnv } from "@/lib/db/env";
import { customerColumns } from "@/lib/db/mappers";
import { createClient } from "@/lib/db/server";
import { logFailure } from "@/lib/log";
import {
  customerSchema,
  type CustomerFormValues,
} from "@/lib/validations/customer";
import type { Customer } from "@/types";

export type ActionResult = { error?: string };

/**
 * RLS does not raise on rows the caller cannot see — it removes them from the
 * statement's scope, so a cross-tenant update or delete reports success while
 * changing nothing. Every mutation therefore returns the affected row and
 * treats an empty result as a miss, which is what the caller actually needs
 * to know. The tenant boundary itself is enforced in PostgreSQL, not here.
 */
const NOT_FOUND = "That customer no longer exists, or isn't yours to change.";
/** Database errors name tables and policies, so they stay in the server's log. */
const SAVE_FAILED = "Couldn't save this customer. Try again.";
const DEMO =
  "Demo mode: changes to customer records aren't saved. Bookings are, so try one of those.";

export async function createCustomer(
  values: CustomerFormValues
): Promise<ActionResult> {
  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return { error: "Check the form for errors." };
  if (!getSupabaseEnv()) return { error: DEMO };

  try {
    const supabase = await createClient();
    const { error } = await supabase
      .from("customers")
      .insert({ business_id: await getBusinessId(), ...customerColumns(parsed.data) });
    if (error) throw error;
  } catch (error) {
    logFailure("customers", "insert", error);
    return { error: SAVE_FAILED };
  }

  revalidatePath("/customers");
  return {};
}

export async function updateCustomer(
  id: string,
  values: CustomerFormValues
): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid customer." };
  const parsed = customerSchema.safeParse(values);
  if (!parsed.success) return { error: "Check the form for errors." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("customers")
    .update(customerColumns(parsed.data))
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("customers", "update", error);
    return { error: SAVE_FAILED };
  }
  if (!data) return { error: NOT_FOUND };

  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  return {};
}

export async function deleteCustomer(id: string): Promise<ActionResult> {
  if (!getSupabaseEnv()) return { error: DEMO };
  if (!z.uuid().safeParse(id).success) return { error: "Invalid customer." };

  const supabase = await createClient();
  // Cascades: the customer's appointments are deleted with them. Migration
  // 0003 scopes that cascade to the owning business.
  const { data, error } = await supabase
    .from("customers")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logFailure("customers", "delete", error);
    return { error: "Couldn't delete this customer. Try again." };
  }
  if (!data) return { error: NOT_FOUND };

  revalidatePath("/customers");
  revalidatePath("/appointments");
  revalidatePath("/calendar");
  revalidatePath("/dashboard");
  redirect("/customers");
}

/** Enough about a customer to tell them from another. */
export type CustomerMatch = Pick<Customer, "id" | "name" | "email" | "phone">;

/** A few customers whose name, email or phone number contains some text. */
export async function findCustomers(
  text: string
): Promise<{ customers?: CustomerMatch[]; error?: string }> {
  try {
    const { customers } = await searchCustomers({ text: String(text).slice(0, 100), pageSize: 8 });
    return {
      customers: customers.map(({ id, name, email, phone }) => ({ id, name, email, phone })),
    };
  } catch (error) {
    logFailure("customers", "search", error);
    return { error: "Couldn't search customers. Try again." };
  }
}
