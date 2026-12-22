import { z } from "zod";

const buffer = z
  .number({ error: "Enter a number of minutes" })
  .int("Use whole minutes")
  .min(0, "Can't be negative")
  .max(120, "Can't be more than 2 hours");

export const serviceSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80, "Name is too long"),
  category: z.enum(["hair", "nails", "spa", "lashes", "barber"], {
    error: "Select a category",
  }),
  durationMin: z
    .number({ error: "Enter a duration in minutes" })
    .int("Duration must be a whole number of minutes")
    .min(5, "Duration must be at least 5 minutes")
    .max(480, "Duration can't exceed 8 hours"),
  price: z
    .number({ error: "Enter a price" })
    .min(0, "Price can't be negative")
    .max(10000, "Price seems too high"),
  /** Shown to customers under the name. */
  description: z.string().trim().max(500, "Keep it to 500 characters or fewer"),
  /** Kept free around each appointment, without being part of it. */
  bufferBeforeMin: buffer,
  bufferAfterMin: buffer,
  onlineBooking: z.boolean(),
  /** Everyone who performs it. */
  staffIds: z.array(z.string()).max(500),
});

export type ServiceFormValues = z.infer<typeof serviceSchema>;
