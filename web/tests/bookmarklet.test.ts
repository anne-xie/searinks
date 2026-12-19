import { describe, expect, it } from "vitest";

import { HELPER_HREF, userscript } from "@/bookmarklet";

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

    // AND: its code compiles on its own and calls the helper in automatic mode
    const code = script.split("// ==/UserScript==")[1];
    expect(() => new Function(code)).not.toThrow();
    expect(code.trim().endsWith(")(true);")).toBe(true);
  });
});
