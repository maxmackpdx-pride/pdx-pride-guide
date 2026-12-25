# V9 Ridez

A driver can offer a ride to a show. The rider sees a broad route before approval. A confirmed seat unlocks the meeting point, while the rider still controls changes to their own pickup and reminder.

## Evidence and behavior

V9 Reconciliation pp. 23–24, Catalog sheet 4, flows 47–53, role pair 119, recovery 162–169 and Project Brief 03.57 supply the screen evidence. R03 and R40 refer to the December 22 decisions. The reconciliation calls the earlier material V8.1. The visible pages were checked directly in Zaylist-Mobile-Walkthrough-v8.pdf, a 639-page file with earlier V7 references. The separate 641-page copy has not been verified.

| View | Classification and source | What the review branch implements |
| --- | --- | --- |
| U14, U15, U16 | Keep, V8 p. 275, R03. V9 p. 47. | Choose a route and driver, request one seat, wait or withdraw. A pending request shows the area. Arrival estimates come from the driver. When no estimate exists, the screen identifies the show time instead. A full car stops new requests. The show RSVP is independent. |
| U54, U57, RD1 | Keep, V8 p. 283, R03. V9 pp. 50, 119. | The driver checks the route, times and audience before posting, then confirms or declines each request. Friends first uses mutual connections and has a separate audience control. Broader visibility does not approve a seat. |
| U18, RD2, U20, U58 | Modernize, V8 p. 278, R40. V9 pp. 48–49. | The driver can propose a time. The rider reviews it in personal Inbox U19. Accepting updates that seat and its reminder together. Keeping the original preserves both times. A stale reply cannot replace a newer one. Changing a rider’s pickup removes the old arrival estimate from that seat. |
| U55, U56 | Keep, V8 p. 281, R40. V9 p. 51. | A later ride with another driver has a separate request and approval. No earlier seat grants access to the new pickup. |
| RD3 | Restore, V8 p. 285, R40. V9 p. 52. | Leave this ride gives a choice to keep or release the seat. Releasing it removes access to the pickup and returns to the available rides. The event stays on the plan. |
| U34, U35, U36 | Modernize, V8 p. 296, R40. V9 p. 53. | Ride home shows the approved departure. Review the optional countdown and fixed point, confirm the current version and return to Hub. Live sharing requires separate consent. Loss of access clears the directions. |
| U138 | Keep, V9 Catalog sheet 4, R03. | The existing full map retains its canvas and camera across Need a ride, Offer seats and Ride home. Public landmarks come from eligible venues. |

## Earlier flow and V9

| Earlier source | Current experience | Preserved behavior |
| --- | --- | --- |
| V8.1 pp. 275, 283, driver and rider | Offer seats → review offer → request → driver approval → confirmed pickup | Choose the audience before publishing. The waiting rider cannot read the precise point. Existing offers keep their prior audience unless the driver changes it. |
| V8 p. 278, change the departure | Approved pickup → proposed time → Inbox → original or new pickup | An 8:20 PM departure has an 8:10 PM reminder. Accepting 8:25 PM moves the reminder to 8:15 PM. Until then both original times stand. |
| V8.1 pp. 281, 285, change rides | Confirmed ride → release seat → choose another driver → wait | Canceling a seat and requesting a new one stay separate. |
| V8 p. 296, ride back | Ride home → review meeting point → confirm point | The return leg has its own authorization. Reviewing a landmark neither checks anyone in nor requests GPS. |

## Earlier interactions outside the main catalog

- Restore the personal travel choice from V8 pp. 273, 280 and 284, R03. I’ll meet you there keeps the plan and RSVP. The answer belongs to the joined member and the selected performance. An active request, seat or offer takes priority. Find a ride stays available.
- Merge the departure date and review from V8 pp. 286–288, R03, into Offer seats and Review offer. Restore the protection for unfinished edits from pp. 289–295. Leaving the offer inside the drawer gives Keep editing first focus and requires a separate discard. This protection does not save an offline draft through a reload or app closure.
- Restore the optional countdown to the current confirmed return pickup, V8 pp. 296–298, R40. Revocation and expiry remove the landmark and counter. The existing public map continues to use the venue. Private flag placement on the replacement map remains outside this review.
- Keep the route context where known from the selected show and the driver’s broad area, V8 pp. 272–275 and V9 p. 47. A show start is not an independent plan arrival deadline. No exact dinner location, traffic estimate or calculated arrival is inferred. The older prefilled multi-stop route is not reproduced when the plan lacks structured stops.

## Checks and limits

- The model and API checks use isolated storage. They cover mutual follow visibility, audience changes, access revocation, blocks, capacity, refusal, reminders, expired pickup details and separate return seats. Local accounts exercise the actual routes. No real driver or passenger receives a notice.
- The mobile suites use test responses on 320 and 402 px screens. They run the offer, request, approval, change, withdrawal, release, later ride, Ride home, loading, failure and retry paths. The map test checks canvas and camera continuity. Outside imagery, hardware location and real notification delivery remain unverified.
- Catalog pp. 162–169 describe recovery states for matching, routes, trips, history, requests, departures, linked rides and search. The current flows recover within their own views. Page 165 describes a past rides screen, sourced to Rev15 p. 53. There is no verified completed-trip history contract. A departure or elapsed pickup does not prove a completed trip. No new travel history is retained.
- New mobile event offers start with Friends first selected. The driver can change the audience. The existing limits of one offer per event occurrence and two to eight seats per new offer remain in place. The display uses Portland time regardless of device time zone. Overnight drives can start more than a day before the show. The return window for eligible, checked-in members closes 30 minutes after the event. A driver starting a group ride still needs two eligible passengers and must confirm they met.
