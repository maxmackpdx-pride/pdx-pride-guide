# V9 Mizzed

Mizzed lives in Hub. A post is visible to its original audience. A reply is a one-to-one message with its own destination. Private activity never turns the public card into a discussion.

## Evidence and behavior

The December 24 V9 Catalog lists all four views on sheet 2. Pages 24 and 25 show the sequence and page 111 pairs the sender and poster. Earlier page references follow the V9 Reconciliation, pp. 12–13. R09 and R13 govern the flow. D10 and the December 21 type rules govern the dark presentation.

| View | Classification and source | What the branch does |
| --- | --- | --- |
| U38 | Merge the Placez entry, V8.1 p. 64, R09. Retire a separate wheel position, R13. Catalog pp. 24–25. | Show the venue on the connection. Keep saved posts, My posts, active and expired posts, source, Pacific date and place filters together in Hub. Older links remain usable. |
| U79 | Restore the private reply, V8.1 p. 68, R09. Keep venue context, V8.1 p. 64. Catalog pp. 24–25. | The reply identifies the original post and recipient without a public name. Save & back preserves a draft in this tab under the member and post. The body stays out of addresses and history. |
| R2 | Restore the receipt, V8.1 p. 68, R09. Catalog pp. 24 and 111. | The receipt uses the stored reply and links to its specific conversation. A retry after a lost acknowledgement returns the same receipt once. No share action appears on the receipt. |
| MZ1 | Keep the author view, V9 p. 24, R09. Modernize the private list, Rev15 p. 47. Catalog pp. 111 and 145. | Only the poster gets this list. Each row shows the latest visible incoming message for one person and opens that conversation. No public reply count or private text in push previews. |

## Recovery and test boundaries

- Catalog pp. 144 and 147 cover board loading, retry and empty results. A failed submission keeps the form values. A failed reply keeps the draft. The date filter can be cleared, as in Rev15 p. 48 and Catalog p. 146. Filtering uses the existing feed and adds no second network request.
- Catalog p. 145 covers private-list loading, empty and retry. The post stays attached when a request fails. An expired note remains readable. Its author can renew it for 30 days.
- The browser scenarios use disposable accounts and a local application database. Only the selected public venue is used for the place handoff. The optional map control is inherited from the existing composer. The replacement map is separate.
- The browser and server tests exercise in-app delivery and notification payloads. They do not send real device pushes. Drafts do not synchronize across devices.
