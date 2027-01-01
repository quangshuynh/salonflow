"use client";

import { useTransition } from "react";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { DemoNotice } from "@/components/layout/demo-notice";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { signOut } from "@/features/auth/actions";
import { APP_NAME, getActiveNavItem } from "@/lib/constants";
import { getInitials } from "@/lib/utils";

export type HeaderUser = {
  email: string;
  name: string;
};

type SiteHeaderProps = {
  user: HeaderUser | null;
  /** Set when this is the made-up salon rather than somebody's own. */
  demo: { changed: boolean } | null;
};

export function SiteHeader({ user, demo }: SiteHeaderProps) {
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const current = getActiveNavItem(pathname);

  const avatar = (
    <Avatar className="size-8">
      <AvatarFallback aria-hidden>
        {user ? getInitials(user.name) : "SF"}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator
        orientation="vertical"
        className="mr-2 data-vertical:h-4 data-vertical:self-center"
      />
      {/* The page's own heading says the same, so this gives way first. */}
      <span className="truncate text-sm font-medium max-[22rem]:hidden">
        {current?.title ?? APP_NAME}
      </span>
      {demo && <DemoNotice changed={demo.changed} />}
      <div className="ml-auto flex items-center gap-2">
        <ThemeToggle />
        {user ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              aria-label="Account menu"
            >
              {avatar}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-auto max-w-72 min-w-48">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="wrap-anywhere">
                  <span className="block">{user.name}</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    {user.email}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => startTransition(() => signOut())}>
                  <LogOut />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          avatar
        )}
      </div>
    </header>
  );
}
