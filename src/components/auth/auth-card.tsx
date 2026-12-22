"use client";

import { useEffect, useRef } from "react";
import type { LucideIcon } from "lucide-react";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** One step of signing in or up. */
export function AuthCard({
  title,
  icon: Icon,
  description,
  notice,
  answer = false,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  description: string;
  /** What just went wrong, in place of the description. */
  notice?: string;
  /**
   * Takes the place of a form that was just sent, whose button had the focus.
   * It moves to the heading, so that nobody misses what happened.
   */
  answer?: boolean;
  children: React.ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (answer) heading.current?.focus();
  }, [answer]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 ref={heading} tabIndex={-1} className="flex items-center gap-2 outline-none">
            {Icon && <Icon className="size-5 text-primary-text" aria-hidden />}
            {title}
          </h1>
        </CardTitle>
        <CardDescription className={cn("text-pretty wrap-anywhere", notice && "text-foreground")}>
          {notice ?? description}
        </CardDescription>
      </CardHeader>
      <CardContent className="mt-6">{children}</CardContent>
    </Card>
  );
}
