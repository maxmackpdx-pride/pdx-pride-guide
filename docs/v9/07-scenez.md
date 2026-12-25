# V9 Scenez

A club organizer can change the public landmark without changing the event time or publishing attendance. A member can open the club, read the latest update, or find the waiting point after the start.

## Evidence and behavior

V9 Reconciliation pp. 21–22 covers the eight views below. Catalog sheet 3, flows 44–46, pair 118, recovery 160–161 and Project Brief 03.45 supply the screen evidence. R03, R13 and R18 refer to the December 22 record. D10 is the later management direction in the reconciliation. The December 23 alias and history decisions continue to apply to member chats.

| View | Classification and source | What the review branch implements |
| --- | --- | --- |
| U41, U106 | Keep, V8.1 p. 266, R18. V9 pp. 44, 46. | Featured is public only. Search reaches the directory. A member sees followed clubs, the next Portland date and the option to open a meetup already in progress. |
| U104 | Keep, V8.1 p. 266, R18. V9 p. 44. | Open a club to see its next meetings and board, join policy, chat, linked public venue and moderator desk according to access. |
| SC1 | Merge, V8.1 p. 264, D10. V9 pp. 45, 118. | Hub → Manage → Teams or the club opens the same organizer form. A linked occurrence, an active role and the current update time are required. The organizer changes the landmark and arrival cue only. |
| U107, U105 | Merge, V8.1 p. 264, D10. V9 pp. 44–45, 118. | One authored notice supplies the club, board, followed Hub feed and dated member view. Only a verified public host relationship can put directions on Eventz. No attendee names or precise member locations are part of the notice. |
| U108 | Keep, V8.1 p. 267, R03. V9 p. 46. | The live view shows the venue, start time, fixed waiting point and return instructions. After the event ends, arrival directions expire. |
| U137 | Keep, V9 Catalog sheet 3, R13. | The existing full map keeps the same canvas and camera when changing club tabs. |

## Earlier flow and V9

| Earlier source | Current experience | Preserved behavior |
| --- | --- | --- |
| V8.1 p. 266, find the group by landmark | Featured → Directory → club → meetup | A member can find the public place and time without signing up to share a location. |
| V8.1 p. 264, change the meeting point | Manage club → update → Board → meetup | A second editor can post a new update. The original author stays attached to the original post. Retrying or posting the same directions does not create a second public notice. |
| V8.1 p. 267, arrive after the start | Directory → in-progress meetup | The public waiting point remains visible. Following a member on a map is unnecessary. |

## Checks and limits

- The server checks active membership, granted role, visibility, block rules, occurrence and location restrictions again. Revoking a role, removing a notice or withholding an address prevents that notice from being served. A manual link or a mention in an event description cannot give a club control of the public event.
- The organizer and member paths use isolated 320px and 402px mobile fixtures. The database tests use real route handlers with a temporary SQLite database. The guest and Following tests include empty, loading, error and retry states. A failed write keeps its draft and uses the same request ID on retry.
- Book 03 and the December 21 ruling govern the dark surfaces, display titles, buttons and world tabs. The organizer action uses the soft pink from p. 118. Club discovery and member actions use Scenez cyan.
- The shared map test covers the current drawer and camera. External tile delivery, live accounts, push delivery and the replacement map are outside this verification. This change creates a board notice and a feed entry, with no new broadcast.

No new product decision is required for these eight views.
