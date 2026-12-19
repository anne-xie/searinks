from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Event:
    """One scheduled block of ice time.

    Args:
        id: Event id within its source.
        title: Human-readable name, e.g. "Stick & Puck".
        rink: Key of the rink the event is at.
        sheet: Ice sheet name.
        start: Timezone-aware start.
        end: Timezone-aware end.
        event_type: Source's event type name, e.g. "Camp" or "Rental", if it has one.
        open_slots: Remaining registration slots, if the source reports them.
        capacity: Total registration capacity, if the source reports it.
        sport: Sport of the program the event belongs to, e.g. "Hockey".
        drop_in: Whether the event is sold per session rather than as a series.
        discipline: "hockey", "figure" or "public", resolved by the source's
            parser; see `discipline_for`.
        booking_url: Page where the event can be booked online, if the source
            sells it there.
        cart_url: Link that puts this event in the visitor's cart on the
            source's booking site, if the source supports that.
    """

    id: str
    title: str
    rink: str
    sheet: str
    start: datetime
    end: datetime
    event_type: str | None = None
    open_slots: int | None = None
    capacity: int | None = None
    sport: str | None = None
    drop_in: bool = False
    discipline: str | None = None
    booking_url: str | None = None
    cart_url: str | None = None
