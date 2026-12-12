import { strict as assert } from "node:assert";
import test from "node:test";
import { eventForecastTarget } from "./eventWeather";
import { fetchPortlandWeather } from "./portlandWeather";
import { pacificTodayDate } from "@shared/missedConnections";

const now = Date.parse("2026-10-31T15:00:00Z");
const occurrence = {
  dateStart: "2026-11-01T05:00:00Z", lat: 45.52, lng: -122.68, address: null,
  isPublic: true, isPrivate: false, isHouseParty: false, status: "LIVE",
};

test("each flyer uses the start's Portland date and only the 16-day outlook across DST", () => {
  const target = (dateStart: string) => eventForecastTarget({ ...occurrence, dateStart }, now);
  assert.equal(target(occurrence.dateStart)?.date, "2026-10-31");
  assert.equal(target("2026-11-01T23:00")?.date, "2026-11-01");
  assert.equal(target("2026-11-15T23:00")?.date, "2026-11-15");
  for (const date of ["2026-10-30", "2026-11-16", "none"]) assert.equal(target(date), null);
});

test("local events share Hub weather, external public venues only use approximate regions", () => {
  const remote = {...occurrence, lat: 47.601, lng: -122.336};
  assert.equal(eventForecastTarget(occurrence, now)?.area, null);
  assert.deepEqual(eventForecastTarget(remote, now)?.area, [47.6, -122.3]);
  assert.equal(eventForecastTarget({...remote, lat:null, lng:null},now), null);
  for(const override of [{isPublic:false},{isPrivate:true},{isHouseParty:true},{status:"HIDDEN"}]) {
    assert.equal(eventForecastTarget({...remote,...override},now), null);
  }
});

test("forecast excludes unknown days, preserves winter temperatures and skips estimates", async t => {
  const today = Date.parse(pacificTodayDate());
  const dates = Array.from({length:16},(_,i)=>new Date(today + i*86400000).toISOString().slice(0,10));
  const original = globalThis.fetch;
  t.after(()=>{globalThis.fetch=original;});
  globalThis.fetch = async () => Response.json({
    daily_units:{temperature_2m_max:"°F"},daily:{
      time:dates,temperature_2m_max:dates.map(()=>33),temperature_2m_min:dates.map(()=>23),
      weather_code:dates.map((_,i)=>i===12?null:71),
    },
  });
  const weather = await fetchPortlandWeather();
  assert.equal(weather.forecast.length,7);
  assert.equal(weather.eventForecast?.length,15);
  assert.equal(weather.eventForecast?.at(-1)?.iso,dates[15]);
  assert.equal(weather.eventForecast?.at(-1)?.icon,"snow");
  assert.ok(!weather.eventForecast?.some(row=>row.iso===dates[12]));
  globalThis.fetch = async ()=>new Response(null,{status:503});
  assert.equal((await fetchPortlandWeather()).eventForecast,undefined);
});
