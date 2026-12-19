import { describe, expect, it } from "vitest";

import { CHOOSE_URL, HELPER_HREF, runHelper, userscript } from "@/bookmarklet";

describe("HELPER_HREF", () => {
  it("is a javascript: link whose code parses on its own", () => {
    // GIVEN: the helper link
    expect(HELPER_HREF.startsWith("javascript:")).toBe(true);
    const code = decodeURIComponent(HELPER_HREF.slice("javascript:".length));

    // THEN: the code compiles without anything from this module in scope
    expect(() => new Function(code)).not.toThrow();
  });
});

describe("userscript", () => {
  it("runs the helper automatically on DaySmart's member pages", () => {
    // WHEN: the userscript is built
    const script = userscript();

    // THEN: it has a header matching DaySmart that runs before the app starts
    expect(script).toMatch(/^\/\/ ==UserScript==/);
    expect(script).toContain("// @match        https://apps.daysmartrecreation.com/dash/x/*");
    expect(script).toContain("// @run-at       document-start");
    // AND: it runs in the extension's sandbox, since DaySmart's CSP blocks scripts injected into the page
    expect(script).not.toContain("@grant        none");
    expect(script).toContain("// @inject-into  content");

    // AND: its code compiles on its own and calls the helper in automatic mode
    const code = script.split("// ==/UserScript==")[1];
    expect(() => new Function(code)).not.toThrow();
    expect(code.trim().endsWith(")(true);")).toBe(true);
  });
});

describe("CHOOSE_URL", () => {
  it("opens Kraken's checkout asking the helper to choose who's going", () => {
    // THEN: it targets Kraken's checkout with the ask flag the helper reads
    const url = new URL(CHOOSE_URL);
    expect(url.origin + url.pathname).toBe("https://apps.daysmartrecreation.com/dash/x/kraken/checkout");
    expect(url.searchParams.has("searinks_ask")).toBe(true);
    expect(runHelper.toString()).toContain('"searinks_ask"');
  });
});
