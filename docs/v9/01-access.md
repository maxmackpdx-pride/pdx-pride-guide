# V9 Access

The account entry opens above the current drawer. A visitor can explore without creating an account. Signing in returns the visitor to the public item they opened. First profile setup uses the public name, bio and pronouns. It never assigns or displays a ZayDark alias.

## Screen decisions

The V9 Catalog contact sheet is on page 2. The Project Brief shows one full screen per page on pages 3–9. The crosswalk uses the December 22 rulings and answers, the December 23 review decisions, and the Access reconciliation on pages 7–8. The December 21 title, action and body type rules apply throughout.

| Screen | Classification and earlier evidence | V9 catalog pages | Branch behavior |
| --- | --- | --- | --- |
| A01 Your account | Keep, Rev15 pp. 11 and 88, V8.1 p. 140, R05 | 9–10 | Guest chooser in MobileLip. Join, account help, log in or explore Hub. |
| A02 Welcome back | Keep, Rev15 pp. 11 and 88, V8.1 p. 140, R05 | 9, 12 | Username or email, Google, recovery and desktop phone pairing. Private admin context is excluded from the public return link. |
| A03 Your account | Keep, Rev15 pp. 11 and 88, V8.1 p. 140, R05 | 10 | Username, optional display name and email or Google. |
| A04 Create a password | Keep, Rev15 pp. 11 and 88, V8.1 p. 140, R05 | 10–11 | Password confirmation, visibility control and an eight-character minimum for new or reset passwords. Existing logins keep working. |
| A05 Set up your profile | Modernize, V8.1 pp. 211–212, Dec 22 answer 2 and Dec 23 D2 | 10–11, 13 | FirstProfile saves the display name, bio and pronouns. A member can go to account settings or return to the open drawer. Private alias setup belongs at People. |
| A06 Forgot password | Restore, Rev15 p. 11 and login recovery, R05 | 12 | Request a reset and return to login or settings. The request acknowledgement is the same for known and unknown addresses. |
| A07 Account settings | Merge, UI pp. 82 and 84, V8.1 pp. 18–21 and 57, Dec 22 account scope | 11, 22 | HubSettings brings profile, location privacy, password recovery and the return to the public profile together. Placez and Needz can open without requesting GPS. |

## Verification boundary

- The browser checks in `script/v9-access-browser.test.mjs` use temporary accounts and an isolated local server. They cover account entry, actual password registration, profile persistence, a new login, return to the selected Sellz drawer, the recovery entry and area browsing at 320 and 402 pixels.
- `server/accessJourney.test.ts` and `shared/authReturn.test.ts` check password policy, session lifetime, the first Google profile signal, and one-use same-tab returns. `script/v9-device-login-browser.test.mjs` checks desktop pairing. `script/account-return-browser.test.mjs` checks back navigation and the signed-out notification gate.
- The Google provider and delivery of reset email require separate external verification. The local tests do not send email or sign into Google.
- Catalog pages 133–136 describe reconstructed signup, location, card rail and world-selector states. Signup is handled by AuthModal. Area browsing is checked without GPS. The shared rail, selector and device-location state matrix belongs to the shell checks. These screens do not establish production availability.
