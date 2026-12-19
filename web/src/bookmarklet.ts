// The Kraken booking helper, run on DaySmart's checkout page: by hand as a bookmarklet, or by itself
// as a userscript. searinks can't touch the visitor's DaySmart cart itself (Safari and Firefox don't
// send their DaySmart login on requests from another site), so checkout on searinks opens this page
// with the sessions in the URL (`searinks_add=team-event,...`, see cart.ts). The helper adds those
// that aren't in the cart yet, assigns every unassigned drop-in to a saved default participant,
// applies a prepaid pass to each item that has one, and reloads checkout so it shows the result.
//
// `runHelper` becomes the bookmark's and userscript's source text, so it must not use anything
// outside itself.

/**
 * Runs on apps.daysmartrecreation.com; self-contained so it survives being stringified.
 *
 * `auto` is the userscript, which runs on every DaySmart page load: it stays quiet unless searinks
 * handed sessions over, and waits for the visitor to log in rather than asking them to.
 */
export async function runHelper(auto = false): Promise<void> {
  const base = "/dash/index.php?Action=";
  const company = "kraken";
  const key = "searinks-default-participant";
  const pendingKey = "searinks-pending";
  const param = "searinks_add";
  const xhr = { "X-Requested-With": "XMLHttpRequest" };
  const checkout = `/dash/x/${company}/checkout`;
  if (location.hostname !== "apps.daysmartrecreation.com") {
    alert("Open your DaySmart cart first, then tap this bookmark.");
    return;
  }

  // Keep sessions handed over from searinks for this tab, so they survive logging in first.
  const url = new URL(location.href);
  const handed = url.searchParams.get(param);
  if (handed !== null) {
    sessionStorage.setItem(pendingKey, handed);
    url.searchParams.delete(param);
    history.replaceState(history.state, "", url.toString());
  }
  const pending = (sessionStorage.getItem(pendingKey) ?? "")
    .split(",")
    .map((pair) => pair.split("-"))
    .filter((pair) => pair.length === 2 && pair.every((id) => /^\d+$/.test(id)));
  if (auto && !pending.length) return;

  // A banner, so the page isn't silently blank while the helper works.
  const banner = document.createElement("div");
  banner.style.cssText =
    "position:fixed;z-index:2147483647;left:12px;right:12px;bottom:12px;padding:12px 16px;border-radius:12px;" +
    "background:#0b3954;color:#fff;font:600 15px/1.4 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3)";
  const say = (text: string): void => {
    banner.textContent = `searinks: ${text}`;
    if (!banner.isConnected) (document.body ?? document.documentElement).append(banner);
  };
  say("checking your DaySmart cart…");

  type Resource = { id: string; type: string; attributes: Record<string, any>; relationships?: Record<string, any> };
  type Cart = { data?: { relationships?: { customer?: { data?: { id: string } } } }; included?: Resource[] };
  const getCart = async (): Promise<Cart> =>
    (await fetch(`${base}Cart/getCart&company=${company}`, { credentials: "include", cache: "no-store", headers: xhr })).json();
  const post = (action: string, body: unknown): Promise<Response> =>
    fetch(base + action, {
      method: "POST",
      credentials: "include",
      headers: { ...xhr, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const dropIns = (cart: Cart): Resource[] =>
    (cart.included ?? []).filter((i) => i.type === "cart-item" && i.attributes.event_id);

  // Customer "1" is DaySmart's Generic Customer: nobody is logged in.
  const account = (c: Cart): string | undefined => {
    const id = c.data?.relationships?.customer?.data?.id;
    return id && id !== "1" ? id : undefined;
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
  let who = localStorage.getItem(key);
  if (!who) {
    who = prompt("searinks: who should these sessions be for? Their DaySmart customer ID:", accountId);
    if (!who) {
      banner.remove();
      return;
    }
    localStorage.setItem(key, who);
  }

  const report: string[] = [];
  const failures: string[] = [];

  const inCart = new Set(dropIns(cart).map((i) => String(i.attributes.event_id)));
  const toAdd = pending.filter(([, event]) => !inCart.has(event));
  if (toAdd.length) say(`adding ${toAdd.length} session(s) to your cart…`);
  for (const [team, event] of toAdd) {
    const r = await fetch(`${base}Cart/addDropIn/&team_id=${team}&event_id=${event}&quantity=1`, {
      credentials: "include",
      cache: "no-store",
      headers: xhr,
    });
    if (!r.ok) failures.push(`add session ${event} (${r.status})`);
  }
  if (toAdd.length) report.push(`Added ${toAdd.length - failures.length} session(s) to your cart.`);
  sessionStorage.removeItem(pendingKey);
  if (toAdd.length) cart = await getCart();

  const unassigned = dropIns(cart).filter((i) => !i.attributes.customer_id);
  say("choosing who's going and applying passes…");
  for (const item of unassigned) {
    const r = await post(`Cart/updateDropInItem/${item.id}&company=${company}`, {
      customer_id: who,
      add_ons: [],
      custom_form_responses: {},
    });
    if (!r.ok) failures.push(`assign ${item.attributes.name} (${r.status})`);
  }
  if (unassigned.length) report.push(`Assigned ${unassigned.length} session(s) to customer ${who}.`);

  // Which passes apply can depend on who's going, so read the cart again.
  cart = await getCart();
  type Pass = { id: string; units: number; customer_id: string; pass_type_id: string };
  const passes = new Map<string, Pass>(
    (cart.included ?? [])
      .filter((i) => i.type === "pass")
      .map((p) => [p.id, { ...(p.attributes as Omit<Pass, "id">), id: p.id, units: Number(p.attributes.units) }]),
  );
  let applied = 0;
  for (const item of dropIns(cart)) {
    const a = item.attributes;
    if (a.has_applied_passes || a.is_applied_pass) continue;
    const need = Number(a.quantity) || 1;
    const pass = ((item.relationships?.applicablePasses?.data ?? []) as { id: string }[])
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
  if (failures.length || !auto) alert(report.length ? report.join("\n") : "Nothing to do.");
  say("done, loading your cart…");
  // A fresh load of checkout, so DaySmart's page reads the cart as it is now.
  location.replace(checkout);
}

/** The helper as a `javascript:` link to drag to the bookmarks bar or paste into a bookmark. */
export const HELPER_HREF = `javascript:${encodeURIComponent(`(${runHelper.toString()})()`)}`;

/** Where the userscript is served, relative to the site root (see vite.config.ts). */
export const USERSCRIPT_FILE = "kraken-helper.user.js";

/** The helper as a userscript that runs by itself whenever searinks hands DaySmart some sessions. */
export function userscript(): string {
  return [
    "// ==UserScript==",
    "// @name         searinks Kraken helper",
    "// @description  Adds sessions from searinks to your Kraken DaySmart cart, picks who's going and applies passes.",
    "// @version      1",
    "// @match        https://apps.daysmartrecreation.com/dash/x/*",
    // Before DaySmart's app starts, so the handed-over sessions are still in the address.
    "// @run-at       document-start",
    "// @grant        none",
    "// ==/UserScript==",
    "",
    `(${runHelper.toString()})(true);`,
    "",
  ].join("\n");
}
