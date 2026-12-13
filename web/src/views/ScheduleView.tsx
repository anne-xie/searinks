import type { JSX } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";

import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { DateStrip } from "@/components/DateStrip";
import { SPORTS, FilterSheet } from "@/components/FilterSheet";
import { FilterIcon, PinIcon } from "@/components/icons";
import { SessionCard } from "@/components/SessionCard";
import type { Rink } from "@/data";
import { DEFAULT_PREFERENCES, type Preferences } from "@/preferences";
import { type Discipline, dayHeading, dayMessage, filterEvents, rinksLabel, todayPacific, upcomingEvents, weekDates } from "@/schedule";
import { type LoadedDay, useDays } from "@/useDays";
import "@/views/ScheduleView.css";

const DAYS = 7;
// Opt in only for local development while the mobile layout switch is being built.
const MOBILE_LAYOUT_TOGGLE_ENABLED =
  import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOBILE_LAYOUT_TOGGLE === "true";

/**
 * Schedule tab, list layout: a week of sessions across the selected rinks.
 * @param rinks Every rink from `rinks.json`.
 * @param onLoaded Called with the `generated_at` of every day file shown.
 */
export function ScheduleView({
  rinks,
  onLoaded,
}: {
  rinks: Rink[];
  onLoaded: (generatedAt: string[]) => void;
}): JSX.Element {
  const dates = useMemo(() => weekDates(todayPacific(), DAYS), []);
  const [filters, setFilters] = useState<Preferences>(DEFAULT_PREFERENCES);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [selected, setSelected] = useState(dates[0]);
  const [mobileLayout, setMobileLayout] = useState<"list" | "grid">("list");
  const now = useMemo(() => new Date(), []);

  const rinkKeys = filters.rinks.length ? rinks.filter((r) => filters.rinks.includes(r.key)).map((r) => r.key) : rinks.map((r) => r.key);
  const { days, error, generatedAt } = useDays(dates, rinkKeys);
  useEffect(() => onLoaded(generatedAt), [generatedAt]);

  const sticky = useRef<HTMLDivElement>(null);
  const headings = useRef(new Map<string, HTMLElement>());

  // Highlight the day whose heading was last scrolled past the sticky date strip.
  useEffect(() => {
    const onScroll = (): void => {
      const top = (sticky.current?.getBoundingClientRect().bottom ?? 0) + 12;
      let current = dates[0];
      for (const date of dates) {
        const el = headings.current.get(date);
        if (el && el.getBoundingClientRect().top <= top) current = date;
      }
      setSelected(current);
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, [dates]);

  const jumpTo = (date: string): void => {
    const el = headings.current.get(date);
    if (!el) return;
    const offset = sticky.current?.getBoundingClientRect().height ?? 0;
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset - 8, behavior: "smooth" });
    setSelected(date);
  };

  const byKey = new Map(rinks.map((r) => [r.key, r]));
  const chips: { label: string; discipline?: Discipline; remove: () => void }[] = [
    ...(filters.dropIn ? [{ label: "Drop-in", remove: () => setFilters((f) => ({ ...f, dropIn: false })) }] : []),
    ...SPORTS.filter((s) => filters.sports.includes(s.key)).map((s) => ({
      label: s.label,
      discipline: s.key,
      remove: () => setFilters((f) => ({ ...f, sports: f.sports.filter((k) => k !== s.key) })),
    })),
  ];

  return (
    <section class="schedule">
      <div class="schedule-sticky" ref={sticky}>
        <DateStrip dates={dates} selected={selected} onSelect={jumpTo} />
      </div>

      <div class="schedule-toolbar">
        <div class="filter-row">
          <Button
            class="filter-button"
            aria-label={`Filters, ${chips.length} selected`}
            onClick={() => setSheetOpen(true)}
          >
            <FilterIcon />
            <span class="filter-button-label">Filters</span>
            {chips.length > 0 && <span class="filter-badge">{chips.length}</span>}
          </Button>
          {chips.map((chip) => (
            <Chip
              key={chip.label}
              label={chip.label}
              discipline={chip.discipline}
              onRemove={chip.remove}
              removeLabel={`Remove ${chip.label} filter`}
            />
          ))}
        </div>

        <div class="showing">
          <span class="showing-pin">
            <PinIcon />
          </span>
          <span>
            Showing <strong>{rinksLabel(rinks, filters.rinks)}</strong>
          </span>
          <Button variant="text" class="showing-change" onClick={() => setSheetOpen(true)}>
            Change
          </Button>
        </div>
      </div>

      {MOBILE_LAYOUT_TOGGLE_ENABLED && (
        <div class="mobile-layout-toggle" role="group" aria-label="Schedule layout">
          <Button
            class="layout-option"
            aria-pressed={mobileLayout === "list"}
            onClick={() => setMobileLayout("list")}
          >
            List
          </Button>
          <Button
            class="layout-option"
            aria-pressed={mobileLayout === "grid"}
            onClick={() => setMobileLayout("grid")}
          >
            Grid
          </Button>
        </div>
      )}

      {error ? (
        <p class="notice">Couldn't load the schedule. Try again in a bit.</p>
      ) : !days ? (
        <p class="notice">Loading…</p>
      ) : (
        <div class="schedule-days" data-mobile-layout={mobileLayout}>
          <div class="schedule-day-list">
            {days.map((day) => (
              <DaySection
                key={day.date}
                day={day}
                filters={filters}
                now={now}
                byKey={byKey}
                headingRef={(el) => (el ? headings.current.set(day.date, el) : headings.current.delete(day.date))}
              />
            ))}
          </div>
          {MOBILE_LAYOUT_TOGGLE_ENABLED && (
            <p class="notice layout-coming-soon">Grid view is being developed separately.</p>
          )}
        </div>
      )}

      <FilterSheet
        open={sheetOpen}
        filters={filters}
        rinks={rinks}
        onChange={setFilters}
        onClose={() => setSheetOpen(false)}
      />
    </section>
  );
}

/**
 * One day's heading and sessions, or a note when there are none.
 * @param day Loaded events for the day.
 * @param filters Current filters.
 * @param now Current instant; sessions that ended before it are hidden.
 * @param byKey Rinks by key.
 * @param headingRef Receives the heading element, for scroll tracking.
 */
function DaySection({
  day,
  filters,
  now,
  byKey,
  headingRef,
}: {
  day: LoadedDay;
  filters: Preferences;
  now: Date;
  byKey: Map<string, Rink>;
  headingRef: (el: HTMLElement | null) => void;
}): JSX.Element {
  const upcoming = upcomingEvents(day.events, now);
  const events = filterEvents(upcoming, filters);
  const message = dayMessage({ events: day.events.length, upcoming: upcoming.length, shown: events.length });

  return (
    <div class="day">
      <h2 class="day-heading" ref={headingRef}>
        {dayHeading(day.date)}
      </h2>
      {message ? (
        <p class="day-empty">{message}</p>
      ) : (
        <div class="cards">
          {events.map((event) => {
            const rink = byKey.get(event.rink);
            return rink && <SessionCard key={`${event.rink}/${event.id}`} event={event} rink={rink} />;
          })}
        </div>
      )}
    </div>
  );
}
