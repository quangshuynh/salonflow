import { z } from "zod";

import { weekSchema } from "@/lib/validations/schedule";

export const staffSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80, "Name is too long"),
  role: z.enum(["stylist", "barber", "nail-tech", "esthetician", "manager"], {
    error: "Select a role",
  }),
  onlineBooking: z.boolean(),
  /** Every service they perform. */
  serviceIds: z.array(z.string()).max(500),
});

export type StaffFormValues = z.infer<typeof staffSchema>;

export const staffScheduleSchema = z.object({
  /** Works whenever the salon is open; `hours` is then ignored. */
  followsBusinessHours: z.boolean(),
  hours: weekSchema,
  breaks: weekSchema,
});

export type StaffScheduleValues = z.infer<typeof staffScheduleSchema>;
