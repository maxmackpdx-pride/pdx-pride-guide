import { strict as assert } from "node:assert";
import { test } from "node:test";
import { safeMapReturnTo } from "./authReturn";
test("OAuth map return keeps filters and excludes external redirects", () => {
  assert.equal(safeMapReturnTo("/map?type=event"), "/map?type=event");
  for (const path of ["//evil.example/map", "https://evil.example/map", "/map/../admin", "/map\\evil", "/map\r\nLocation:evil", "/dashboard", null]) assert.equal(safeMapReturnTo(path), undefined);
});

import { publicItemPath, rememberItem, takeItem } from "./authReturn";

test("Google receives an opaque marker for a shared card and only its tab can resume once", () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) } as Storage;
  const callback = rememberItem("/needz?resource=Community+Center&token=secret#private", storage, 100)!;
  assert.match(callback, /^\/\?authResume=[0-9a-f]{32}$/);
  assert.equal(safeMapReturnTo(callback), callback);
  assert.ok(!JSON.stringify([...data]).includes("secret"));
  assert.ok(!JSON.stringify([...data]).includes("private"));
  assert.equal(takeItem(callback, storage, 200), "/needz?resource=Community+Center");
  assert.equal(takeItem(callback, storage, 201), undefined);
  const late = rememberItem("/boardz?board=gigz&post=9", storage, 300)!;
  assert.equal(takeItem(late, storage, 300 + 16 * 60_000), undefined);
});

test("Only known item paths can be resumed, and signed map returns keep gathering IDs", () => {
  for (const allowed of ["/directory/5/venue", "/events/55?chat=1", "/boardz?board=gigz&post=9", "/outzide/share/beach"]) {
    assert.equal(publicItemPath(allowed), allowed);
  }
  for (const invalid of ["//evil.example/events", "https://evil.example/directory", "/admin", "/api/auth/google", "/events/../../admin", "/events\\evil"]) {
    assert.equal(publicItemPath(invalid), undefined);
  }
  assert.equal(safeMapReturnTo("/map?mode=afterz&gathering=42"), "/map?mode=afterz&gathering=42");
  assert.equal(safeMapReturnTo("/?authResume=https://evil.example"), undefined);
});

test("Home B resumes only its public drawer and Placez type through a one-time marker", () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v), removeItem: (k: string) => data.delete(k) } as Storage;
  for (const path of ["/b", "/b?drawer=eventz", "/b?drawer=placez",
    "/b?drawer=placez&type=cafe", "/b?drawer=placez&type=bar", "/b?drawer=placez&type=restaurant"]) {
    const callback = rememberItem(path + (path.includes("?") ? "&" : "?") + "q=private&token=secret#hidden", storage)!;
    assert.match(callback, /^\/\?authResume=[0-9a-f]{32}$/);
    assert.equal(safeMapReturnTo(callback), callback);
    assert.equal(safeMapReturnTo(path), undefined);
    assert.doesNotMatch(JSON.stringify([...data]), /private|secret|hidden/);
    assert.equal(takeItem(callback, storage), path);
    assert.equal(takeItem(callback, storage), undefined);
  }
  assert.equal(publicItemPath("/b/?drawer=eventz&type=bar&event=3"), "/b?drawer=eventz");
  assert.equal(publicItemPath("/b?drawer=placez&type=bar%26next%3Dadmin"), "/b?drawer=placez");
  assert.equal(publicItemPath("/b?drawer=unknown&type=bar"), "/b");
  for (const path of ["/b/private", "//evil.example/b", "/b/../admin"]) assert.equal(publicItemPath(path), undefined);
});

test("Every B world can resume with only public category selectors", () => {
  assert.equal(publicItemPath("/b?drawer=boardz&board=giftz"), "/b?drawer=glitz&board=giftz");
  const routes = ["hub", "placez", "afterz", "outzide", "zaydark", "mizzed", "ridez", "houz", "needz", "gigz", "glitz", "scenez", "eventz"];
  for (const room of routes) {
    const path = "/b?drawer=" + room;
    assert.equal(publicItemPath(path + "&q=someone&invite=secret&lat=45&returnTo=/admin"), path);
  }
  for (const query of ["needz&q=rent", "outzide&sub=beach", "gigz&intent=hiring", "houz&intent=forming", "glitz&board=giftz&intent=iso"]) {
    const path = "/b?drawer=" + query;
    assert.equal(publicItemPath(path + "&email=private#hidden"), path);
  }
});

import { builderHref, builderRooms, readBuilder, type BuilderName } from "./discoveryRooms";

test("B builders resume in their own room without saving draft data or destinations", () => {
  for (const builder of Object.keys(builderRooms) as BuilderName[]) {
    const href = builderHref(builder);
    const url = new URL(href, "https://www.zaylist.com");
    assert.equal(url.searchParams.get("drawer"), builderRooms[builder] === "boardz" ? "glitz" : builderRooms[builder]);
    assert.equal(readBuilder(builderRooms[builder], url.searchParams.get("builder")), builder);
    assert.equal(publicItemPath(href + "&draft=private&recipient=12&lat=45&lng=-122&next=/admin"), href);
    assert.equal(readBuilder(null,builder),null);
  }
  assert.equal(builderHref("giftz", "grab"), "/b?drawer=glitz&board=giftz&intent=grab&builder=giftz");
  assert.equal(builderHref("gigz", "hiring"), "/b?drawer=gigz&intent=hiring&builder=gigz");
  assert.equal(builderHref("housing", "managed"), "/b?drawer=houz&intent=managed&builder=housing");
  assert.equal(builderHref("housing", "private"), builderHref("housing"));
  for (const value of ["placez", "constructor", "__proto__", "/admin", "eventz%26next%3Dadmin"]) {
    assert.equal(publicItemPath("/b?drawer=hub&builder="+value), "/b?drawer=hub");
  }
});

import { accountMenuHref } from "./discoveryRooms";

test("B menu stays in the same app, and sign-in only retains public views", () => {
  for (const [href,expected] of [
    ["/dashboard?edit=profile","/b?drawer=hub&builder=profile"],
    ["/hub?tab=deck","/b?drawer=hub&tab=deck"],
    ["/hub?tab=work","/b?drawer=hub&tab=work"],
    ["/hub?tab=admin","/b?drawer=hub&tab=admin"],
    ["/gigz","/b?drawer=gigz"], ["/sellz","/b?drawer=glitz&board=sellz"],
    ["/mizzed","/b?drawer=mizzed"], ["/giftz","/b?drawer=glitz&board=giftz"],
    ["/dashboard?section=settings","/dashboard?section=settings"],
  ]) {
    assert.equal(accountMenuHref("/b",href),expected);
    assert.equal(accountMenuHref("/b/",href),expected);
    assert.equal(accountMenuHref("/",href),expected);
    assert.equal(accountMenuHref("/boardz",href),href);
  }
  assert.equal(publicItemPath("/b?drawer=afterz&event=74&invite=abc"),"/b?drawer=afterz");
  assert.equal(publicItemPath("/b?drawer=hub&tab=work"),"/b?drawer=hub");
  assert.equal(publicItemPath("/b?drawer=hub&tab=admin"),"/b?drawer=hub");
  assert.equal(publicItemPath("/b?drawer=hub&tab=deck&recipient=1"),"/b?drawer=hub&tab=deck");
  assert.equal(publicItemPath("/b?drawer=eventz&view=posters&uid=78"),"/b?drawer=eventz&view=posters");
  assert.equal(publicItemPath("/b?drawer=eventz&view=private&uid=78"),"/b?drawer=eventz");
});
