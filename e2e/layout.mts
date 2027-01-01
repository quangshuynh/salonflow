import { expect, type Page } from "@playwright/test";

import { settled } from "./settled.mjs";

/**
 * What goes wrong when something gets less room than it was drawn for: the
 * page slides sideways, one control lies on another, or text loses its end.
 * With a dialog open, only the dialog is looked at.
 */
export async function expectToFit(page: Page) {
  await settled(page);
  const problems = await page.evaluate(() => {
    const found = new Set<string>();
    const page = document.documentElement;
    if (page.scrollWidth > page.clientWidth) {
      found.add(`the page is ${page.scrollWidth - page.clientWidth}px too wide`);
    }

    const name = (element: HTMLElement) => {
      const text = element.getAttribute("aria-label") ?? element.innerText;
      return `"${text.trim().replace(/\s+/g, " ").slice(0, 40)}" (${element.tagName.toLowerCase()})`;
    };
    const scope = document.querySelector("[role=dialog]") ?? document.body;
    const shown = [...scope.querySelectorAll<HTMLElement>("*")].filter(
      (element) =>
        element.checkVisibility({ visibilityProperty: true }) &&
        !element.closest(".sr-only") &&
        // The calendar scrolls by itself, and its times lie under what is booked.
        !element.closest("[role=region][tabindex]")
    );

    /** What can be seen of it: a list that scrolls hides the rest of itself. */
    const seen = (element: HTMLElement) => {
      let { left, right, top, bottom } = element.getBoundingClientRect();
      for (let box = element.parentElement; box && box !== page; box = box.parentElement) {
        if (getComputedStyle(box).overflow === "visible") continue;
        const edge = box.getBoundingClientRect();
        left = Math.max(left, edge.left);
        right = Math.min(right, edge.right);
        top = Math.max(top, edge.top);
        bottom = Math.min(bottom, edge.bottom);
      }
      return { left, right, top, bottom };
    };
    const controls = shown
      .filter((element) =>
        element.matches("a[href], button, input, select, textarea, [role=switch], [role=checkbox]")
      )
      .map((element) => ({ element, box: seen(element) }));
    controls.forEach((one, index) => {
      for (const other of controls.slice(index + 1)) {
        if (one.element.contains(other.element)) continue;
        const across =
          Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left);
        const down =
          Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top);
        if (across > 1 && down > 1) {
          found.add(`${name(one.element)} and ${name(other.element)} overlap`);
        }
      }
    });

    // A date's text and icon can't be reached from here, so add up what they
    // take: the widest digits there are, and the icon if there is one.
    const pen = document.createElement("canvas").getContext("2d")!;
    const natural = (element: HTMLElement) => {
      const { cssText } = element.style;
      element.style.cssText = "width: max-content; min-width: 0; flex: none";
      const { width } = element.getBoundingClientRect();
      element.style.cssText = cssText;
      return width;
    };
    const missing = (element: HTMLInputElement) => {
      const css = getComputedStyle(element);
      pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
      const text = pen.measureText(element.type === "date" ? "00/00/0000" : "00:00 PM").width;
      const around = [css.paddingLeft, css.paddingRight, css.borderLeftWidth, css.borderRightWidth]
        .map(parseFloat)
        .reduce((sum, width) => sum + width);
      const wide = natural(element);
      const plain = document.createElement("style");
      plain.textContent = "::-webkit-calendar-picker-indicator { display: none !important }";
      document.head.append(plain);
      const icon = wide - natural(element);
      plain.remove();
      return text + around + icon - element.getBoundingClientRect().width;
    };

    for (const element of shown) {
      if (element.matches("input[type=date], input[type=time]")) {
        const short = missing(element as HTMLInputElement);
        if (short > 1) found.add(`${name(element)} is ${Math.ceil(short)}px too narrow`);
      } else if (
        getComputedStyle(element).textOverflow === "ellipsis" &&
        element.scrollWidth > element.clientWidth &&
        // An address can be longer than any column. Its own page has all of it.
        !element.innerText.includes("@")
      ) {
        found.add(`${name(element)} is cut off`);
      }
    }
    return [...found];
  });
  expect(problems).toEqual([]);
}
