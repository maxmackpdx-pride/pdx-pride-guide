# V9 Needz

A person can look for food, health care, housing help or peer support without signing in. The safety question stays available while sign-in, Food Finder or the community directory is unavailable. Opening help never places a call. A directory entry describes a service. It cannot confirm stock, intake, appointments or room availability.

## Evidence and behavior

The V9 Catalog places these ten views on sheet 4 and sequences them on pages 54–57. The reconciliation on pages 25–26 cites the December 22 rulings and the earlier walkthrough. The V8 references below use the visible page numbers of the 639-page Mobile Walkthrough. The Project Brief uses its own W numbering. The app uses the catalog’s flower art, dark surfaces, acid green #2BFF00, Barlow body copy, uppercase Semi Condensed titles and 700-weight actions at .06em. Book 03 and the December 21 typography ruling apply throughout.

| View | Classification and source | What the review branch implements |
| --- | --- | --- |
| U43 | Modernize, V8 pp. 336–339, R02. Catalog pp. 54–57. | Four wide choices lead to food, health, housing or support. The safety link, service search, region filter, saved items, guided starts and other categories remain available. Retire Placez-only entry. |
| U140 | Keep, V8 pp. 337, 342–343, R02 and R03. Catalog sheet 4. | Needz opens its own map on the existing shared canvas. Only publicly mapped services can supply a point. A service with a withheld address can still be found in the directory. |
| U115 | Merge, V8 pp. 338–339, R02 and R28. Catalog p. 54. | Mobile and desktop share a ZIP search for pantries, meals, produce and SNAP. Legacy ZIP links prefill the field. An explicit search sends only the ZIP, type and page as search parameters. No location prompt. Changing the ZIP clears the previous result. |
| U116, U117 | Keep, V8 pp. 340–341, R28. Catalog p. 54. | Review provider hours, service area and visit notes, then ask about availability, what to bring and the entrance. Back returns to the same search. Older results are marked. No reservation is made. |
| U118 | Modernize, V8 pp. 342, 344–345, R02. Catalog p. 57. | Check clinic office hours and open the full provider card. Missing hours or source checks are unknown. Walk-in availability needs a provider response. |
| U119, ND1 | Restore, V8 pp. 350–351, 357–358, R41. Catalog p. 55. | Compare peer services, review intake, accessibility and paperwork questions and choose a contact. An account setup link opens support separately so the original form stays in place. |
| U120 | Keep, V8 p. 359, R41. Catalog p. 56. | Immediate help opens directly. A 911 call action appears before the extended support list loads. Text coverage is qualified. 988, local support and the return to services remain available. |
| U121 | Merge, V8 pp. 342, 354–355, R02. Catalog p. 57. | The region filter separates Oregon and Vancouver referrals. The housing page links to waiting lists, benefits, eviction resources and regional directories. A separate action opens the Haüz rental search. |

## Earlier behavior and recovery

- Keep the wider directory, V8 pp. 346–356 and Brief W271–276, R02. Food, youth, community, family, legal and peer services remain discoverable. Sample providers, 555 numbers and fictional hours belong only in test fixtures or the earlier guide.
- Restore source and availability context, Brief W279, R41. Hours and source check dates can be unknown. A provider’s page and contact information are separate from a confirmed appointment. There is no automatic intake request.
- Keep guest access through account entry and a delayed session response, Brief W277–278 and W496, R41. A local help action shares no form data with the provider. The ZIP is removed from navigation links. Changing worlds or closing the drawer can end a search.
- Modernize empty, loading and retry states, Catalog pp. 170–171, Rev15 p. 62 and the earlier Directory implementation. A failed community feed leaves the local providers and safety door in place. Food Finder also has its own retry, direct provider search and dated fallback.
- The regional filter recognizes 97xxx and 986xx ZIP prefixes, preserving the existing Southwest Washington service area around Vancouver. Food Finder determines whether a ZIP has listings. The result count measures matches in that source.

## Source checks and limits

The handoff uses [Oregon Food Bank](https://foodfinder.oregonfoodbank.org/), the [211info service-area notice](https://www.211info.org/2026/01/sw-washington-211-services/), [Washington 211](https://wa211.org/), [Home Forward](https://www.homeforward.org/waitlists/), [OHP housing benefits](https://www.oregon.gov/oha/hsd/ohp/pages/housing.aspx) and [Portland eviction resources](https://www.portland.gov/phb/rental-services/eviction-help-renters). Source checks cover the public pages, not individual eligibility or current intake.

Published hours were compared with [Bywater](https://www.bywaterhealth.com/appointment-booking), [Prism](https://www.prismhealth.org/), [Marie Equi](https://www.marieequi.center/) and [TransPonder](https://www.transponderoregon.org/contact-us). The emergency copy follows [911.gov](https://www.911.gov/calling-911/frequently-asked-questions/) and [988 Lifeline](https://988lifeline.org/).

The browser tests use local data and inspect contact destinations without sending messages, placing calls or creating a service request. The map checks cover camera and marker behavior on a local style. External tiles, physical GPS, live stock and live provider API responses are unverified. Replacement maps remain separate.
