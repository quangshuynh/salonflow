import type { Metadata } from "next";
import Link from "next/link";
import { SearchX, Users } from "lucide-react";

import { NewCustomerButton } from "@/components/customers/customer-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FilterArea,
  FilterResults,
  FilterSearch,
  Pagination,
} from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { searchCustomers } from "@/features/customers/queries";
import { getBusinessSettings } from "@/features/settings/queries";
import { countOf, formatDate, formatMoney } from "@/lib/format";
import { pageNumber, text, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const search = { text: text(params.q), page: pageNumber(params.page) };
  const [{ customers, total, pageSize }, { timeZone }] = await Promise.all([
    searchCustomers(search),
    getBusinessSettings(),
  ]);

  return (
    <FilterArea params={params}>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Customers"
          description={`${countOf(total, "customer")}${search.text ? " found" : ""}`}
        >
          <NewCustomerButton />
        </PageHeader>

        <FilterSearch
          label="Search customers"
          placeholder="Name, email or phone"
          className="max-w-sm"
        />

        <FilterResults className="flex flex-col gap-6">
          {customers.length > 0 ? (
            <>
              <div className="overflow-hidden rounded-xl border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-4">Name</TableHead>
                      <TableHead className="hidden md:table-cell">Phone</TableHead>
                      <TableHead className="hidden lg:table-cell">Last visit</TableHead>
                      <TableHead className="hidden sm:table-cell">Next visit</TableHead>
                      <TableHead className="text-right">Visits</TableHead>
                      <TableHead className="pr-4 text-right">Spent</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((customer) => (
                      // The name is a real link; its overlay makes the whole
                      // row clickable without losing keyboard access.
                      <TableRow
                        key={customer.id}
                        className="relative cursor-pointer focus-within:bg-muted/50"
                      >
                        <TableCell className="max-w-0 pl-4 max-sm:w-full sm:w-2/5">
                          <Link
                            href={`/customers/${customer.id}`}
                            className="block truncate font-medium outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-md focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
                          >
                            {customer.name}
                          </Link>
                          <span className="block truncate text-muted-foreground">
                            {customer.email}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground md:table-cell">
                          {customer.phone}
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {customer.lastVisit ? formatDate(customer.lastVisit, timeZone) : "None yet"}
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground sm:table-cell">
                          {customer.nextVisit
                            ? formatDate(customer.nextVisit, timeZone)
                            : "Not booked"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {customer.totalVisits}
                        </TableCell>
                        <TableCell className="pr-4 text-right font-medium tabular-nums">
                          {formatMoney(customer.totalSpent)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pagination page={search.page} pageSize={pageSize} total={total} />
            </>
          ) : search.text || search.page > 1 ? (
            <EmptyState
              icon={SearchX}
              title="No customers match"
              description="Try part of a name, an email address or a phone number."
            >
              <Button
                variant="outline"
                className="mt-2"
                nativeButton={false}
                render={<Link href="/customers" />}
              >
                Show everyone
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              icon={Users}
              title="No customers yet"
              description="People who book online are added by themselves. You can also add someone here."
            >
              <NewCustomerButton className="mt-2" />
            </EmptyState>
          )}
        </FilterResults>
      </div>
    </FilterArea>
  );
}
