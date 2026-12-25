# V9 Placez

A directory entry, a management grant and a place on a show’s schedule are different records. Suggestions enter review. Browsing dinner choices never places a reservation. Venue notices follow the venue’s subscribers.

## Evidence and behavior

The V9 Catalog covers all 21 views on sheets 2 and 3, sequences 30–35, role pairs 113–114 and recovery 150–153. Legacy references come from V9 Reconciliation pp. 16–17. R03, R13, R27 and D10 apply. Book 03 and the December 21 typography ruling govern the dark surfaces. Tucker’s December 24 instruction keeps the replacement map independent.

| View | Classification and source | What the review branch implements |
| --- | --- | --- |
| PL1, PL2, PL3 | Restore community submission and duplicate check, Forms p. 8, D10. Catalog p. 30. Retire automatic ownership. | Check the place and building against public listings, review an existing record or submit a separate place. The server rechecks the match list. A lost receipt can be retried. A reviewer creates the approved entry while ownership remains a separate claim. |
| U3, U70 | Modernize dinner discovery, V8.1 p. 83, R13. Catalog p. 31 and Rev15 p. 7. | Wide and small cards share results. Choose a Pacific time, party size, public anchor and radius. Each matched storefront must meet the hours and distance conditions together. Party size is a planning note. No availability or reservation is inferred. |
| U134 | Keep full map access, V9 Catalog sheet 3, R03 and R13. | Mapz opens the existing Placez map. A browser test returns from the selected venue by Close and Back, checking the camera URL, original canvas, filter and scroll. The replacement map is outside this change. |
| PL4, PL5 | Restore venue recovery, V8.1 p. 112, R27. Catalog p. 33. | While the detail request runs or fails, keep the venue, dinner context and original results. Retry the selected record or return to results. A removed place gets a separate message. |
| U4, U71, U72 | Modernize venue detail, V8.1 p. 83, R13. Restore retry, V8.1 p. 112, R27. Catalog pp. 3, 31 and 33. | Sidecar, Ember Room and Juniper are examples of the same large card. Show the actual venue, dinner time and distance when available. Contact, directions and other dinner picks stay accessible. |
| U73, U74 | Keep distinct venue actions, V9 Catalog p. 3, R13. Merge with the shared venue card. | The music venue opens the associated Mizzed post and can suggest a different place. The bar opens its listed Gigz opportunity. These actions depend on the current public records. |
| U76, U75 | Keep named rooms and entrances, V8.1 p. 100, R13. Catalog pp. 32 and 113–114. | The building and gallery read the same room. Independently listed businesses group by matching public street address. Assigned shows display under their own room. Compare shows uses the existing public events in Pacific time. No schedule is inferred from proximity. |
| B43 | Modernize My Venues, Haüz p. 68 and Brief p. 51, D10. Catalog pp. 34–35 and 113. | Hub management opens the same show, night tools and Gigz links. A venue owner can connect a matching public show to one room. Saving that choice never rewrites the event time. |
| H68, H69 | Modernize entrance editing, Haüz p. 68, D10. Catalog pp. 34 and 114. | A venue owner can name a room and assign its editor. Only an owner or that room’s active editor can update its entrance. A stale save is rejected. A change of owner ends room grants. The receipt and directory use the same saved directions. |
| B51, B52, B53 | Modernize venue updates, Brief p. 51, D10. Catalog p. 35. | Draft, review the eligible audience, preview, then confirm. Only an authorized venue owner with push access can send. Event guests and account followers do not automatically qualify. A change in eligibility is checked at delivery. |

## Verification and boundaries

- The browser uses controlled records at 320 and 402 pixels for duplicate handling, lost receipts, the directory, dinner retry, editing and audience preview. Names, photos and schedules are examples. No live reservations, approvals or notifications were made.
- Server tests use local databases and a simulated push transport. They include a pre-existing submission, an old venue owner, a rejected replay, stale writes, sibling rooms, unchanged showtimes, owner transfer and an ineligible recipient. Platform-wide owner announcements share one minimum hour across the two send routes. This limit does not affect ordinary messages.
- The directory and upcoming rail cover empty, loading and retry paths, following Catalog pp. 150–153 and Rev15 pp. 7, 22 and 79. The phone tests exercise loading, empty and failed searches, filter recovery and independent retries for rooms and upcoming shows. Retrying a read leaves the saved status alone.
- U134 uses the existing map and a local browser at 390 pixels. The isolation harness blocks external tile services. The camera and return path are tested. Tile appearance and the replacement renderer remain unverified.
