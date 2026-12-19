// The Kraken booking helper, run on DaySmart's checkout page: by hand as a bookmarklet, or by itself
// as a userscript. searinks can't touch the visitor's DaySmart cart itself (Safari and Firefox don't
// send their DaySmart login on requests from another site), so checkout on searinks opens this page
// with the sessions in the URL (`searinks_add=team-event,...`, see cart.ts). The helper adds those
// that aren't in the cart yet, assigns every unassigned drop-in to someone picked from the account's
// family (remembered if the visitor asks),
// applies a prepaid pass to each item that has one, and reloads checkout so it shows the result.
//
// `runHelper` becomes the bookmark's and userscript's source text, so it must not use anything
// outside itself.

// Provided by userscript managers, when granted; undefined in the bookmarklet.
declare const GM_xmlhttpRequest: unknown;
declare const unsafeWindow: unknown;

/**
 * Runs on apps.daysmartrecreation.com; self-contained so it survives being stringified.
 *
 * `auto` is the userscript, which runs on every DaySmart page load: it stays quiet unless searinks
 * handed sessions over, and waits for the visitor to log in rather than asking them to.
 */
export async function runHelper(auto = false): Promise<void> {
  const base = `${location.origin}/dash/index.php?Action=`;
  // The userscript runs in the extension's sandbox, because DaySmart's Content-Security-Policy blocks
  // scripts injected into the page. In Firefox, the sandbox's own fetch reads as logged out to DaySmart,
  // so try, in order: the extension's GM_xmlhttpRequest, which sends the browser's DaySmart cookies; the
  // page's own XMLHttpRequest via unsafeWindow, polled rather than given callbacks, since the page may not
  // call into the sandbox; content.fetch; and plain fetch. getCart keeps the first that DaySmart answers
  // as logged in. The bookmarklet runs in the page and has only fetch. GM_xmlhttpRequest and unsafeWindow
  // are variables the userscript manager provides, hence the typeof checks.
  type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
  type GmRequest = (details: {
    method: string;
    url: string;
    headers: Record<string, string>;
    data?: string;
    anonymous?: boolean;
    onload: (r: { status: number; responseText: string }) => void;
    onerror: (e: unknown) => void;
  }) => void;
  const fetchers: [string, Fetch][] = [];
  const absolute = (input: string): string =>
    new URL(input, location.href).toString();
  const gm: GmRequest | undefined =
    typeof GM_xmlhttpRequest === "function"
      ? (GM_xmlhttpRequest as GmRequest)
      : undefined;
  if (gm) {
    fetchers.push([
      "GM_xmlhttpRequest",
      (input, init = {}) =>
        new Promise((done, fail) =>
          gm({
            method: String(init.method ?? "GET"),
            url: absolute(input),
            headers: (init.headers ?? {}) as Record<string, string>,
            data: typeof init.body === "string" ? init.body : undefined,
            anonymous: false,
            onload: (r) =>
              done(new Response(r.responseText, { status: r.status || 200 })),
            onerror: () => fail(new Error("GM_xmlhttpRequest failed")),
          }),
        ),
    ]);
  }
  const pageWindow: { XMLHttpRequest?: typeof XMLHttpRequest } | undefined =
    typeof unsafeWindow === "object" &&
    unsafeWindow &&
    unsafeWindow !== (globalThis as unknown)
      ? (unsafeWindow as { XMLHttpRequest?: typeof XMLHttpRequest })
      : undefined;
  if (pageWindow?.XMLHttpRequest) {
    const PageXHR = pageWindow.XMLHttpRequest;
    fetchers.push([
      "page XHR",
      async (input, init = {}) => {
        const x = new PageXHR();
        x.open(String(init.method ?? "GET"), absolute(input));
        for (const [k, v] of Object.entries(
          (init.headers ?? {}) as Record<string, string>,
        ))
          x.setRequestHeader(k, v);
        x.send(typeof init.body === "string" ? init.body : null);
        for (let waited = 0; x.readyState !== 4; waited += 50) {
          if (waited > 30000) throw new Error("page XHR timed out");
          await new Promise((tick) => setTimeout(tick, 50));
        }
        if (!x.status) throw new Error("page XHR failed");
        return new Response(String(x.responseText), { status: x.status });
      },
    ]);
  }
  const page = (globalThis as { content?: { fetch?: typeof fetch } }).content;
  const clone = (globalThis as { cloneInto?: <T>(o: T, scope: object) => T })
    .cloneInto;
  if (page?.fetch) {
    const viaPage = page.fetch;
    fetchers.push([
      "page",
      (input, init) => viaPage(input, init && clone ? clone(init, page) : init),
    ]);
  }
  fetchers.push(["fetch", (input, init) => fetch(input, init)]);
  let pageFetch: Fetch = fetchers[0][1];
  const company = "kraken";
  const chosenKey = "searinks-participant";
  // Where the first version kept a bare customer ID.
  const oldKey = "searinks-default-participant";
  const pendingKey = "searinks-pending";
  const param = "searinks_add";
  // Asks who's going even if someone is remembered (see CHOOSE_URL).
  const askParam = "searinks_ask";
  // DaySmart's app sends its login token, kept in the dashx_user cookie, with every request, cart ones
  // included; early in a page load the session cookie alone still reads as logged out. Read it each time,
  // since logging in sets it.
  const token = (): string | null => {
    const cookie = document.cookie
      .split("; ")
      .find((c) => c.startsWith("dashx_user="));
    return cookie
      ? decodeURIComponent(cookie.slice("dashx_user=".length))
      : null;
  };
  const headers = (
    extra: Record<string, string> = {},
  ): Record<string, string> => {
    const t = token();
    return {
      "X-Requested-With": "XMLHttpRequest",
      ...(t ? { Authorization: `Bearer ${t}` } : {}),
      ...extra,
    };
  };
  const checkout = `/dash/x/${company}/checkout`;
  if (location.hostname !== "apps.daysmartrecreation.com") {
    alert("Open your DaySmart cart first, then tap this bookmark.");
    return;
  }

  // Keep sessions handed over from searinks for this tab, so they survive logging in first.
  const url = new URL(location.href);
  const handed = url.searchParams.get(param);
  const ask = url.searchParams.has(askParam);
  if (handed !== null) sessionStorage.setItem(pendingKey, handed);
  if (handed !== null || ask) {
    url.searchParams.delete(param);
    url.searchParams.delete(askParam);
    history.replaceState(history.state, "", url.toString());
  }
  const pending = (sessionStorage.getItem(pendingKey) ?? "")
    .split(",")
    .map((pair) => pair.split("-"))
    .filter(
      (pair) => pair.length === 2 && pair.every((id) => /^\d+$/.test(id)),
    );
  if (auto && !pending.length && !ask) return;

  // A banner, so the page isn't silently blank while the helper works.
  const banner = document.createElement("div");
  banner.style.cssText =
    "position:fixed;z-index:2147483647;left:12px;right:12px;bottom:12px;padding:12px 16px;border-radius:12px;" +
    "background:#0b3954;color:#fff;font:600 15px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)";
  const say = (text: string): void => {
    banner.textContent = `searinks: ${text}`;
    if (!banner.isConnected)
      (document.body ?? document.documentElement).append(banner);
  };
  say("checking your DaySmart cart…");

  type Resource = {
    id: string;
    type: string;
    attributes: Record<string, any>;
    relationships?: Record<string, any>;
  };
  type Cart = {
    data?: { relationships?: { customer?: { data?: { id: string } } } };
    included?: Resource[];
  };
  let logged = false;
  const getCart = async (): Promise<Cart> => {
    let last: Cart = {};
    const seen: string[] = [];
    for (const [name, f] of fetchers) {
      try {
        const r = await f(`${base}Cart/getCart&company=${company}`, {
          credentials: "include",
          cache: "no-store",
          headers: headers(),
        });
        const c = (await r.json()) as Cart;
        last = c;
        seen.push(
          `${name}: ${r.status} customer ${c.data?.relationships?.customer?.data?.id}`,
        );
        if (account(c)) {
          pageFetch = f;
          return c;
        }
      } catch (e) {
        seen.push(`${name}: ${e}`);
      }
    }
    if (!logged) {
      // Once per page, so a stuck login can be diagnosed from the console.
      logged = true;
      console.info(
        `searinks: DaySmart reads as logged out. token: ${Boolean(token())}; tried: ${seen.join("; ")}`,
      );
    }
    return last;
  };
  const post = (action: string, body: unknown): Promise<Response> =>
    pageFetch(base + action, {
      method: "POST",
      credentials: "include",
      headers: headers({ "Content-Type": "application/json" }),
      body: JSON.stringify(body),
    });
  const dropIns = (cart: Cart): Resource[] =>
    (cart.included ?? []).filter(
      (i) => i.type === "cart-item" && i.attributes.event_id,
    );

  // Who's logged in: the customer in the login token's `sub`, as DaySmart's app reads it. The cart isn't
  // enough: an empty cart names customer "1", DaySmart's Generic Customer, even when someone is logged in.
  const tokenAccount = (): string | undefined => {
    try {
      const t = token();
      if (!t) return undefined;
      const data = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))) as {
        sub?: string | number;
        exp?: number;
      };
      if (data.exp && data.exp * 1000 < Date.now()) return undefined;
      return data.sub ? String(data.sub) : undefined;
    } catch {
      return undefined;
    }
  };
  const account = (c: Cart): string | undefined => {
    const id = c.data?.relationships?.customer?.data?.id;
    return id && id !== "1" ? id : tokenAccount();
  };
  let cart = await getCart();
  let accountId = account(cart);
  if (!accountId && auto) {
    // Logging in doesn't reload the page, so keep checking for a while.
    say("log in to DaySmart and your sessions will be added.");
    for (let i = 0; i < 300 && !accountId; i++) {
      await new Promise((done) => setTimeout(done, 3000));
      cart = await getCart();
      accountId = account(cart);
    }
  }
  if (!accountId) {
    banner.remove();
    if (!auto) alert("Log in to DaySmart first, then tap this bookmark again.");
    return;
  }
  // Who's going. A remembered choice is used without asking, except when the bookmark is tapped with
  // nothing handed over, or the page was opened from CHOOSE_URL: those are how to choose someone else.
  type Person = { id: string; name: string };
  type Choice = Person & { remember: boolean };
  const saved = ((): Choice | null => {
    try {
      const choice = JSON.parse(
        localStorage.getItem(chosenKey) ?? "null",
      ) as Choice | null;
      if (choice?.id) return choice;
    } catch {
      // Unreadable: ask again.
    }
    const old = localStorage.getItem(oldKey);
    return old ? { id: old, name: `customer ${old}`, remember: true } : null;
  })();

  // The account holder and their spouses, children and parents, as DaySmart's own app loads them: from
  // its API, with the login token it keeps in the dashx_user cookie. Empty if that doesn't work.
  const loadFamily = async (account: string): Promise<Person[]> => {
    try {
      const t = token();
      if (!t) return [];
      const r = await pageFetch(
        `https://api.daysmartrecreation.com/v1/customers/${account}?include=spouses,children,parents&company=${company}`,
        {
          cache: "no-store",
          headers: {
            Accept: "application/vnd.api+json",
            Authorization: `Bearer ${t}`,
          },
        },
      );
      if (!r.ok) return [];
      const body = (await r.json()) as {
        data?: Resource;
        included?: Resource[];
      };
      const people = new Map<string, Person>();
      for (const p of [body.data, ...(body.included ?? [])]) {
        if (
          !p ||
          !String(p.type).startsWith("customer") ||
          people.has(String(p.id))
        )
          continue;
        const a = p.attributes ?? {};
        const name =
          [a.first_name, a.last_name].filter(Boolean).join(" ") ||
          a.full_name ||
          a.name;
        people.set(String(p.id), {
          id: String(p.id),
          name: name || `customer ${p.id}`,
        });
      }
      return [...people.values()];
    } catch {
      return [];
    }
  };

  // A dialog listing the family; resolves with the person tapped, or null if cancelled.
  const pick = (
    people: Person[],
    current: string | undefined,
  ): Promise<Choice | null> =>
    new Promise((done) => {
      const el = (tag: string, css: string, text = ""): HTMLElement => {
        const e = document.createElement(tag);
        e.style.cssText = css;
        e.textContent = text;
        return e;
      };
      const overlay = el(
        "div",
        "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;" +
          "padding:16px;background:rgba(11,25,40,.55);font:15px/1.4 system-ui,sans-serif",
      );
      const box = el(
        "div",
        "width:100%;max-width:360px;max-height:90vh;overflow:auto;padding:20px;border-radius:16px;background:#fff;" +
          "color:#12284a;box-shadow:0 8px 32px rgba(0,0,0,.3)",
      );
      box.append(
        el(
          "div",
          "font-weight:700;font-size:18px;margin-bottom:12px",
          "searinks: who's going?",
        ),
      );
      const remember = document.createElement("input");
      remember.type = "checkbox";
      remember.checked = true;
      const finish = (choice: Choice | null): void => {
        overlay.remove();
        done(choice);
      };
      for (const person of people) {
        const mine = person.id === current;
        const b = el(
          "button",
          "display:block;width:100%;margin:0 0 8px;padding:12px 14px;border-radius:12px;text-align:left;" +
            "font:600 16px system-ui,sans-serif;cursor:pointer;" +
            (mine
              ? "background:#1f4fcc;color:#fff;border:0"
              : "background:#fff;color:#1f4fcc;border:1.5px solid #1f4fcc"),
          person.name,
        );
        b.onclick = () => finish({ ...person, remember: remember.checked });
        box.append(b);
      }
      const label = el(
        "label",
        "display:flex;align-items:center;gap:8px;margin:8px 0 4px;cursor:pointer",
      );
      label.append(
        remember,
        document.createTextNode("Always book for this person"),
      );
      const cancel = el(
        "button",
        "margin-top:8px;padding:6px 0;border:0;background:none;color:#56677d;font:600 14px system-ui,sans-serif",
        "Cancel",
      );
      cancel.onclick = () => finish(null);
      box.append(label, cancel);
      overlay.append(box);
      (document.body ?? document.documentElement).append(overlay);
    });

  let who: Choice | null =
    saved?.remember && !ask && (auto || pending.length) ? saved : null;
  if (!who) {
    say("loading your family…");
    const family = await loadFamily(accountId);
    if (family.length === 1) {
      who = { ...family[0], remember: true };
    } else if (family.length) {
      say("choose who's going.");
      who = await pick(family, saved?.id ?? accountId);
    } else {
      // The family didn't load: fall back to asking for an ID.
      const id = prompt(
        "searinks: who should these sessions be for? Their DaySmart customer ID:",
        saved?.id ?? accountId,
      );
      who = id ? { id, name: `customer ${id}`, remember: true } : null;
    }
    if (!who) {
      banner.remove();
      return;
    }
    localStorage.setItem(chosenKey, JSON.stringify(who));
    localStorage.removeItem(oldKey);
  }

  const report: string[] = [];
  const failures: string[] = [];

  const inCart = new Set(
    dropIns(cart).map((i) => String(i.attributes.event_id)),
  );
  const toAdd = pending.filter(([, event]) => !inCart.has(event));
  if (toAdd.length) say(`adding ${toAdd.length} session(s) to your cart…`);
  for (const [team, event] of toAdd) {
    const r = await pageFetch(
      `${base}Cart/addDropIn/&team_id=${team}&event_id=${event}&quantity=1`,
      {
        credentials: "include",
        cache: "no-store",
        headers: headers(),
      },
    );
    if (!r.ok) failures.push(`add session ${event} (${r.status})`);
  }
  if (toAdd.length)
    report.push(
      `Added ${toAdd.length - failures.length} session(s) to your cart.`,
    );
  sessionStorage.removeItem(pendingKey);
  if (toAdd.length) cart = await getCart();

  const unassigned = dropIns(cart).filter((i) => !i.attributes.customer_id);
  say("choosing who's going and applying passes…");
  for (const item of unassigned) {
    const r = await post(
      `Cart/updateDropInItem/${item.id}&company=${company}`,
      {
        customer_id: who.id,
        add_ons: [],
        custom_form_responses: {},
      },
    );
    if (!r.ok) failures.push(`assign ${item.attributes.name} (${r.status})`);
  }
  if (unassigned.length)
    report.push(`Assigned ${unassigned.length} session(s) to ${who.name}.`);

  // Which passes apply can depend on who's going, so read the cart again.
  cart = await getCart();
  type Pass = {
    id: string;
    units: number;
    customer_id: string;
    pass_type_id: string;
  };
  const passes = new Map<string, Pass>(
    (cart.included ?? [])
      .filter((i) => i.type === "pass")
      .map((p) => [
        p.id,
        {
          ...(p.attributes as Omit<Pass, "id">),
          id: p.id,
          units: Number(p.attributes.units),
        },
      ]),
  );
  let applied = 0;
  for (const item of dropIns(cart)) {
    const a = item.attributes;
    if (a.has_applied_passes || a.is_applied_pass) continue;
    const need = Number(a.quantity) || 1;
    const pass = (
      (item.relationships?.applicablePasses?.data ?? []) as { id: string }[]
    )
      .map((ref) => passes.get(ref.id))
      .find((p) => p && Number(p.units) >= need);
    if (!pass) continue;
    const r = await post("Cart/process", {
      sitcart_action: "add",
      sitcart_apply_customerpass: pass.id,
      sitcart_customer: pass.customer_id,
      sitcart_item: item.id,
      sitcart_applypass: pass.pass_type_id,
    });
    if (r.ok) {
      pass.units = Number(pass.units) - need;
      applied++;
    } else {
      failures.push(`pass on ${a.name} (${r.status})`);
    }
  }
  if (applied) report.push(`Applied a prepaid pass to ${applied} session(s).`);

  if (failures.length) report.push(`Problems: ${failures.join(", ")}`);
  if (failures.length || !auto)
    alert(report.length ? report.join("\n") : "Nothing to do.");
  say("done, loading your cart…");
  // A fresh load of checkout, so DaySmart's page reads the cart as it is now.
  location.replace(checkout);
}

/** The helper as a `javascript:` link to drag to the bookmarks bar or paste into a bookmark. */
export const HELPER_HREF = `javascript:${encodeURIComponent(`(${runHelper.toString()})()`)}`;

/** Opens Kraken's checkout and has the helper ask who's going, to change a remembered choice. */
export const CHOOSE_URL =
  "https://apps.daysmartrecreation.com/dash/x/kraken/checkout?searinks_ask=1";

/** Where the userscript is served, relative to the site root (see vite.config.ts). */
export const USERSCRIPT_FILE = "kraken-helper.user.js";

/** The helper as a userscript that runs by itself whenever searinks hands DaySmart some sessions. */
export function userscript(): string {
  return [
    "// ==UserScript==",
    "// @name         searinks Kraken helper",
    "// @description  Adds sessions from searinks to your Kraken DaySmart cart, picks who's going and applies passes.",
    "// @version      6",
    "// @match        https://apps.daysmartrecreation.com/dash/x/*",
    // Before DaySmart's app starts, so the handed-over sessions are still in the address.
    "// @run-at       document-start",
    // Not "none": any grant runs the script in the extension's sandbox rather than injecting it into the
    // page, which DaySmart's Content-Security-Policy blocks. @inject-into (Violentmonkey, Userscripts)
    // and @sandbox (Tampermonkey) ask for the same.
    "// @grant        GM_info",
    // The page's window, to make requests as the page (see runHelper).
    "// @grant        unsafeWindow",
    // Requests that carry the browser's DaySmart cookies (see runHelper).
    "// @grant        GM_xmlhttpRequest",
    "// @connect      apps.daysmartrecreation.com",
    "// @connect      api.daysmartrecreation.com",
    "// @inject-into  content",
    "// @sandbox      DOM",
    "// ==/UserScript==",
    "",
    `(${runHelper.toString()})(true);`,
    "",
  ].join("\n");
}
