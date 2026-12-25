# V9 Hub

The Hub drawer is the private home for plans and management. The world selector, search, member shortcuts and schedule operate in the current shell. Personal content, venue work and owner controls retain separate permission checks.

## Catalog and evidence

All 31 Hub IDs are on sheet 2 of the December 24 V9 Catalog. Page references below are to its flow strips. The earlier evidence and decision IDs follow the Reconciliation, pages 9–11, and the December 22 and 23 decisions. The two role comparisons are on pages 109 and 110.

| Views | Source and action | What the branch does |
| --- | --- | --- |
| U1, U78 | Keep, V8.1 p. 54, answers 7–8. Restore area selection, V8 p. 55, Brief W057. Retire the public count variant, V8.1 p. 52, R18. Catalog p. 14. | Pick For Me comes first. It uses posted opening hours and skips closed, ambiguous and ineligible places. Pick Again stays inside the selected neighborhood. All areas resets the filter. No device location is needed. |
| U2 | Modernize, V9 pp. 2, 13 and 22, R03 and R13 | The native picker uses the same art as the guest tour. Mizzed stays in Hub. |
| U69, HP2, U10 | Modernize, V8.1 p. 29, R20 and D7. Catalog p. 15. | Preview public shows before invitations go out. Validate the selection and save invitations and ballot together. A plan without a poll still works. |
| U11, XRECEIPTPHASE, U53, XRECEIPTECHO | Modernize, V8.1 pp. 29 and 435, R20 and D8. Catalog pp. 15 and 17. | Each choice has a selected state and its own voting receipt. A vote does not issue a ticket or an event RSVP. |
| U12, U13, XMAYBE, XYES, XSTAY, XUNDO | Modernize, V8.1 pp. 434–435, D7 and D8. Catalog pp. 16–17. | Any joined participant may confirm the group pick. Only that person starts confirmed. Each other member receives a personal prompt and starts at Maybe. Only the creator can undo. |
| U83, HP3 | Merge, V8.1 p. 22, R05. Catalog p. 18. | Public directory rooms at the same street address form a building result. Directly linked shows and jobs retain separate destinations. The directory never groups rooms by proximity or city alone. |
| U82, U77 | Keep, V8.1 p. 47, R05. Catalog p. 19. | Hearted precedes guest passes. The member can follow the original saved destination and browse Placez. |
| U21 | Restore dinner, V8 pp. 31–33, 43–44, 83, Brief W044, W053 and W074–076. Merge W045 with R20 and D7–8. Catalog p. 20. | The creator can compare nearby places in Placez and add or change just dinner. Time and party size travel with the plan. Confirm the table separately. The ballot, RSVPs and travel choices stay intact. |
| U33 | Keep plan privacy, V8 pp. 40–42, Brief W052 and W516, D5. Catalog p. 20. | Only the selected dinner is shared. Personal saves stay private. A private stop contributes only the time and the words Private stop. |
| HP1 | Restore, V8 pp. 37–39, Brief W049–050, R06. Catalog pp. 2 and 20. | Choose who shares each amount. The record identifies the payer when provided, shows who can read it and totals only the viewer’s shares. There is no transfer of funds. |
| U37, XSUN | Modernize, V8.1 p. 45, R20 and D5. Catalog p. 21. | The Schedule tab stays in Hub and shows a Pacific day. It combines dinner, group picks, confirmed rides, reminders, private stops and personal events. Dinner changes leave an existing pickup alone. |
| XKEEPPLAN, XKEEPCAL | Keep, V9 U19 and U58, R40. Catalog p. 49. | A pending or declined pickup change leaves the original time and reminder intact. Only the rider’s acceptance changes their schedule. |
| U84 | Modernize, V8.1 p. 19, R03. Restore, V8 pp. 56–58, Brief W058–059. Catalog p. 22. | Map Settings opens location privacy directly. Browse Placez or Needz without requesting device location. About opens help, safety, legal, feedback and support. Missing links offer Help and Return to Hub. |
| B11, B12, B13 | Merge, Rev15 p. 77, D10. Catalog p. 23. Modernize the presentation of all three. | My Posts supports status and category views. My Listings opens the linked Gigz agreement, with a public event link only when authorized. Role access stays scoped. |

## Restored connections

- **Placez to Hub**. W044, W074–076 and W516 use a single selected public record on the Portland plan day. The creator can change the time, size or venue. Only a unique current venue anchors distance, and published hours never guarantee seating. Closing or delisting a place removes it from the shared view. The new dinner revision protects against an older tab overwriting a change.
- **Inbox**. W339 and W515 keep the dinner in the invited member’s decision row. Guests join before voting. Dinner notices contain no place name or private details. Retry checks access and the dinner revision before delivering only to the missed recipients. A retry cannot edit the stop.
- **Group pick**. Merge V8 p. 32 and W045 into the V9 ballot, Brief W043 and W341–343. A show can enter the ballot from Eventz. Confirmation stays explicit. Neither a dinner selection nor adding a show reserves admission.
- **Return to the venue**. Restore V8 p. 36 and Brief W048 on U21. A unique public listing can be reopened from a joined plan. The app checks availability again on tap. If the same venue is already open, only the plan closes. From a fresh itinerary, Placez opens the venue without guessing a previous view. Live map angle, position and restoration after a reload remain unverified.
- **Ridez**. Restore V8 p. 33 and W046 under W209. For a confirmed show after dinner, Ridez displays the two public stops and a personal arrival goal fifteen minutes before showtime. The goal never grants a seat, exposes a pickup point or replaces a driver’s estimate.
- **Help**. W058 and W059 keep the venue guide alongside account, posting and reporting topics. Calm mode changes only this device. A failed connection keeps its retry action. A known missing destination can still offer its own world link.

## Checks and limits

- The isolated application tests use temporary member accounts and synthetic data. The Hub and personal-post browser checks exercise 320 and 402 pixel widths. The search fixture checks navigation. The matching and exclusion logic has separate tests.
- The three-person ballot test exercises preview, both receipt paths, confirmations, personal answers, expenses and undo with the real local plan routes. Its component test uses a stand-in for Ridez. A separate local browser scenario covers the Ridez UI with simulated planning data. Ride changes and private stop removal have their own server tests.
- The selected participants come from the joined roster visible when saved. The recorder must be included. A roster change requires a new review. Older records do not assume who paid. Rounding uses whole cents. Later joiners cannot read earlier entries and cannot change the split. The record does not represent a debt, transfer or settlement.
- The Eventz record now supports a room name. A plan shows a verified room alongside its published venue. A shared street address alone cannot identify a room.
- Catalog recovery pages 137–143 include reconstructed states. Tests do not constitute a visual comparison of every loading and failure state, proof of production records, or an audit of the separate map replacement.
