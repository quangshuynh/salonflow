import { z } from "zod";

import {
  nameSchema,
  optionalEmailSchema,
  optionalPhoneSchema,
} from "@/lib/validations/contact";

/** Somebody in the salon's records. Who walks in may give nothing but a name. */
export const customerSchema = z.object({
  name: nameSchema("Enter a name"),
  email: optionalEmailSchema,
  phone: optionalPhoneSchema,
});

export type CustomerFormValues = z.infer<typeof customerSchema>;
