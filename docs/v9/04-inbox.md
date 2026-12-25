# V9 Inbox

Open Inbox from the mobile drawer. The three tabs separate decisions you can make, requests you are waiting on and conversations. The bell leads to the same underlying work. Reading it leaves a decision pending.

## Evidence and behavior

The December 24 V9 Catalog lists eight views on sheet 2. Pages 26–29 show the flows, page 112 pairs the roles and pages 148–149 cover recovery. The earlier references follow V9 Reconciliation pp. 14–15. D7 and D8 govern the separate group pick and personal attendance. The December 21 type rules and Book 03 apply to all eight views.

| View | Classification and source | What the branch does |
| --- | --- | --- |
| U9 | Merge incoming requests, V8.1 p. 429, R10 and D10. Keep pickup review, V8.1 p. 437, R40. Catalog pp. 26–27. | Needs your answer links to current invitations, ballots, RSVPs, work and pickup changes. Completed requests disappear on refresh. A partial load failure offers retry while other sources remain available. |
| U80 | Merge outgoing requests, V8.1 p. 429, R10 and D10. Catalog pp. 26 and 112. | Your asks shows outstanding requests and plans. Before a ballot closes, a vote is private. At close the count uses joined members. A driver can review the exact proposal and cannot answer for a rider. |
| U81 | Merge conversation history, V8.1 p. 429, R10 and D10. Keep recovery, Rev15 p. 75. Catalog pp. 26 and 148–149. | Messages groups personal threads and joined chats. Search, received, sent and archived filters remain available. Loading, empty and failure states have separate copy. A retry keeps the message identifier. |
| R1 | Restore draft context within merged conversations, V8.1 p. 429, R10 and D10. Catalog p. 26. | Show the recipient or original post before resuming. Check the viewer and destination on return. Direct replies, new personal messages, Mizzed and supported listing composers keep text in this tab. Opening the draft never sends it. |
| U19 | Keep pickup decision, V8.1 p. 437, R40. Catalog p. 27. | Compare original and proposed pickup and reminder times in Pacific time. Only accepting moves them. Keeping preserves both. The seat version protects a newer proposal. |
| IN1 | Restore failed delivery, V9 walkthrough p. 353, D10. Catalog p. 28. | A failed Inbox notice can be retried without repeating a saved plan or ride action. Reject an obsolete notice and check eligibility again. A second transport failure keeps the retry available. |
| B16, B18 | Modernize manager approval, V8.1 p. 432, D10. Catalog p. 29. | A pending request opens the same application as Platform Administration. The server checks authority again before opening and at decision time. An owner who returns after someone else acted gets updated status. |

## Checks and limits

- The small and large phone tests use deterministic API fixtures against the built app. They cover the two pickup responses, owner handoff, notice failure and retry, drafts and a failed direct reply. A separate listing test covers Sellz, a Gigz quote and a Haüz chat request, including changes of member and recipient.
- Local database tests cover the actual plan, ride, application and delivery rules. IN1 handles in-app notices for friend invitations, ballots, attendance prompts and ride changes. No live device delivery or real owner action was attempted.
- Drafts store text in tab storage. They do not carry attachments or synchronize across devices. Staff replies stay in memory inside the active staff thread. A browser test delays a failed reply until another editor is open and checks that neither staff thread overwrites a personal draft with the same identifier. The listing test stops before sending.
