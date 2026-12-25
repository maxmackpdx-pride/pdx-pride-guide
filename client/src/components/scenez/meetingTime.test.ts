import test from "node:test";
import assert from "node:assert/strict";
import type { CommunityEvent } from "@shared/community";
import { meetingTime, meetingNotice } from "./meetingTime";

const start = "2026-12-29T18:00:00";
const meetup: CommunityEvent = {
  id: 42,
  title: "Tuesday run",
  dateStart: start,
  dateEnd: "2026-12-29T19:00:00",
  venueName: "Park",
  posterImageUrl: null,
  url: "/events/42/tuesday-run",
  meetup: {
    postId: 83,
    eventId: 42,
    dateStart: start,
    meetingPoint: "Main notice board",
    arrivalCue: "Wait by the board.",
    authorName: "Jo",
    updatedAt: "2026-12-25T00:00:00Z",
  },
};

test("U105 keeps the Portland day and start for a visitor whose device is already on Wednesday", () => {
  const before = Date.parse("2026-12-30T01:59:59Z");
  assert.deepEqual(meetingTime(meetup, before), {
    day: "Tuesday, Dec 29",
    time: "6:00 PM",
    live: false,
    ended: false,
  });
  const zoned = { ...meetup, dateStart: "2026-12-30T02:00:00Z", dateEnd: "2026-12-30T03:00:00Z" };
  assert.deepEqual(meetingTime(zoned, before), meetingTime(meetup, before));
});

test("U108 begins at the actual start, ends at the closing time, and never invents a missing duration", () => {
  const active = Date.parse("2026-12-30T02:00:00Z");
  assert.equal(meetingTime(meetup, active)?.live, true);
  assert.equal(meetingTime(meetup, active + 3600000)?.live, false);
  assert.equal(meetingTime(meetup, active + 3600000)?.ended, true);
  assert.equal(meetingTime({ ...meetup, dateEnd: "" }, active)?.live, false);
  assert.equal(meetingTime({ ...meetup, dateStart: "2027-03-14T02:30:00" }), null);
});

test("An old meeting point never follows the group into a new occurrence or event", () => {
  assert.equal(meetingNotice(meetup), meetup.meetup);
  assert.equal(meetingNotice({ ...meetup, id: 100 }), null);
  assert.equal(meetingNotice({ ...meetup, dateStart: "2027-01-05T18:00:00" }), null);
  assert.equal(meetingNotice({ ...meetup, meetup: null }), null);
});
