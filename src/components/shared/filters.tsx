"use client";

import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, X } from "lucide-react";

import { SelectField, type SelectOption } from "@/components/shared/select-field";
import { Input } from "@/components/ui/input";
import { hrefWith, type SearchParams } from "@/lib/search-params";
import { cn } from "@/lib/utils";

/**
 * Controls that change what a page shows by changing its address. The server
 * does the filtering; until it answers, the old results stay in place and
 * fade, rather than being swapped for a skeleton on every keystroke.
 */

type Filters = {
  /** The parameters the page was rendered with. */
  params: SearchParams;
  pending: boolean;
  go: (href: string) => void;
};

const FiltersContext = createContext<Filters | null>(null);

export function useFilters(): Filters {
  const filters = useContext(FiltersContext);
  if (!filters) throw new Error("Filter controls need a FilterArea");
  return filters;
}

export function FilterArea({
  params,
  children,
}: {
  params: SearchParams;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const go = (href: string) => startTransition(() => router.push(href, { scroll: false }));
  return <FiltersContext value={{ params, pending, go }}>{children}</FiltersContext>;
}

/** The part of the page the filters apply to. */
export function FilterResults({ className, ...props }: React.ComponentProps<"div">) {
  const { pending } = useFilters();
  return (
    <div
      aria-busy={pending}
      className={cn("transition-opacity", pending && "opacity-50 delay-150", className)}
      {...props}
    />
  );
}

export function FilterLink({
  href,
  ...props
}: Omit<React.ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string }) {
  const { go } = useFilters();
  return (
    <Link
      {...props}
      href={href}
      scroll={false}
      onNavigate={(event) => {
        event.preventDefault();
        go(href);
      }}
    />
  );
}

/** A few choices of which exactly one applies. */
export function FilterTabs({
  name,
  label,
  value,
  options,
  initial = options[0]?.value,
}: {
  /** The parameter to set. */
  name: string;
  label: string;
  value: string;
  options: SelectOption[];
  /** What applies when the address says nothing; the first unless given. */
  initial?: string;
}) {
  const { params } = useFilters();
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map((option) => (
        <FilterLink
          key={option.value}
          href={hrefWith(pathname, params, {
            [name]: option.value === initial ? null : option.value,
          })}
          aria-current={option.value === value ? "page" : undefined}
          className={cn(
            "flex h-7 grow items-center justify-center rounded-md px-3 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
            option.value === value && "bg-background text-foreground shadow-xs dark:bg-input/60"
          )}
        >
          {option.label}
        </FilterLink>
      ))}
    </nav>
  );
}

const ANY = "any";

/** Narrows by one property, or doesn't. */
export function FilterSelect({
  name,
  label,
  anyLabel,
  value,
  options,
  className,
}: {
  name: string;
  label: string;
  /** What not narrowing is called: "Everyone", "Any status". */
  anyLabel: string;
  value: string | null;
  options: SelectOption[];
  className?: string;
}) {
  const { params, go } = useFilters();
  const pathname = usePathname();
  return (
    <SelectField
      aria-label={label}
      className={cn("w-auto min-w-36", className)}
      options={[{ value: ANY, label: anyLabel }, ...options]}
      value={value ?? ANY}
      onChange={(next) =>
        go(hrefWith(pathname, params, { [name]: next === ANY ? null : next }))
      }
    />
  );
}

const TYPING_PAUSE_MS = 250;

export function FilterSearch({
  name = "q",
  label,
  placeholder,
  className,
}: {
  name?: string;
  label: string;
  placeholder?: string;
  className?: string;
}) {
  const { params, pending, go } = useFilters();
  const pathname = usePathname();
  const applied = String(params[name] ?? "").trim();
  const [value, setValue] = useState(applied);
  const [typing, setTyping] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const input = useRef<HTMLInputElement>(null);

  // Follow the address when it changes some other way, such as going back. But
  // results for the first letters arrive while the next ones are being typed,
  // and must not take them away: what is typed counts until it has its answer.
  if (!typing && !pending && value.trim() !== applied) setValue(applied);

  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: string, pause = TYPING_PAUSE_MS) {
    setValue(next);
    setTyping(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setTyping(false);
      // Read when it runs, in case another filter changed in the meantime.
      const now = Object.fromEntries(new URLSearchParams(window.location.search));
      go(hrefWith(pathname, now, { [name]: next.trim() }));
    }, pause);
  }

  return (
    <div className={cn("relative", className)} role="search">
      <Search
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
      <Input
        ref={input}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        maxLength={100}
        autoComplete="off"
        className="pr-8 pl-8"
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && change(value, 0)}
      />
      {value && (
        <button
          type="button"
          className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          onClick={() => {
            change("", 0);
            input.current?.focus();
          }}
        >
          <X className="size-4" aria-hidden />
          <span className="sr-only">Clear search</span>
        </button>
      )}
    </div>
  );
}

/** "26 to 50 of 1,204", with a way to the pages either side. */
export function Pagination({
  page,
  pageSize,
  total,
}: {
  page: number;
  pageSize: number;
  total: number;
}) {
  const { params } = useFilters();
  const pathname = usePathname();
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;

  const from = (page - 1) * pageSize + 1;
  const count = (value: number) => value.toLocaleString("en-US");
  const linkTo = (target: number, label: string) =>
    target >= 1 && target <= pages ? (
      <FilterLink
        href={hrefWith(pathname, params, { page: target === 1 ? null : String(target) })}
        className="rounded-lg border px-3 py-1.5 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {label}
      </FilterLink>
    ) : (
      <span
        role="link"
        aria-disabled
        className="rounded-lg border px-3 py-1.5 text-sm text-muted-foreground opacity-60"
      >
        {label}
      </span>
    );

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4">
      <p className="text-sm text-muted-foreground">
        {count(from)} to {count(Math.min(page * pageSize, total))} of {count(total)}
      </p>
      <div className="flex gap-2">
        {linkTo(page - 1, "Previous")}
        {linkTo(page + 1, "Next")}
      </div>
    </nav>
  );
}
