# V9 Hub

The Hub drawer is the private home for plans and management. The world selector, search, member shortcuts and schedule operate in the current shell. Personal content, venue work and owner controls retain separate permission checks.

## Catalog and evidence

All 31 Hub IDs are on sheet 2 of the December 24 V9 Catalog. Page references below are to its flow strips. The earlier evidence and decision IDs follow the Reconciliation, pages 9–11, and the December 22 and 23 decisions. The two role comparisons are on pages 109 and 110.

| Views | Source and action | What the branch does |
| --- | --- | --- |
| U1, U78 | Keep, V8.1 p. 54, answers 7–8. Retire the public count variant, V8.1 p. 52, R18. Catalog p. 14. | Pick For Me comes first. It uses posted opening hours and skips closed, ambiguous and ineligible places. Pick Again changes the place without touching the plan. |
| U2 | Modernize, V9 pp. 2, 13 and 22, R03 and R13 | The native picker uses the same art as the guest tour. Mizzed stays in Hub. |
| U69, HP2, U10 | Modernize, V8.1 p. 29, R20 and D7. Catalog p. 15. | Preview public shows before invitations go out. Validate the selection and save invitations and ballot together. A plan without a poll still works. |
| U11, XRECEIPTPHASE, U53, XRECEIPTECHO | Modernize, V8.1 pp. 29 and 435, R20 and D8. Catalog pp. 15 and 17. | Each choice has a selected state and its own voting receipt. A vote does not issue a ticket or an event RSVP. |
| U12, U13, XMAYBE, XYES, XSTAY, XUNDO | Modernize, V8.1 pp. 434–435, D7 and D8. Catalog pp. 16–17. | Any joined participant may confirm the group pick. Only that person starts confirmed. Each other member receives a personal prompt and starts at Maybe. Only the creator can undo. |
| U83, HP3 | Merge, V8.1 p. 22, R05. Catalog p. 18. | Public directory rooms at the same street address form a building result. Directly linked shows and jobs retain separate destinations. The directory never groups rooms by proximity or city alone. |
| U82, U77 | Keep, V8.1 p. 47, R05. Catalog p. 19. | Hearted precedes guest passes. The member can follow the original saved destination and browse Placez. |
| U21, U33, HP1 | Restore the expense record, V8.1 p. 38, R06. Keep plan privacy, V8.1 p. 45, D5. Catalog pp. 2 and 20. | A shared stop contributes only the time and a private label. Optional expenses record a total and personal share. No money moves. |
| U37, XSUN | Modernize, V8.1 p. 45, R20 and D5. Catalog p. 21. | The Schedule tab stays in Hub and shows a Pacific day. It combines group picks, confirmed rides, personal reminders, private stops and personal events. |
| XKEEPPLAN, XKEEPCAL | Keep, V9 U19 and U58, R40. Catalog p. 49. | A pending or declined pickup change leaves the original time and reminder intact. Only the rider’s acceptance changes their schedule. |
| U84 | Modernize, V8.1 p. 19, R03. Catalog p. 22. | Map Settings opens location privacy directly. Browse Placez or Needz without requesting device location. All Worlds uses the same picker. |
| B11, B12, B13 | Merge, Rev15 p. 77, D10. Catalog p. 23. Modernize the presentation of all three. | My Posts supports status and category views. My Listings opens the linked Gigz agreement, with a public event link only when authorized. Role access stays scoped. |

## Checks and limits

- The isolated application tests use temporary member accounts and synthetic data. The Hub and personal-post browser checks exercise 320 and 402 pixel widths. The search fixture checks navigation. The matching and exclusion logic has separate tests.
- The three-person ballot test exercises preview, both receipt paths, confirmations, personal answers, expenses and undo with the real local plan routes. Its Ridez handoff uses a stand-in. Ride changes and private stop removal have their own server tests.
- The expense split uses the joined roster visible when saved. Rounding uses whole cents. Later joiners cannot read earlier entries and cannot change the split. The record does not represent a debt, transfer or settlement.
- A distinct room can be named when the public directory identifies it. The current event record has a venue name and no independent room field. A room cannot be inferred from a shared street address. A plan shows the published venue string and time.
- Catalog recovery pages 137–143 include reconstructed states. Tests do not constitute a visual comparison of every loading and failure state, proof of production records, or an audit of the separate map replacement.
