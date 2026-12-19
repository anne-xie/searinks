import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { byCheckout, type CartItem, handoffUrl, useCart } from "@/cart";
import { Button } from "@/components/Button";
import { formatTime } from "@/schedule";
import "@/components/CartBar.css";

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/Los_Angeles" });

/**
 * Pinned to the bottom while the cart has sessions: what's in it and a checkout link per booking site.
 * Checking out hands the sessions to the booking helper on the rink's checkout page and empties the cart.
 */
export function CartBar(): JSX.Element | null {
  const cart = useCart();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const items = cart.list();

  if (!items.length) {
    return sent === null ? null : (
      <aside class="cart-bar" aria-live="polite">
        <p class="cart-sent">
          Sent {sent} session{sent === 1 ? "" : "s"} to DaySmart. The helper userscript adds{" "}
          {sent === 1 ? "it" : "them"} to your cart there; without it, tap your <strong>Kraken helper</strong>{" "}
          bookmark. <a href="#/preferences">Get the helper</a>
        </p>
        <Button variant="text" onClick={() => setSent(null)}>
          Dismiss
        </Button>
      </aside>
    );
  }

  const checkOut = (group: CartItem[]): void => {
    setSent(group.length);
    setOpen(false);
    cart.remove(group.map((i) => i.key));
  };

  return (
    <aside class="cart-bar" aria-label="Your cart">
      <Button class="cart-summary" aria-expanded={open} onClick={() => setOpen(!open)}>
        <strong>{items.length}</strong> in cart {open ? "▾" : "▸"}
      </Button>
      {open && (
        <ul class="cart-items">
          {items.map((item) => (
            <li key={item.key}>
              <span>
                {DAY_FORMAT.format(new Date(item.start))} {formatTime(item.start)} · {item.title}
              </span>
              <Button variant="text" aria-label={`Remove ${item.title}`} onClick={() => cart.remove([item.key])}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div class="cart-actions">
        {byCheckout(items).map(([checkout, group]) => (
          <a
            key={checkout}
            class="cart-checkout"
            href={handoffUrl(checkout, group)}
            target="_blank"
            rel="noopener"
            onClick={() => checkOut(group)}
          >
            Check out{byCheckout(items).length > 1 ? ` ${group[0].rinkName}` : ""} on DaySmart
          </a>
        ))}
      </div>
    </aside>
  );
}
