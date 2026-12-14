import assert from "node:assert/strict";
import test from "node:test";
import { eventToEditForm, editFormToApiPayload } from "@/lib/eventEditForm";
import {
  EVENT_TYPE_PICKER_LABELS, jsonTagsToSubmitLabels, submitLabelsToJsonTags,
} from "@shared/eventTypeTags";
import { getMissedConnectionWindow } from "@shared/missedConnections";
import type { Event } from "@shared/schema";
import { calendarTiming, relatedEvents } from "./eventzSchedule";
import type { CalendarItem } from "./EventzCalendar";

test("submission and discovery have the same ordered categories, separate from All and 21+", () => {
  assert.deepEqual(EVENT_TYPE_PICKER_LABELS, [
    "Dance Party", "Karaoke", "Drag", "Live Stage", "Social", "Trivia & Games", "Munches",
    "Support Groups", "Health & Services", "Classes & Workshops", "Wellness & Fitness", "Kink & Play",
    "Leather & Gear", "Arts & Culture", "Markets & Fundraisers", "Dance Classes", "Watch Parties",
    "Dating & Singles", "Crafts & Making", "Food & Meals", "Networking & Practical", "Book Clubs",
    "Vigils & Memorials", "Outdoors", "Bar Social", "Volunteering & Mutual Aid",
  ]);
  assert.deepEqual(jsonTagsToSubmitLabels(submitLabelsToJsonTags(EVENT_TYPE_PICKER_LABELS)), EVENT_TYPE_PICKER_LABELS);
  assert.deepEqual(jsonTagsToSubmitLabels(["KINK", "KINK_PLAY", "DANCE", "DANCE_PARTY", "TRIVIA_GAMES",
    "WELLNESS_FITNESS", "PERFORMANCE", "SEX_POSITIVE", "NUDITY_OK", "21+", "All"]),
    ["Kink & Play", "Dance Party", "Trivia & Games", "Wellness & Fitness", "Live Stage"]);
});

test("editing a historical event keeps earlier aliases and metadata without adding them to the picker", () => {
  const tags = ["BRUNCH", "TRANS", "QTBIPOC", "SEX_POSITIVE", "UNLISTED"];
  const form = eventToEditForm({dateStart:"2026-12-13T14:00",eventTypes:JSON.stringify(tags)} as Event);
  assert.deepEqual(form.selectedTypes, ["Food & Meals"]);
  assert.deepEqual(editFormToApiPayload(form).eventTypes, tags);
  assert.deepEqual(editFormToApiPayload({...form, selectedTypes:["Dance Party"]}).eventTypes, [...tags.slice(1), "DANCE_PARTY"]);
});

test("a timed event with no end retires after a four-hour estimate, preserving scheduled overnight events and Mizzed", () => {
  const event = { dateStart: "2026-12-12T20:00:00", dateEnd: "" };
  const midnight = Date.parse("2026-12-13T08:00:00Z");
  assert.equal(calendarTiming(event, midnight - 1)?.past, false);
  assert.equal(calendarTiming(event, midnight)?.past, true);
  assert.equal(calendarTiming({...event, dateStart: "2026-12-13T04:00:00Z"}, midnight)?.past, true);
  assert.equal(calendarTiming({...event, dateEnd: "2026-12-13T02:00:00"}, midnight)?.past, false);
  assert.equal(calendarTiming({...event, dateEnd: "2026-12-13T02:00:00"}, midnight + 7200000)?.past, true);
  assert.equal(getMissedConnectionWindow(event.dateStart, event.dateEnd, midnight)?.canPost, true);
  // A 10 AM listing with no end has left Upcoming by 2 PM, and shows as happening now before that.
  const morning = { dateStart: "2026-12-13T10:00:00", dateEnd: "" };
  assert.equal(calendarTiming(morning, Date.parse("2026-12-13T21:59:00Z"))?.live, true);
  assert.equal(calendarTiming(morning, Date.parse("2026-12-13T22:00:00Z"))?.past, true);
  // A date-only listing still runs to Pacific midnight.
  assert.equal(calendarTiming({ dateStart: "2026-12-13T00:00:00", dateEnd: "" }, Date.parse("2026-12-14T07:59:00Z"))?.past, false);
});

test("only detail suggestions have a seven-date horizon, including a daylight saving transition", () => {
  const now = Date.parse("2026-03-08T08:00:00Z");
  const rows = ["08", "09", "14", "15", "23"].map((day,id) => {
    const event = {id, dateStart: "2026-03-" + day + "T00:00:00"};
    return {event, key: String(id), ...calendarTiming(event,now)} as CalendarItem;
  });
  assert.equal(rows.filter(row => !row.past).length, 5);
  assert.deepEqual(relatedEvents(rows, rows[0], "2026-03-08").map(row => row.key), ["1","2"]);
  assert.deepEqual(relatedEvents(rows, rows[0], "2026-03-08", ["1"]).map(row => row.key), ["2"]);
});

test("Sunday nights have a single weekend label and keep the Portland night through 2 AM", async () => {
  const {weekendWindow} = await import("./eventzSchedule");
  const start = Date.parse("2026-12-13T18:00:00-08:00");
  assert.equal(weekendWindow("2026-12-13",start-1).night,false);
  assert.deepEqual(weekendWindow("2026-12-13",start),{
    first:"2026-12-11",sunday:"2026-12-13",end:Date.parse("2026-12-14T02:00-08:00"),night:true,
  });
  assert.equal(weekendWindow("2026-12-14",start+7*3600000).first,"2026-12-11");
  assert.equal(weekendWindow("2026-12-14",start+8*3600000).first,"2026-12-18");
  assert.equal(weekendWindow("2026-03-08",Date.parse("2026-03-08T20:00-07:00")).end,Date.parse("2026-03-09T02:00-07:00"));
});
