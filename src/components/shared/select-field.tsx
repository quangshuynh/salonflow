"use client";

import { Fragment } from "react";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string; disabled?: boolean };
export type SelectOptions = SelectOption[] | { label: string; options: SelectOption[] }[];

type SelectFieldProps = {
  id?: string;
  options: SelectOptions;
  value: string | null | undefined;
  onChange: (value: string) => void;
  placeholder?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  className?: string;
  ref?: React.Ref<HTMLButtonElement>;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

/** A select whose options are data, optionally under headings. */
export function SelectField({
  id,
  options,
  value,
  onChange,
  placeholder,
  required,
  invalid,
  disabled,
  className,
  ref,
  onBlur,
  ...aria
}: SelectFieldProps) {
  const groups = options.map((option) =>
    "options" in option ? option : { label: "", options: [option] }
  );
  const flat = groups.flatMap((group) => group.options);

  return (
    <Select
      items={flat}
      value={value || null}
      onValueChange={(next) => next !== null && onChange(next)}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        ref={ref}
        onBlur={onBlur}
        className={cn("w-full", className)}
        aria-required={required || undefined}
        aria-invalid={invalid || undefined}
        {...aria}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {groups.map((group, index) => {
          const items = group.options.map((option) => (
            <SelectItem key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </SelectItem>
          ));
          return group.label ? (
            <SelectGroup key={group.label}>
              <SelectLabel>{group.label}</SelectLabel>
              {items}
            </SelectGroup>
          ) : (
            <Fragment key={index}>{items}</Fragment>
          );
        })}
      </SelectContent>
    </Select>
  );
}
