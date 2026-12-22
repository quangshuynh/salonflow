"use client";

import { useTheme } from "next-themes";

import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { useHydrated } from "@/hooks/use-hydrated";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Same as this device" },
];

export function AppearanceForm() {
  const { theme, setTheme } = useTheme();
  // The choice is kept in this browser, so the server can't render it.
  const hydrated = useHydrated();
  return (
    <FormField label="Theme">
      {(field) => (
        <SelectField
          {...field}
          className="max-w-60"
          options={THEMES}
          value={hydrated ? theme : null}
          onChange={setTheme}
          placeholder="Choose a theme"
        />
      )}
    </FormField>
  );
}
