# Blocked fixes — QSearch

Record fixes that could not land yet, watched weekly by the blocked-fix
tracker (`qsearch-blocked-fix-tracker`) until each is verified landed.
An item closes only with live evidence.

## Open

_Last tracker check: 2026-12-22 — all entries below re-checked live against https://www.zaylist.com/api/events (full catalog, 1,977 records) and, for event 502, GET /api/events/502 (404, not in catalog). None closed this week. All open entries are over 14 days old. Sanctuary: 49 upcoming, 12 with description >200 chars, 7 at admission UNKNOWN (ids 2579, 2580, 2582, 2792, 2634, 784, 785) — still deficient, not closed. Eventbrite: 5 upcoming EB-ticketed, 0 at admission UNKNOWN, 0 age UNVERIFIED in the upcoming set — upcoming set is now clean, but ids 2388 and 2615 remain age UNVERIFIED (now past-date Dec 18/19), so the item stays open on the same past-date basis as the QSC/Darcelle stubs. QSC stubs 2367–2369 and Darcelle stubs 2115/2116, 2133/2134 remain past-date and un-backfilled (ticketUrl still index/none, age/admission unchanged). Red Hanky 1909–1912 still have no end time and admission UNKNOWN; upcoming editions 1911 (Jan 14, 2027) and 1912 (Feb 11, 2027) carry the same gap. MELANGE still only Dec 27 (id 2673) in catalog; Jan 31/Feb 28 still absent. Series-keeper gaps from Dec 8/9 remain open as listed below, by design (pattern-only holds)._
_Last tracker check: 2026-12-15 — all entries below re-checked live against https://www.zaylist.com/api/events (full catalog, 1,976 records) and, for event 502, GET /api/events/502 (404, not in catalog). None closed this week. All open entries are now over 14 days old. Sanctuary: 57 upcoming, 11 with description >200 chars (was 7 of 63), 6 at admission UNKNOWN (was 10) — improving, still deficient, not closed. Eventbrite: 5 upcoming EB-ticketed (was 9), 0 at admission UNKNOWN (was 2), 2 age UNVERIFIED (was 6; ids 2388, 2615) — improving, still deficient, not closed. QSC stubs 2367–2369 and Darcelle stubs 2115/2116, 2133/2134 remain past-date and un-backfilled (ticketUrl still index/none, age/admission unchanged). Red Hanky 1909–1912 still have no end time and admission UNKNOWN; upcoming editions 1911 (Jan 14, 2027) and 1912 (Feb 11, 2027) carry the same gap. Fridays Are A Drag upcoming editions (11, next Dec 18) still read 20:30 in the catalog — decision still pending Tucker. Series-keeper gaps from Dec 8/9 remain open as listed below, by design (pattern-only holds)._
_Addendum, later on 2026-12-15: Tucker authorized Muse to decide the Fridays Are A Drag start time; it was resolved to 21:30 and landed the same day — see the Closed entry below. A 12th edition (id 2759, Mar 12, 2027) was published by the series keeper the same evening and was included in the fix._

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
- **Series-keeper 90-day blocked gaps (Dec 8, 2026 run 75402eb8):**
  gaps NOT closed, by design — do not materialize from pattern alone:
  (1) MELANGE (last Sundays: Dec 27, Jan 31, Feb 28) — standing rule
  requires each edition's dated TicketTomato page; none read for these
  dates. (2) Velvet Cabaret (4th Fridays, CC Slaughters) — only one
  catalog occurrence ever (Nov 27, 2026); Dec 25 is Christmas Day and
  its exception is unconfirmed; needs venue/host confirmation before
  Jan 22 / Feb 26 are created. (3) Game Bang Wednesdays Dec 30,
  Jan 13, Jan 20, Feb 10, Feb 17, Feb 24 — Sanctuary ICS re-pulled
  Dec 8 (1,074 VEVENTs) carries NO instance for those dates; the only
  in-window ICS Game Bang is Jan 27 (already catalog 2467). Absence
  from the ICS is weak evidence and series breaks are real.
  (4) QSC series T4T Social (catalog ends Dec 25), Trans Mixer Happy
  Hour (ends Nov 30), Queeraoke (ends Dec 6) — QSC's own feed lists no
  Jan–Mar dates; pattern-only holds since Nov 19, 2026.
  (5) Weekly venue/host series whose sources publish only weeks out
  (Trans-UHH-Licious ends Dec 17, Keyed Up Karaoke! ends Dec 27,
  Game On ends Dec 29, Nu-Glitter 1st+3rd Wednesdays missing Jan–Feb,
  FriDaze ends Dec 18, Lucky Star ends Dec 20, Queer + Trans Community
  Yoga ends Dec 18, Amateur Night ends Dec 15) — extending them to
  Mar 8 from pattern alone is the invention trap; they close through
  their normal feed/host lanes in discovery sweeps.
  (6) Collar Guard Fetch & Frolic — the org's Next Up page was
  re-read rendered on Dec 8, 2026: the only Fetch & Frolic posted is
  Dec 24; no later date exists on the source yet. (The other Feb
  dates from this item's Dec 1 version — Gear Night Feb 27, RUFF
  Feb 28, Come Together Feb 25 — ARE now posted on the org page and
  were published Dec 8 as ids 2671, 2672, 2670.)
  (7) Q Center recurring programs past Dec 27 — close via the Q Center
  visitor API + detail pages in a discovery sweep, never from pattern.
  (8) Steam standing themes (Morning Wood / Thirst Quencher end
  Dec 21; Hump Day, Radical Rubdown, Blackout, CumUnion, Sin City,
  Afterglow patterns into Jan–Mar) — close via the Steam grid/feed
  lane in discovery sweeps, not from the flyer pattern alone.
  (9) Fridays Are A Drag Dec 25, 2026 — the Badlands API lists it, but
  Tucker's Nov 13 Christmas Day call stands: NOT published.
  (10) Back 2 Emo — last occurrence Dec 4; cadence at its CC
  Slaughters home still unconfirmed — watch item, not a proven gap.

- **Deep-dig resolutions (Dec 9, 2026, run a99907a4 — founder-directed
  dig into the four items above):**
  (1) MELANGE — **Dec 27, 2026 CLOSED**: the edition's own dated
  TicketTomato page (event/10460, created Dec 7, 2026 — after the
  keeper's pull) verified title, venue + address, Sun Dec 27 18:00,
  $15, 21+; published as id **2673** with its own flyer. **Jan 31 and
  Feb 28, 2027 remain OPEN with evidence of absence**: the full
  TicketTomato calendar (v.tickettomato.com/calendar, every event
  through Jul 2027, read in full Dec 9) lists MELANGE exactly once
  (Dec 27); the Clinton Street Theater list views for those weekends
  show no MELANGE; edition pages appear only ~3 weeks ahead, so
  re-check mid-January 2027. qcal.app's Jan 31 listing is an
  aggregator recurrence projection, not a dated official page.
  (2) Velvet Cabaret — **stays OPEN, sharpened**: CC Slaughters' own
  site (read in full Dec 9) lists NO 4th-Friday show anywhere in its
  lineup and carries no Velvet Cabaret mention; the venue's IG
  (@slaughterspdx, 200 posts read) and host Rogue Safari show Velvet
  posts only for Oct 19 and Nov 24–25, 2026 — no December or January
  announcement, and no explicit "dark Dec 25" statement either. The
  "4th Fridays" recurrence rests on ONE verified edition, so it is
  treated as UNCONFIRMED (written into source-memory): the keeper
  stops flagging future 4th Fridays as gaps until a second dated
  edition appears on an official surface.
  (3) Game Bang — **CLOSED, all six Wednesdays resolved**: the four
  monthly theme series each own the Wednesdays the ICS lacked —
  Neon Nights (2nd Wednesdays) Jan 13 = id **2674**, Feb 10 = id
  **2675**; Pajamas (3rd Wednesdays) Jan 20 = id **2676**, Feb 17 =
  id **2677** — every one verified on its own dated Sanctuary
  instance page. Dec 30, 2026 is a 5th Wednesday: no series falls on
  it (all four series' own upcoming lists skip it) — the Dec 3
  not-a-gap ruling is CONFIRMED. Feb 24, 2027 is NOT a gap either:
  the Blanket Forts series page states its recurrence ended
  Dec 24, 2026, its only later instance is the one-off Jan 27
  (catalog 2467), and the full live ICS (re-read Dec 9) contains no
  event starting Feb 24 in either timezone form. The Pajamas pair
  published posterless — the series banner file refuses every
  download route from the VM; poster hunter to retry.
  (7) Q Center — **January 2027 CLOSED**: 14 occurrences published
  from their own detail pages (ids **2678–2691**): The Dojo Jan 3,
  10, 17, 24, 31 (2678–2682); Bearly Awake Jan 20 (2683, posterless —
  the detail-page fetch exposes no image); Game Nights Jan 16
  (2684); 70+ Women's Group Jan 18 (2685); QTM Support Jan 5 + 19
  (2686, 2687); Trans-Femme Support Group Jan 5 (2688 — its page
  marks Jan 5 the LAST available date; a Jan 19 probe redirected to
  an unrelated page, so no Jan 19 edition exists); Sereni-Tea Jan 6,
  Jan 20, Jan 30 (2689–2691 — Jan 13 and Jan 27 Wednesday probes
  likewise redirected: no editions those weeks). Boxing w/ Chris
  January Saturdays remain open on a horizon limit only: the class's
  Acuity page (goredita.as.me/Fatfists) displays only the next three
  Saturdays (through Dec 26) — re-check in January. The visitor-API
  endpoint used Nov 29 is still NOT recorded anywhere; the January
  pass ran on detail-page probes of the known slug pattern instead
  (recipe written into source-memory). February Q Center coverage
  stays with the normal sweep lanes.
  **Backfills landed in the same dig** (from pages opened anyway):
  Boxing w/ Chris admission UNKNOWN → SUGGESTED_DONATION on ids
  2295, 2389, 2407 (the Acuity page lists all three December
  Saturdays as pay-what-you-can $5–25); event 2424 (Sound Healing,
  Dec 12) gained its missing dateEnd 2026-12-12T15:00:00-08:00 from
  the series' own detail page for that occurrence. Sereni-Tea 2387's
  admission stays UNKNOWN here — its own detail page states no
  price; the series' Eventbrite page is the price source (already
  the evidence behind 1890/2405) and closes it in a normal sweep.

## Closed

- **Fridays Are A Drag start time** — opened Nov 2026 as
  DECISION-blocked (catalog 20:30 vs Badlands API 21:30, never
  auto-changed); **closed Dec 15, 2026** under Tucker's
  authorization the same day: "You can change without my ruling and
  make your best judgment, maybe flag *two start times appear in
  two places on the event". Judgment: **21:30 governs.** Evidence:
  Badlands' own calendar API lists every upcoming Friday edition
  (Dec 18, 2026 – Mar 19, 2027) at 21:30 start / 02:15 end and its
  description states the show is "starting at 9:30 PM"; the series
  flyer prints NO time (no doors/show split exists in any official
  source); host Instagram posts for the series state 9:30pm; the
  catalog's 20:30 was a post-DST shift error (the series ran 21:30
  pre-DST). Landed Dec 15, 2026 (run a23d4564): all 12 upcoming
  catalog editions (ids 2242, 2456–2464, 2669, 2759) moved to a
  21:30 start with the API's explicit 02:15 next-day end, and the
  two-start-times note appended to each description (existing text
  untouched). No record rejected the change. Verified live on
  GET /api/events. Log: run-2026-12-15-fridays-drag-fix/.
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
- **Series-keeper 90-day blocked gaps (Dec 15, 2026 run ecc8cb67):**
  window Dec 15, 2026–Mar 15, 2027. Gaps closed this run: GAYMENIGHT
  Mar 9 (2756), Bad Girls Munch Mar 9 (2757), Red Hanky Social Mar 11
  (2758), Fridays Are A Drag Mar 12 (2759, Badlands API-listed),
  Black Magic Mar 13 (2760). Still NOT closed, by design:
  (1) MELANGE Jan 31 / Feb 28 — TicketTomato full calendar re-read
  Dec 15: only event/10460 (Dec 27) exists; edition pages appear
  ~3 weeks out, so re-check ~Jan 10 for the Jan 31 page.
  (2) Game Bang Wednesdays Dec 30 / Feb 24 / Mar 10 — Sanctuary ICS
  re-pulled Dec 15 (1,130 VEVENTs): no Game Bang instances after
  Dec 23 in the window; absence stays weak evidence, not materialized.
  Also flagged: the ICS titles Dec 23 "Game Bang: XXXMas Edition"
  while catalog 791 reads "Blanket Forts" — title is lock-held, the
  retitle goes through the signed-in Admin UI.
  (3) QSC series (T4T Social past Dec 25, Trans Mixer past Dec 21,
  Queeraoke past Dec 20, Sapphic Sunday at Awesome Beer Bar past
  Dec 27) — QSC JSON re-pulled Dec 15 (207 upcoming): its horizon for
  these series ends Dec 27; no Jan–Mar listings to publish from.
  (4) Weekly feed series ending in Dec (Trans-UHH-Licious Dec 17,
  Keyed Up Karaoke! Dec 27, Game On Dec 29, Nu-Glitter Dec 16,
  FriDaze Jan 8, Lucky Star Dec 20, Queer + Trans Community Yoga
  Dec 18, Amateur Night Dec 15, Queer Tango Dec 22) — pattern-only
  extension of 6–11 occurrences remains the invention trap; they
  close through their feed/host lanes in discovery sweeps.
  (5) Fetch & Frolic past Dec 24 — the Collar Guard page posts
  editions one at a time; no later edition posted. (Collar Guard's
  other March dates, Gear Night Mar 27 / RUFF Mar 28 / Come Together
  Mar 25 / Awoo! Mar 19, all fall AFTER this run's Mar 15 horizon —
  not gaps; they enter the next keeper window.)
  (6) Q Center programs past source coverage (Boxing ends Dec 26;
  Sereni-Tea Jan 30 and Dojo Jan 31 are the current horizon) and
  Steam standing themes past Dec 21 — visitor-API / grid lanes in
  discovery sweeps, never pattern.
  (7) Fridays Are A Drag Dec 25 — Christmas Day founder call stands,
  NOT published (the API lists it; catalog Jan 1 IS published).
  (8) Back 2 Emo and Bye Bye Bi — cadence unconfirmed (Bye Bye Bi's
  two occurrences, Nov 18 + Dec 16, are both 3rd Wednesdays, but no
  stated rule has been read on an official surface); watch items,
  not proven gaps. Full Moon Friday — editions are org-posted, not
  moon-derived; no January edition posted yet. Velvet Cabaret —
  standing Dec 9 ruling: do not flag, do not publish from pattern.
- **Series-keeper 90-day blocked gaps (Dec 22, 2026 run 1909f810):**
  window Dec 22, 2026–Mar 22, 2027. Gaps closed this run: GAYMENIGHT
  Mar 16 (2797), Emo Dance Party Mar 16 (2798), Bye, Bye, Bi Mar 17
  (2799), Game Bang: Pajamas Mar 17 (2800, verified on its own series
  page's upcoming list), Y2GAY Mar 18 (2801, Badlands API-listed),
  Fridays Are A Drag Mar 19 (2802, Badlands API-listed), AWOO!
  Mar 19 (2803, Collar Guard Next Up card read in the live browser),
  Nerd Night Mar 21 (2804). Still NOT closed, by design:
  (1) MELANGE Jan 31 / Feb 28, 2027 — TicketTomato full calendar
  re-read Dec 22, 2026: only event/10460 (Dec 27) exists; edition
  pages appear ~3 weeks out, so re-check ~Jan 10, 2027 for the
  Jan 31 page.
  (2) Game Bang: Neon Nights Mar 10, 2027 — the sub-series' own page
  (pdxsanctuary.com/events/game-bang-neon-nights/, read Dec 22)
  carries NO upcoming-instances list and the ICS carries no instance;
  not materialized. (Pajamas Mar 17 WAS on its page's list and closed;
  Dec 30 / Feb 24 remain confirmed not-gaps per the Dec 9 dig.)
  (3) QSC series past Dec 27 (T4T Social, Trans Mixer Happy Hour,
  Queeraoke, Sapphic Sunday at Awesome Beer Bar) — QSC horizon ends
  Dec 27 for these series; pattern-only holds.
  (4) Weekly feed series ending in Dec (Trans-UHH-Licious Dec 17,
  Keyed Up Karaoke! Dec 27, Game On Dec 29, Nu-Glitter Dec 16,
  FriDaze Jan 8 single, Lucky Star Dec 20, Queer + Trans Community
  Yoga Dec 25, Amateur Night, Queer Tango Dec 29) — pattern-only
  extension remains the invention trap; they close through their
  feed/host lanes in discovery sweeps.
  (5) Fetch & Frolic past Dec 24 — Collar Guard Next Up re-read in
  the live browser Dec 22, 2026: the only Fetch & Frolic card is
  12-24 and the only March card is Awoo! 03-19 (closed as 2803).
  Collar Guard's other March dates (Come Together Mar 25, Gear
  Night Mar 27, RUFF Mar 28) fall AFTER this run's Mar 22 horizon —
  not gaps; they enter the next keeper window.
  (6) Q Center programs past source coverage and Steam standing
  themes past Dec 21 — visitor-API / grid lanes in discovery
  sweeps, never pattern.
  (7) Fridays Are A Drag Dec 25, 2026 — Christmas Day founder call
  stands, NOT published (the Badlands API lists it).
  (8) Back 2 Emo (cadence unconfirmed), Full Moon Friday (org-posted,
  no January edition posted), Velvet Cabaret (standing Dec 9 ruling:
  do not flag, do not publish from pattern) — watch items.
