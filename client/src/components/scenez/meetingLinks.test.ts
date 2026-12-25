import test from "node:test";
import assert from "node:assert/strict";
import type { CommunityEvent } from "@shared/community";
import { sceneLink, selectMeeting } from "./meetingLinks";

const show = (day: number): CommunityEvent => ({
  id: 900, title: "Night market", venueName: "East lawn", posterImageUrl: null, url: "/events/900",
  dateStart: `2026-12-${day}T03:30:00Z`, dateEnd: `2026-12-${day}T05:00:00Z`,
});

test("a meetup link resolves by Portland occurrence even if the device is a day ahead", () => {
  const days = [show(24), show(25)];
  const { searchParams: query } = new URL(sceneLink("north+west", days[1], true), "http://localhost");
  assert.equal(query.get("community"), "north+west");
  assert.equal(query.get("date"), "2026-12-24");
  assert.equal(query.get("editMeetup"), "1");
  assert.equal(selectMeeting(days, query.get("meetup"), query.get("date")), days[1]);
  assert.equal(selectMeeting(days, "900", null), undefined);
  assert.equal(selectMeeting(days, "900", "2026-12-25"), undefined);
  assert.equal(selectMeeting(days, "900.0", "2026-12-24"), undefined);
  assert.equal(selectMeeting(days.slice(0, 1), "900", null), days[0]);
  assert.equal(sceneLink("north", days[0]).includes("editMeetup"), false);
});
