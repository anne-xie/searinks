import { describe, expect, it } from "vitest";

import { byCheckout, type CartItem, CartStore, cartItem, HANDOFF_PARAM, handoffUrl } from "@/cart";
import type { Event, Rink } from "@/data";

const CHECKOUT = "https://shop.test/x/kraken/checkout";
const ADD = "https://shop.test/index.php?Action=Cart/addDropIn/&team_id=14359&event_id=403243&quantity=1";
const RINK = { key: "kraken", short_name: "KCI", checkout_url: CHECKOUT } as Rink;

/**
 * Build an event with sensible defaults.
 * @param overrides Fields to change.
 */
function event(overrides: Partial<Event> = {}): Event {
  return {
    id: "403243",
    title: "Aspire Freestyle",
    rink: "kraken",
    sheet: "VMFH Rink 3",
    start: "2026-12-21T07:30:00-08:00",
    end: "2026-12-21T08:00:00-08:00",
    event_type: null,
    open_slots: 30,
    capacity: 32,
    sport: null,
    drop_in: true,
    discipline: "figure",
    cart_url: ADD,
    ...overrides,
  };
}

/**
 * A cart item for an event id.
 * @param id Event id.
 * @param start Start time.
 */
function item(id: string, start = "2026-12-21T07:30:00-08:00"): CartItem {
  return cartItem(event({ id, start, cart_url: ADD.replace("403243", id) }), RINK)!;
}

/** In-memory stand-in for localStorage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v) };
}

describe("cartItem", () => {
  it("reads the DaySmart team and event from the add link", () => {
    // WHEN / THEN: an open drop-in at a smart-booking rink becomes a cart entry
    expect(cartItem(event(), RINK)).toEqual({
      key: "kraken/403243",
      title: "Aspire Freestyle",
      start: "2026-12-21T07:30:00-08:00",
      rinkName: "KCI",
      checkout: CHECKOUT,
      team: "14359",
      event: "403243",
    });
  });

  it.each<[string, Partial<Event>]>([
    ["full", { open_slots: 0 }],
    ["no add link", { cart_url: null }],
    ["add link without ids", { cart_url: "https://shop.test/index.php?Action=Cart/addDropIn/" }],
  ])("is null when %s", (_name, overrides) => {
    expect(cartItem(event(overrides), RINK)).toBeNull();
  });
});

describe("handoffUrl", () => {
  it("puts team-event pairs on the checkout page for the helper", () => {
    // WHEN: handing two sessions over
    const url = new URL(handoffUrl(CHECKOUT, [item("1"), item("2")]));

    // THEN: the checkout page is unchanged apart from the sessions
    expect(url.origin + url.pathname).toBe(CHECKOUT);
    expect(url.searchParams.get(HANDOFF_PARAM)).toBe("14359-1,14359-2");
  });
});

describe("byCheckout", () => {
  it("groups items by booking site, keeping the order added", () => {
    const other = { ...item("3"), checkout: "https://other.test/checkout" };
    expect(byCheckout([item("1"), other, item("2")])).toEqual([
      [CHECKOUT, [item("1"), item("2")]],
      ["https://other.test/checkout", [other]],
    ]);
  });
});

describe("CartStore", () => {
  const now = new Date("2026-12-21T07:00:00-08:00");

  it("toggles items and saves them", () => {
    // GIVEN: an empty cart
    const storage = memoryStorage();
    const store = new CartStore(storage, now);
    let changes = 0;
    store.subscribe(() => changes++);

    // WHEN: adding two sessions and toggling one back out
    store.toggle(item("1"));
    store.toggle(item("2"));
    store.toggle(item("1"));

    // THEN: the remaining session is in the cart and in storage, and listeners heard every change
    expect(store.list().map((i) => i.event)).toEqual(["2"]);
    expect(store.has("kraken/2")).toBe(true);
    expect(JSON.parse(storage.data["searinks-cart"]).map((i: CartItem) => i.event)).toEqual(["2"]);
    expect(changes).toBe(3);
  });

  it("restores saved items, dropping sessions that have started", () => {
    // GIVEN: a saved cart with one session already under way
    const saved = [item("1", "2026-12-21T06:30:00-08:00"), item("2")];
    const storage = memoryStorage({ "searinks-cart": JSON.stringify(saved) });

    // WHEN / THEN: only the upcoming session comes back
    expect(new CartStore(storage, now).list().map((i) => i.event)).toEqual(["2"]);
  });

  it.each([
    ["no storage", null],
    ["unreadable storage", memoryStorage({ "searinks-cart": "{not json" })],
  ])("starts empty with %s", (_name, storage) => {
    expect(new CartStore(storage, now).list()).toEqual([]);
  });

  it("removes only the items checked out", () => {
    const store = new CartStore(memoryStorage(), now);
    store.toggle(item("1"));
    store.toggle(item("2"));
    store.remove(["kraken/1"]);
    expect(store.list().map((i) => i.event)).toEqual(["2"]);
  });
});
