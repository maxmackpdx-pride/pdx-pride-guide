# Blocked fixes — QSearch

Record fixes that could not land yet, watched weekly by the blocked-fix
tracker (`qsearch-blocked-fix-tracker`) until each is verified landed.
An item closes only with live evidence.

## Open

_Last tracker check: 2026-12-08 — all entries below re-checked live against https://www.zaylist.com/api/events (full catalog, 1,920 records) and, for event 502, GET /api/events/502 (404). None closed this week. All open entries are now over 14 days old. Sanctuary: 63 upcoming, 7 with description >200 chars (was 5 of 64), 10 at admission UNKNOWN (was 15). Eventbrite: 9 upcoming EB-ticketed (was 17), 2 at admission UNKNOWN (was 11), 6 age UNVERIFIED (was 9) — still deficient, not closed. QSC stubs 2367–2369 and Darcelle stubs 2115/2116, 2133/2134 have now passed their event dates without the backfill landing. Red Hanky 1909–1912 still have no end time and admission UNKNOWN. Fridays Are A Drag upcoming editions still read 20:30 in the catalog._

- **Event 502 — stored dates fail validation.** dateEnd must be after
  dateStart; no change of any kind can land on this record until its
  dates are fixed. Open since before Nov 16, 2026. Route: site-side /
  developer.
- **Sanctuary description + admission depth** (Nov 23, 2026 detail-page
  audit): only 5 of 64 upcoming Sanctuary records carry a full
  description; 15 sit at admission UNKNOWN. Backfill from the detail
  pages (description, doors, cover). Route: paired API / detail-page
  pass in a sweep.
- **QSC stubs 2367–2369** (Nov 23, 2026 audit): published from the
  calendar index — age UNVERIFIED, no ticketUrl. Backfill from the
  /events-portland/<slug> detail pages.
- **Darcelle stubs 2115/2116, 2133/2134** (Nov 23, 2026 audit):
  119-char descriptions, ticketUrl points at the index. Backfill from
  the dated /event/<slug>/<date>/ pages.
- **Eventbrite field depth** (Nov 23, 2026 audit): 11 of 17 EB-ticketed
  upcoming records at admission UNKNOWN, 9 age UNVERIFIED. Capture from
  the event pages.
- **Red Hanky Social 1909–1912**: all four editions lack end times and
  admission. Source: the Partiful event pages (browser lane).
- **Fridays Are A Drag start time — DECISION-blocked, not route-blocked:**
  catalog 20:30 vs Badlands API 21:30. Needs Tucker's ruling; do not
  auto-change either way.

## Closed

- **Event 824 (The Locker Room) end time** — opened Nov 24, 2026 (API
  lock + admin save rejection); closed Nov 24, 2026: root cause was a
  server date-comparison bug (UTC vs Pacific offset), fixed in code;
  end now reads Nov 28, 2026, 02:00, verified live.
- **Event 2022 (Yes Coach Anniversary) eventTypes** — opened Nov 16,
  2026 (no API or form route); closed Nov 24, 2026: KINK set through a
  guarded data-layer fix, verified live.
- **Series-keeper 90-day blocked gaps (Dec 1, 2026 run 662da0fd):** gaps
  NOT closed, by design — do not materialize from pattern alone:
  (1) MELANGE (last Sundays: Dec 27, Jan 31, Feb 28) — standing rule
  requires each edition's dated TicketTomato page; none read for these
  dates. (2) Velvet Cabaret (4th Fridays, CC Slaughters) — only one
  catalog occurrence ever (Nov 27, 2026); Dec 25 exception unconfirmed;
  needs venue/host confirmation before Jan 22 / Feb 26 are created.
  (3) Game Bang Wednesdays Dec 30, Jan 13, Jan 20, Feb 10, Feb 17,
  Feb 24 — no Sanctuary ICS instance and no dated instance page read;
  absence from the ICS is weak evidence and series breaks are real
  (Jan 27 WAS in the ICS and was published, id 2467).
  (4) QSC series T4T Social / Trans Mixer Happy Hour / Queeraoke —
  QSC's own feed lists no December dates; pattern-only holds since
  Nov 19, 2026. (5) Weekly venue/host series whose sources publish
  only weeks out (Trans-UHH-Licious, Keyed Up Karaoke!, Game On,
  Nu-Glitter, FriDaze, Lucky Star, Queer + Trans Community Yoga,
  Amateur Night) — catalog coverage ends mid-Dec 2026; extending
  6–11 weekly occurrences to Mar 1 from pattern alone is the
  invention trap; they close through their normal feed/host lanes in
  discovery sweeps. (6) Collar Guard Feb dates beyond Awoo! Feb 19
  (Gear Night Feb 27, RUFF Feb 28, Fetch & Frolic, Come Together
  Feb 25) — not yet posted on the org's page when last confirmed
  (Nov 25/29); re-check pdxcollarguard.org each run.
  (7) Q Center recurring programs past Dec 27 — close via the Q Center
  visitor API + detail pages in a discovery sweep, never from pattern.
  (8) Fridays Are A Drag Dec 25, 2026 — the Badlands API lists it, but
  Tucker's Nov 13 Christmas Day call stands: NOT published.
