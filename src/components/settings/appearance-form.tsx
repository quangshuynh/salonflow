"use client";

import { useTheme } from "next-themes";

import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";

const THEMES = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Same as this device" },
];

export function AppearanceForm() {
  // `theme` is undefined until after hydration, so the select shows its
  // placeholder on the server and first client render, and the two match.
  const { theme, setTheme } = useTheme();
  return (
    <FormField label="Theme">
      {(field) => (
        <SelectField
          {...field}
          className="max-w-60"
          options={THEMES}
          value={theme}
          onChange={setTheme}
          placeholder="Choose a theme"
        />
      )}
    </FormField>
  );
}
