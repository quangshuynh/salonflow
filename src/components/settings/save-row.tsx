import { FormError } from "@/components/shared/form-error";
import { Button } from "@/components/ui/button";

/** The end of a settings form: what went wrong, if anything, and the way to save. */
export function SaveRow({
  error,
  pending,
  changed,
}: {
  error: React.ComponentProps<typeof FormError>["error"];
  pending: boolean;
  changed: boolean;
}) {
  return (
    <div className="flex flex-col gap-3">
      <FormError error={error} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={!changed || pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        {changed && !pending && (
          <span className="text-sm text-muted-foreground">Not saved yet</span>
        )}
      </div>
    </div>
  );
}
