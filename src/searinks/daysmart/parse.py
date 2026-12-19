import logging
from datetime import date, datetime
from typing import Any
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

from searinks.daysmart.source import ONLINE_URL
from searinks.disciplines import discipline_for
from searinks.models.event import Event
from searinks.models.rink import Rink

logger = logging.getLogger(__name__)

NOT_DROP_IN_SPORTS = {"Private Lessons"}
# DaySmart's older cart endpoints; they act on the visitor's logged-in session.
CART_URL = "https://apps.daysmartrecreation.com/dash/index.php"

Included = dict[tuple[str, str], dict[str, Any]]


def parse_events(body: dict[str, Any], rink: Rink) -> list[Event]:
    """Convert a JSON:API events page into events, dropping unpublished and off-ice ones.

    Malformed events are logged and skipped.

    Args:
        body: Decoded response body.
        rink: Rink the page belongs to; its source must be a `DaySmartSource`.
    """
    tz = ZoneInfo(rink.timezone)
    included: Included = {(i["type"], i["id"]): i for i in body.get("included", [])}
    events = []
    for raw in body["data"]:
        try:
            event = _parse_event(raw, included, rink, tz)
        except (KeyError, TypeError, ValueError) as e:
            logger.warning(
                "daysmart_event_malformed", extra={"rink": rink.key, "event_id": raw.get("id"), "error": repr(e)}
            )
            continue
        if event is not None:
            events.append(event)
    return events


def _parse_event(raw: dict[str, Any], included: Included, rink: Rink, tz: ZoneInfo) -> Event | None:
    """Convert one event, or return None when it's unpublished or off the rink's ice sheets.

    Args:
        raw: One event resource from the page.
        included: Sideloaded resources keyed by (type, id).
        rink: Rink the event belongs to.
        tz: The rink's timezone.
    """
    source = rink.source
    attrs = raw["attributes"]
    sheet = source.sheets.get(attrs["resource_id"])
    if sheet is None or not attrs.get("publish"):
        return None
    log_extra = {"rink": rink.key, "event_id": raw["id"]}
    summary = included.get(("event-summaries", raw["id"]), {}).get("attributes", {})
    event_type = included.get(("event-types", attrs["event_type_id"]))
    if event_type is None:
        logger.warning("daysmart_event_type_missing", extra={**log_extra, "event_type_id": attrs["event_type_id"]})
    sport, program_type = _program(included, attrs.get("hteam_id"), log_extra)
    title = (summary.get("name") or "").strip() or (attrs.get("desc") or "").strip()
    if not title:
        logger.warning("daysmart_event_untitled", extra=log_extra)
    start = datetime.fromisoformat(attrs["start"]).replace(tzinfo=tz)
    drop_in = program_type in source.drop_in_program_types and sport not in NOT_DROP_IN_SPORTS
    return Event(
        id=raw["id"],
        title=title,
        event_type=(event_type or {}).get("attributes", {}).get("name", attrs["event_type_id"]),
        rink=rink.key,
        sheet=sheet,
        start=start,
        end=datetime.fromisoformat(attrs["end"]).replace(tzinfo=tz),
        open_slots=summary.get("open_slots"),
        capacity=summary.get("composite_capacity"),
        sport=sport,
        drop_in=drop_in,
        discipline=discipline_for(sport, title, source.discipline_overrides),
        booking_url=_booking_url(source.company, start.date(), included[("teams", str(attrs["hteam_id"]))])
        if drop_in
        else None,
        cart_url=_cart_url(raw["id"], attrs["hteam_id"]) if drop_in and source.cart_drop_ins else None,
    )


def _cart_url(event_id: str, team_id: int) -> str:
    """Link that adds one place at a drop-in to the visitor's DaySmart cart.

    DaySmart ignores a participant passed here; it asks who's going at checkout.

    Args:
        event_id: DaySmart event id.
        team_id: The event's program ("team") id.
    """
    params = {"team_id": team_id, "event_id": event_id, "quantity": 1}
    return f"{CART_URL}?Action=Cart/addDropIn/&{urlencode(params)}"


def _booking_url(company: str, day: date, team: dict[str, Any]) -> str:
    """Link to the day's drop-in list, narrowed to the program's building and sport.

    DaySmart has no page for a single event; this is the closest it gets.

    Args:
        company: DaySmart tenant slug.
        day: Local day the event starts on.
        team: The event's program ("team") resource.
    """
    sport = team.get("relationships", {}).get("sport", {}).get("data") or {}
    params = {
        "date": day.isoformat(),
        "facility_ids": team.get("attributes", {}).get("facility_id"),
        "sport_ids": sport.get("id"),
    }
    return f"{ONLINE_URL}/{company}/event-registration?{urlencode({k: v for k, v in params.items() if v})}"


def _program(
    included: Included, team_id: int | None, log_extra: dict[str, Any]
) -> tuple[str | None, str | None]:
    """Look up the sport and program type names of an event's program.

    DaySmart models programs (stick & puck, a freestyle series, a youth
    team) as "teams"; events without one, like rentals, return (None, None).
    Programs or program details missing from the sideloaded resources are
    logged and read as None.

    Args:
        included: Sideloaded resources keyed by (type, id).
        team_id: The event's `hteam_id`.
        log_extra: Rink and event fields to attach to warnings.
    """
    if not team_id:
        return None, None
    team = included.get(("teams", str(team_id)))
    if team is None:
        logger.warning("daysmart_program_missing", extra={**log_extra, "team_id": team_id})
        return None, None

    def name(relationship: str) -> str | None:
        ref = team.get("relationships", {}).get(relationship, {}).get("data")
        if ref is None:
            return None
        resource = included.get((ref["type"], ref["id"]))
        if resource is None:
            logger.warning(
                "daysmart_program_incomplete",
                extra={**log_extra, "team_id": team_id, "missing": f"{ref['type']}/{ref['id']}"},
            )
            return None
        return resource.get("attributes", {}).get("name")

    return name("sport"), name("programType")
