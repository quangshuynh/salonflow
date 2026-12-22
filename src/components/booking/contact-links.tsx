import { textLink } from "@/components/booking/text-link";
import type { SalonIdentity } from "@/features/booking/types";
import { cn } from "@/lib/utils";

/** Opens the address in whatever the device uses for maps. */
export const mapHref = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

/** Ways to reach a salon, for when doing it online isn't the answer. */
export function ContactLinks({ phone, email }: Pick<SalonIdentity, "phone" | "email">) {
  if (!phone && !email) return null;
  return (
    <span>
      {phone && (
        <a href={telHref(phone)} className={textLink}>
          {phone}
        </a>
      )}
      {phone && email && " or "}
      {email && (
        <a href={`mailto:${email}`} className={cn(textLink, "break-all")}>
          {email}
        </a>
      )}
    </span>
  );
}
