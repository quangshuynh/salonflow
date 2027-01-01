import type { Page } from "@playwright/test";

import { expectNoProblems } from "../axe.mjs";
import { expect, test } from "./support.mjs";

/** Getting an account, getting into it, and getting back in. */

async function signIn(page: Page, { email, password }: { email: string; password: string }) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: /account/i }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

test.describe("a new salon", () => {
  test.use({ timezoneId: "America/Halifax" });

  test("starts on its own clock, with what to do next", async ({ page, town }) => {
    const { email, password } = town.newcomer();
    await page.goto("/");
    await page.getByRole("link", { name: "Create your account" }).first().click();
    await page.getByLabel("Your name").fill("Rosa Whitfield");
    await page.getByLabel("Salon name").fill("Tide & Timber");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByLabel("Password")).toHaveAccessibleDescription(/at least 8 characters$/);

    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name: "Get ready for bookings" })).toBeVisible();

    await page.goto("/settings");
    await expect(page.getByLabel("City")).toHaveValue("America/Halifax");
  });

  test("goes on from the link in the email", async ({ page, town }) => {
    // What a project that confirms addresses does; the local one doesn't.
    const { email, password } = town.newcomer();
    const { data } = await town.operator().auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: { data: { full_name: "Rosa Whitfield", business_name: "Tide & Timber" } },
    });
    await page.goto("/login");
    await signIn(page, { email, password });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Confirm your email");

    const link = `/auth/confirm?token_hash=${data.properties!.hashed_token}`;
    await page.goto(link);
    await expect(page.getByText("Your address is confirmed")).toBeVisible();
    await signIn(page, { email, password });
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByLabel("Your name")).toHaveValue("Rosa Whitfield");
    await expect(page.getByLabel("Salon name")).toHaveValue("Tide & Timber");
    await page.getByRole("button", { name: "Set up my salon" }).click();
    await page.waitForURL("**/dashboard");

    await page.context().clearCookies();
    await page.goto(link);
    await expect(page.getByText(/already used/)).toBeVisible();
  });

  test("never belongs to whoever signed up first with somebody's address", async ({
    page,
    town,
    browser,
  }) => {
    const { email, password } = town.newcomer();
    const outsider = `${password}, guessed`;
    const { data } = await town.operator().auth.admin.generateLink({
      type: "signup",
      email,
      password: outsider,
    });

    // The service keeps the first password for an address, and says nothing.
    // So the owner's own must be refused, not taken to be the one that counts.
    await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}`);
    await signIn(page, { email, password });
    await expect(page.getByRole("main").getByRole("alert")).toContainText("reset your password");
    const theirs = await browser.newPage();
    await theirs.goto("/login");
    await signIn(theirs, { email, password: outsider });
    await expect(theirs).toHaveURL(/\/onboarding$/);

    await page.getByRole("link", { name: "Forgot it?" }).click();
    await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Email me a link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();
    await page.goto(await town.linkSentTo(email));
    await page.getByLabel("New password").fill(password);
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByRole("heading", { name: "Your password is changed" })).toBeFocused();

    // Shut out, where they were signed in already too.
    await theirs.goto("/dashboard");
    await expect(theirs).toHaveURL(/\/login/);
    await signIn(theirs, { email, password: outsider });
    await expect(theirs.getByRole("main").getByRole("alert")).toContainText("don't match");
    await theirs.close();
  });
});

test("somebody else's link doesn't change who is signed in", async ({ page, town }) => {
  const { email, password } = town.newcomer();
  const { data } = await town.operator().auth.admin.generateLink({ type: "signup", email, password });
  await town.signIn(page, "harbor");
  await page.goto(`/auth/confirm?token_hash=${data.properties!.hashed_token}`);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("link", { name: /Harbor & Vine/ })).toBeVisible();
});

test("a forgotten password is replaced from an email", async ({ page, town, browser }) => {
  const { email, password } = town.newcomer();
  await town.operator().auth.admin.createUser({ email, password, email_confirm: true });
  const elsewhere = await browser.newPage();
  await elsewhere.goto("/login");
  await signIn(elsewhere, { email, password });
  await expect(elsewhere).toHaveURL(/\/onboarding$/);

  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot it?" }).click();
  // Both pages ask for an email address: wait for the right one.
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeFocused();

  // Something that opens the link to look at it doesn't use it up.
  const link = await town.linkSentTo(email);
  await fetch(new URL(link, page.url()));

  // On a phone, say, rather than where it was asked for.
  const phone = await browser.newPage();
  await phone.goto(link);
  await phone.getByLabel("New password").fill(`${password} and more`);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(phone.getByRole("heading", { name: "Your password is changed" })).toBeFocused();
  await phone.getByRole("link", { name: "Go to your dashboard" }).click();
  await expect(phone).toHaveURL(/\/onboarding$/);

  // As it said: signed out everywhere else, and good for one time only.
  await elsewhere.goto("/dashboard");
  await expect(elsewhere).toHaveURL(/\/login/);
  await signIn(elsewhere, { email, password });
  await expect(elsewhere.getByRole("main").getByRole("alert")).toContainText("don't match");
  await expect(elsewhere.getByLabel("Email")).toHaveValue(email);

  await page.goto(link);
  await page.getByLabel("New password").fill("another one entirely");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page.getByRole("heading", { name: "This link no longer works" })).toBeFocused();
  await page.getByRole("link", { name: "Get a new link" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await Promise.all([elsewhere.close(), phone.close()]);
});

test("signing in leads back to the page somebody was on", async ({ page, town }) => {
  await page.goto("/customers?q=percy");
  await expect(page).toHaveURL(/\/login\?next=/);

  // Without a mouse, from the address straight on to the password.
  const { email, password } = town.salon("harbor");
  await page.getByLabel("Email").fill(email);
  await page.keyboard.press("Tab");
  await page.keyboard.type(password);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/customers\?q=percy$/);
  await expect(page.getByRole("link", { name: "Percy O'Neill" }).filter({ visible: true })).toBeVisible();
});

test("trouble with the sign-in service signs nobody out", async ({ page, town }) => {
  await town.signIn(page, "lumen");
  await town.trouble(page, [{ path: "/auth/v1/user", fail: true }]);
  await page.goto("/calendar");
  const problem = page.getByRole("main").getByRole("alert");
  await expect(problem).toContainText("Couldn't load this page");

  // Signing out has to work all the same: somebody else may sit down here.
  await town.trouble(page, []);
  await problem.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await town.trouble(page, [{ path: "/auth/v1/logout", fail: true }]);
  await signOut(page);
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
});

/** Tabs share who is signed in, so a page can outlast the salon it is about. */
test.describe("two tabs", () => {
  test("a page left open can't be saved into another salon", async ({ page, town }) => {
    await town.signIn(page, "harbor");
    await page.goto("/settings");
    await page.getByLabel("Name", { exact: true }).fill("Harbor & Vine, renamed");

    const other = await page.context().newPage();
    await other.goto("/dashboard");
    await signOut(other);
    await town.signIn(other, "northside");

    const cover = page.getByRole("dialog", { name: "Another salon is signed in" });
    await expect(cover).toBeVisible();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await expect(cover).toBeVisible();
    await cover.getByRole("button", { name: "Go to that salon" }).click();
    await expect(page.getByRole("link", { name: /Northside Barbers/ })).toBeVisible();
    await expect(cover).toHaveCount(0);
  });

  test("what was being typed survives signing out and in again", async ({ page, town }) => {
    await town.signIn(page, "harbor");
    await page.goto("/settings");
    const name = page.getByLabel("Name", { exact: true });
    await name.fill("Harbor & Vine, renamed");

    const other = await page.context().newPage();
    await other.goto("/dashboard");
    await signOut(other);
    const cover = page.getByRole("dialog", { name: "You're signed out" });
    await expect(cover).toBeVisible();

    const opened = page.waitForEvent("popup");
    await cover.getByRole("link", { name: /Sign in/ }).click();
    const { email, password } = town.salon("harbor");
    await signIn(await opened, { email, password });
    await expect(cover).toHaveCount(0);
    await expect(name).toHaveValue("Harbor & Vine, renamed");
  });
});

test.describe("sent before the page is ready", () => {
  test.use({ javaScriptEnabled: false });

  for (const path of ["/login", "/signup"]) {
    test(`${path} doesn't put what was typed in the address`, async ({ page }) => {
      await page.goto(path);
      await page.getByLabel("Email").fill("rosa@example.com");
      await page.getByLabel("Password").fill("not for the address bar");
      await page.getByRole("button", { name: /Sign in|Create account/ }).click();
      await expect(page.getByLabel("Password")).toHaveValue("");
      expect(page.url()).toMatch(new RegExp(`${path}$`));
    });
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme });
    for (const path of ["/", "/login", "/signup", "/forgot-password", "/new-password?token=x", "/new-password"]) {
      test(`${path} is accessible`, async ({ page }) => {
        await page.goto(path);
        await expectNoProblems(page);
      });
    }
  });
}
