import { z } from "zod";

import { APPOINTMENT_STATUSES } from "@/features/appointments/constants";
import { STAFF_TIME_PROBLEMS } from "@/features/scheduling/types";
import { isLocalDate } from "@/lib/time";
import { customerSchema } from "@/lib/validations/customer";

/**
 * The shape of a booking made by the salon. Whether the time has passed is
 * checked on the server, which knows what day it is where the salon is.
 */

const staffId = z
  .string({ error: "Select a staff member" })
  .min(1, "Select a staff member");
const date = z.string({ error: "Pick a date" }).refine(isLocalDate, "Pick a date");
const time = z
  .string({ error: "Pick a time" })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time");
/** Problems with the time that whoever is booking has been told about. */
const accepted = z.array(z.enum(STAFF_TIME_PROBLEMS)).optional();
const status = z.enum(APPOINTMENT_STATUSES);
/** The appointment as it was on their screen, in case it has changed since. */
const seen = z.object({
  status,
  startsAt: z.iso.datetime({ offset: true }),
  staffId: z.string().min(1),
});

export const appointmentSchema = z
  .object({
    /** Empty when the booking is for `newCustomer`. */
    customerId: z.string({ error: "Select a customer" }),
    newCustomer: customerSchema.nullish(),
    serviceId: z.string({ error: "Select a service" }).min(1, "Select a service"),
    staffId,
    date,
    time,
    note: z.string().trim().max(1000, "Keep the note to 1,000 characters or fewer").optional(),
    accepted,
  })
  .refine(({ customerId, newCustomer }) => Boolean(customerId) || newCustomer != null, {
    path: ["customerId"],
    error: "Select a customer",
    // Alongside the other fields' errors, not after they have been fixed.
    when: () => true,
  });

export type AppointmentFormValues = z.infer<typeof appointmentSchema>;

export const moveSchema = z.object({
  appointmentId: z.string().min(1),
  staffId,
  date,
  time,
  seen,
  accepted,
});

export type MoveValues = z.infer<typeof moveSchema>;

export const statusChangeSchema = z.object({
  appointmentId: z.string().min(1),
  status,
  seen,
  accepted,
});

export type StatusChange = z.infer<typeof statusChangeSchema>;

export const staffNoteSchema = z
  .string()
  .trim()
  .max(1000, "Keep the note to 1,000 characters or fewer");
