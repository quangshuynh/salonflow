import type { TestProject } from "vitest/node";

import { findSalons } from "../../scripts/lib/local-stack.mjs";

export type Stack = { url: string; key: string };
export type Salon = {
  key: "harbor" | "northside" | "lumen";
  name: string;
  email: string;
  password: string;
  bookingPage: string;
  bookings: string[];
};

export default async function setup(project: TestProject) {
  const found = await findSalons();
  if (!found) throw new Error("The made-up salons can't be reached. Start them: npm run stack");
  project.provide("stack", found.stack as Stack);
  project.provide("salons", found.salons as Salon[]);
}

declare module "vitest" {
  export interface ProvidedContext {
    stack: Stack;
    salons: Salon[];
  }
}
