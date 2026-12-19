// searinks' own cart for rinks with smart booking (DaySmart). Add collects sessions here, with no
// request to the rink. Check out opens the rink's checkout page with the sessions in its URL; the
// booking helper bookmarklet, run there, adds them to the visitor's real cart, picks who's going
// and applies prepaid passes. searinks can't add them itself: browsers like Safari don't send the
// visitor's DaySmart login on requests made from another site.

import { useEffect, useState } from "preact/hooks";

import type { Event, Rink } from "@/data";
import { cartBooking } from "@/schedule";

/** Query parameter the booking helper reads its sessions from: `team-event` pairs, comma-separated. */
export const HANDOFF_PARAM = "searinks_add";

export type CartItem = {
  /** `rink/event id`, unique across rinks. */
  key: string;
  title: string;
  start: string;
  rinkName: string;
  checkout: string;
  team: string;
  event: string;
};

/**
 * Key that identifies an event in the cart.
 * @param event Event to look up.
 */
export function cartKey(event: Event): string {
  return `${event.rink}/${event.id}`;
}

/**
 * The cart entry for an event, or null when it can't be added (no smart booking, full, or a malformed link).
 * @param event Event to add.
 * @param rink The event's rink.
 */
export function cartItem(event: Event, rink: Rink): CartItem | null {
  const booking = cartBooking(event, rink);
  if (!booking) return null;
  const params = new URL(booking.add).searchParams;
  const team = params.get("team_id");
  const id = params.get("event_id");
  if (!team || !id) return null;
  return {
    key: cartKey(event),
    title: event.title,
    start: event.start,
    rinkName: rink.short_name,
    checkout: booking.checkout,
    team,
    event: id,
  };
}

/**
 * The rink's checkout page, carrying the sessions for the booking helper to add.
 * @param checkout Checkout page.
 * @param items Sessions to add; all from that checkout's rink.
 */
export function handoffUrl(checkout: string, items: CartItem[]): string {
  const url = new URL(checkout);
  url.searchParams.set(HANDOFF_PARAM, items.map((i) => `${i.team}-${i.event}`).join(","));
  return url.toString();
}

/**
 * Cart items grouped by checkout page, in the order first added.
 * @param items Items to group.
 */
export function byCheckout(items: CartItem[]): [string, CartItem[]][] {
  const groups = new Map<string, CartItem[]>();
  for (const item of items) groups.set(item.checkout, [...(groups.get(item.checkout) ?? []), item]);
  return [...groups];
}

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

/** The cart, kept in the browser so it survives reloads; sessions that have started drop out. */
export class CartStore {
  private items: CartItem[];
  private listeners = new Set<() => void>();

  /**
   * @param storage Where to keep the cart; null keeps it in memory only.
   * @param now Current time, for dropping sessions that have started.
   */
  constructor(
    private storage: Storage | null,
    now: Date = new Date(),
  ) {
    this.items = this.load().filter((i) => new Date(i.start) > now);
  }

  /** Items in the order added. */
  list(): CartItem[] {
    return this.items;
  }

  /**
   * Whether an event is in the cart.
   * @param key The event's `cartKey`.
   */
  has(key: string): boolean {
    return this.items.some((i) => i.key === key);
  }

  /**
   * Add an item, or remove it if it's already in.
   * @param item Item to toggle.
   */
  toggle(item: CartItem): void {
    this.set(this.has(item.key) ? this.items.filter((i) => i.key !== item.key) : [...this.items, item]);
  }

  /**
   * Remove items.
   * @param keys Keys to remove; all items when omitted.
   */
  remove(keys?: string[]): void {
    this.set(keys ? this.items.filter((i) => !keys.includes(i.key)) : []);
  }

  /**
   * Call a function whenever the cart changes.
   * @param listener Function to call.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private load(): CartItem[] {
    try {
      const parsed: unknown = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? "[]");
      return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
    } catch {
      return [];
    }
  }

  private set(items: CartItem[]): void {
    this.items = items;
    try {
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Private browsing or storage turned off: the cart lasts until the page closes.
    }
    this.listeners.forEach((l) => l());
  }
}

const STORAGE_KEY = "searinks-cart";

/** Local storage when the browser allows it. */
function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The page's one cart. */
export const cart = new CartStore(browserStorage());

/** The cart, re-rendering the caller when it changes. */
export function useCart(): CartStore {
  const [, setVersion] = useState(0);
  useEffect(() => cart.subscribe(() => setVersion((v) => v + 1)), []);
  return cart;
}
