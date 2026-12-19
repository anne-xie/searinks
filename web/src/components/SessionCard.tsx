import type { JSX } from "preact";

import { type CartItem, cartItem, cartKey, useCart } from "@/cart";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import type { Event, Rink } from "@/data";
import { bookingUrl, capacity, formatTime, rinkLine } from "@/schedule";
import "@/components/SessionCard.css";

const SPORT_LABELS = { hockey: "Hockey", figure: "Figure", public: "Public" } as const;

/**
 * One session in the list: times, title, where, sport, taken/total and a Book link when it has a booking page.
 * Where the rink has smart booking, an Add toggle puts the session in searinks' cart instead. The two look
 * different: Book is an outlined pill with an arrow, since it opens the rink's site; Add is filled, since it
 * stays here.
 * @param event Session to show.
 * @param rink The session's rink.
 */
export function SessionCard({ event, rink }: { event: Event; rink: Rink }): JSX.Element {
  const cap = capacity(event);
  const full = cap?.state === "full";
  const bookUrl = bookingUrl(event);
  const item = cartItem(event, rink);
  return (
    <article class={full ? "card card-full" : "card"}>
      <div class="card-times">
        <span class="card-start">{formatTime(event.start)}</span>
        <span class="card-end">{formatTime(event.end)}</span>
      </div>
      <div class="card-body">
        <div class="card-title">{event.title}</div>
        <div class="card-where">{rinkLine(event, rink)}</div>
        <div class="card-meta">
          {event.discipline && <Chip label={SPORT_LABELS[event.discipline]} discipline={event.discipline} />}
          {cap && (
            <span class={cap.state === "nearly" ? "capacity-nearly" : undefined}>
              {cap.taken}/{cap.total}
              {full && " · Full"}
            </span>
          )}
        </div>
      </div>
      {item ? (
        <AddButton event={event} item={item} />
      ) : bookUrl ? (
        <a
          class="card-book card-link"
          href={bookUrl}
          target="_blank"
          rel="noopener"
          aria-label={`Book ${event.title} on the rink's site`}
        >
          Book
          <span class="card-book-icon" aria-hidden="true">
            ↗
          </span>
        </a>
      ) : (
        full && <span class="card-status">Full</span>
      )}
    </article>
  );
}

/**
 * Adds a session to searinks' cart, or takes it out again.
 * @param event Session the button is for.
 * @param item The session's cart entry.
 */
function AddButton({ event, item }: { event: Event; item: CartItem }): JSX.Element {
  const cart = useCart();
  const added = cart.has(cartKey(event));
  return (
    <Button
      class={added ? "card-book card-add card-added" : "card-book card-add"}
      aria-pressed={added}
      aria-label={added ? `Remove ${event.title} from your cart` : `Add ${event.title} to your cart`}
      onClick={() => cart.toggle(item)}
    >
      <span class="card-book-icon" aria-hidden="true">
        {added ? "✓" : "+"}
      </span>
      {added ? "Added" : "Add"}
    </Button>
  );
}
