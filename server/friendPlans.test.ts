import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import express from "express";
import Database from "better-sqlite3";
import { decisionHref, isDecisionContext } from "@shared/decisionInbox";
import { pushCategoryForContext } from "@shared/pushCategories";
import { parsePacificDateTime } from "@shared/missedConnections";
import { friendPlansPath, type FriendPlan } from "@shared/friendPlans";
import { registerFriendPlans } from "./friendPlans";
import type { DecisionNotice } from "./decisionInbox";

const at = (time: string) => parsePacificDateTime("2027-02-13T" + time)!;
async function fixture(t: TestContext) {
  const db = new Database(":memory:");
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT,display_name TEXT,status TEXT,shadow_banned INTEGER);
    CREATE TABLE member_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follow_blocks(blocker_user_id INTEGER,blocked_user_id INTEGER);
    CREATE TABLE follows(follower_user_id INTEGER,following_user_id INTEGER);
    INSERT INTO follows VALUES(1,2),(2,1),(1,3),(3,1),(1,4);
    INSERT INTO users VALUES(1,'jordan','Jordan','active',0),(2,'lee','Lee','active',0),
      (3,'sam','Sam','active',0),(4,'pat','Pat','active',0),(5,'suspended','Sam 2','suspended',0);
    CREATE TABLE event_ride_offers(id INTEGER PRIMARY KEY,event_id INTEGER,occurrence TEXT,driver_id INTEGER);
    CREATE TABLE night_ride_plans(offer_id INTEGER PRIMARY KEY,kind TEXT,leave_by INTEGER,departed INTEGER);
    CREATE TABLE event_ride_requests(offer_id INTEGER,rider_id INTEGER,accepted INTEGER);
    CREATE TABLE ride_pickups(offer INTEGER,rider INTEGER,pickup_at INTEGER);
    CREATE TABLE event_ride_needs(event_id INTEGER,occurrence TEXT,rider_id INTEGER,direction TEXT);
    CREATE TABLE ride_needs(id INTEGER PRIMARY KEY,user_id INTEGER,event_id INTEGER,occurrence TEXT,direction TEXT,expires_at INTEGER);
    CREATE TABLE ride_need_responses(need_id INTEGER,driver_id INTEGER,arrived_at INTEGER);
    CREATE TABLE attendances(user_id INTEGER,event_id INTEGER);
    INSERT INTO attendances VALUES(1,22);
  `);
  let clock = at("15:00");
  let roomAccess = true;
  const app = express();
  app.use(express.json());
  const notices: Parameters<DecisionNotice>[0][] = [];
  const shows = [
    { id: 21, title: "Phase", startsAt: at("21:00"), venue: "Alder Hall", day: "SAT", poster: null },
    { id: 22, title: "Echo", startsAt: at("22:00"), venue: "Alder Hall", day: "SAT", poster: null },
  ];
  registerFriendPlans(
    app,
    db,
    (req, res, next) => {
      const userId = Number(req.get("test-user"));
      if (!userId) return res.sendStatus(401);
      Object.assign(req, { session: { userId } });
      next();
    },
    {
      now: () => clock,
      inbox: (n) => {
        notices.push(n);
      },
      catalogue: (day) => day === "2027-02-13" ? shows : [],
      show: (id, day) => (day === "2027-02-13" ? (shows.find((e) => e.id === id) ?? null) : null),
      stopTime: (_db, user, room) => (roomAccess && user === 2 && room === "secret" ? at("23:45") : null),
      sameOrigin: (req) => req.get("origin") === "https://zaylist.test",
      moderate: () => false,
    },
  );
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("Missing test server");
  const url = "http://127.0.0.1:" + addr.port + friendPlansPath;
  async function request(
    user: number,
    path = "",
    body?: unknown,
    expected = 200,
    origin = "https://zaylist.test",
  ) {
    const response = await fetch(url + path, {
      method: body ? "POST" : "GET",
      headers: { "test-user": String(user), origin, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const content = await response.text();
    assert.equal(response.status, expected, path + " " + response.status + " " + content);
    if (expected >= 400) return;
    assert.match(response.headers.get("cache-control") || "", /no-store/);
    return JSON.parse(content);
  }
  const invite = {
    requestId: randomUUID(),
    startsAt: "2027-02-13T18:30",
    city: "Portland",
    name: "Saturday night",
    invitees: [2, 3],
  };
  const create = async () => "/" + (await request(1, "", invite)).id;
  const get = async (u: number): Promise<FriendPlan> => (await request(u))[0];
  const send = { action: "send", events: [21, 22], closesAt: "2027-02-13T17:00" };
  return {
    db,
    request,
    get,
    create,
    invite,
    send,
    notices,
    shows,
    advance: (s: string) => {
      clock = at(s);
    },
    revoke: () => {
      roomAccess = false;
    },
  };
}

test("invites are private, restricted to eligible friends, and retry-safe", async (t) => {
  const { db, request, create, invite, notices, get } = await fixture(t);
  await request(0, "", undefined, 401);
  await request(5, "", undefined, 403);
  await request(1, "", invite, 403, "https://elsewhere.test");
  await request(1, "", { ...invite, invitees: [2, 4] }, 400);
  assert.equal(notices.length, 0);
  assert.deepEqual(await request(1), []);
  assert.deepEqual(await request(1, "/friends?q=ee"), [{ id: 2, name: "Lee" }]);
  const path = await create();
  assert.equal(await create(), path);
  assert.equal(notices.length, 2);
  assert.equal(decisionHref(notices[0].thread), "/b?drawer=hub&plan=" + path.slice(1));
  assert.ok(isDecisionContext(notices[0].context));
  assert.equal(pushCategoryForContext(notices[0].context), "my_events");
  assert.equal(JSON.stringify(notices).includes("Saturday"), false);
  assert.deepEqual(await request(4), []);
  await request(4, path, { action: "join" }, 404);
  await request(2, path, { action: "vote", eventId: 21 }, 404);
  await request(2, path + "/shows", undefined, 404);
  assert.deepEqual((await get(2)).members, []);
  await request(3, path, { action: "decline" });
  assert.deepEqual(await request(3), []);
  await request(3, path, { action: "join" }, 404);
  db.exec("INSERT INTO member_blocks VALUES(2,1)");
  assert.deepEqual(await request(2), []);
  await request(2, path, { action: "join" }, 404);
});

test("U69 to HP2 previews public shows and sends the invitation and ballot exactly once", async (t) => {
  const { request, notices, shows, get, invite, send } = await fixture(t);
  const preview = "/shows?day=2027-02-13";
  await request(0, preview, undefined, 401);
  await request(1, "/shows?day=2027-02-30", undefined, 400);
  await request(1, "/shows?day=2027-02-12", undefined, 400);
  assert.deepEqual(await request(1, preview), shows);
  assert.deepEqual(await request(1, "/shows?day=2027-02-14"), []);
  assert.deepEqual(await request(1), []);
  assert.equal(notices.length, 0);
  const poll = { events: send.events, closesAt: send.closesAt };
  const input = { ...invite, poll };
  for (const invalid of [{ events: [21, 999] }, { events: [21, 21] }, { closesAt: "2027-02-13T21:00" }]) {
    await request(1, "", { ...input, poll: { ...poll, ...invalid } }, 400);
    assert.deepEqual(await request(1), []);
    assert.deepEqual(await request(2), []);
    assert.equal(notices.length, 0);
  }
  const { id } = await request(1, "", input);
  assert.equal((await request(1, "", input)).id, id);
  assert.deepEqual(notices.map(n => n.to), [2, 3]);
  assert.equal(JSON.stringify(notices).includes("Phase"), false);
  assert.equal((await get(2)).poll, null);
  await request(2, "/" + id, { action: "join" });
  assert.deepEqual((await get(2)).poll?.choices.map(c => c.eventId), poll.events);
  await request(2, "/" + id, { action: "vote", eventId: 22 });
  assert.equal((await get(2)).poll?.myVote, 22);
  assert.equal((await get(1)).poll?.myVote, null);
  assert.deepEqual((await get(1)).poll?.choices.map(c => c.votes), [null, null]);
});

test("one ballot per member, server deadline, one group pick, personal answers, creator undo and re-confirm", async (t) => {
  const { db, request, get, create, send, advance, notices } = await fixture(t);
  const path = await create();
  for (const u of [2, 3]) await request(u, path, { action: "join" });
  await request(2, path, send, 404);
  await request(1, path, { ...send, events: [21, 21] }, 400);
  await request(1, path, { ...send, events: [21, 999] }, 400);
  await request(1, path, send);
  await request(1, path, send, 409);
  for (const u of [1, 2, 3]) await request(u, path, { action: "vote", eventId: u === 3 ? 22 : 21 });
  const before = (await get(1)).poll!;
  assert.equal(before.myVote, 21);
  assert.deepEqual(
    before.choices.map((c) => c.votes),
    [null, null],
  );
  await request(1, path, { action: "vote", eventId: 22 }, 409);
  const confirm = { action: "confirm", eventId: 21, revision: 0 };
  await request(2, path, confirm, 409);
  advance("17:00");
  assert.deepEqual(
    (await get(1)).poll!.choices.map((c) => c.votes),
    [2, 1],
  );
  await request(2, path, confirm);
  await request(3, path, { ...confirm, eventId: 22 }, 409);
  assert.deepEqual(
    notices.filter((n) => n.subject === "Confirm your attendance").map((n) => n.to),
    [1, 3],
  );
  assert.deepEqual(
    (await get(1)).members.map((p) => p.attendance),
    ["maybe", "confirmed", "maybe"],
  );
  assert.equal((await get(2)).poll!.needsAnswer, false);
  assert.deepEqual(await request(2, "/prompts"), []);
  assert.deepEqual(await request(1, "/prompts"), [{ id: path.slice(1), revision: 1 }]);
  const answer = { action: "answer", going: true, revision: 1 };
  await request(1, path, { ...answer, member: 3 }, 400);
  await request(1, path, answer);
  assert.equal((await get(3)).poll!.needsAnswer, true);
  assert.deepEqual(await request(1, "/prompts"), []);
  await request(3, path, { ...answer, going: false });
  assert.equal((await get(3)).poll!.needsAnswer, false);
  assert.deepEqual(
    (await get(3)).members.map((p) => p.attendance),
    ["confirmed", "confirmed", "maybe"],
  );
  const undo = { action: "undo", revision: 1 };
  await request(2, path, undo, 403);
  await request(1, path, undo);
  const reset = await get(3);
  assert.equal(reset.poll!.pick, null);
  assert.deepEqual(
    reset.poll!.choices.map((c) => c.votes),
    [2, 1],
  );
  assert.deepEqual(
    reset.members.map((p) => p.attendance),
    ["confirmed", "confirmed", "maybe"],
  );
  assert.equal(reset.poll!.previousPick,21);
  for (const user of [1,2,3]) assert.deepEqual(await request(user,"/prompts"), [{ id:path.slice(1), revision:2 }]);
  await request(1,path,answer,409);
  await request(2,path,{...answer,going:false,revision:2});
  assert.deepEqual(await request(2,"/prompts"),[]);
  assert.deepEqual((await get(1)).members.map(m=>m.attendance),["confirmed","maybe","maybe"]);
  await request(3, path, { ...confirm, revision: 2 });
  assert.equal((await get(3)).poll!.previousPick,null);
  await request(3,path,{...answer,revision:2},409);
  await request(1, path, answer, 409);
  await request(1, path, undo, 409);
  assert.equal((await get(1)).poll!.needsAnswer, true);
  assert.deepEqual(db.prepare("SELECT * FROM attendances").all(), [{ user_id: 1, event_id: 22 }]);
});

test("a shared private stop contains only its time and label and is checked on every read", async (t) => {
  const { request, create, revoke, get } = await fixture(t);
  const path = await create();
  await request(2, path, { action: "join" });
  const stop = { action: "share", gatheringId: "secret" };
  await request(1, path, stop, 403);
  await request(2, path, { ...stop, address: "somewhere" }, 400);
  await request(2, path, stop);
  await request(2, path, stop);
  const plan = await get(1);
  assert.deepEqual(plan.privateStops, [{ at: at("23:45"), label: "Private stop" }]);
  assert.equal(JSON.stringify(plan).includes("secret"), false);
  assert.deepEqual((await get(3)).privateStops, []);
  revoke();
  assert.deepEqual((await get(1)).privateStops, []);
});

test("removed shows cannot be disclosed or chosen and the deadline closes voting", async (t) => {
  const { request, get, create, send, advance, shows } = await fixture(t);
  const path = await create();
  await request(1, path, send);
  await request(2, path, { action: "join" });
  shows.shift();
  assert.equal((await get(2)).poll!.choices[0].show, null);
  await request(2, path, { action: "vote", eventId: 21 }, 409);
  advance("17:00");
  await request(2, path, { action: "vote", eventId: 22 }, 409);
  await request(2, path, { action: "confirm", eventId: 21, revision: 0 }, 409);
});

test("expired invitations and pick reminders stop without changing attendance", async (t) => {
  const { request, get, create, send, advance } = await fixture(t);
  const path = await create();
  await request(1, path, send);
  await request(2, path, { action: "join" });
  advance("17:00");
  await request(1, path, { action: "confirm", eventId: 21, revision: 0 });
  advance("21:00");
  assert.deepEqual(await request(3), []);
  assert.deepEqual(await request(2, "/prompts"), []);
  assert.equal((await get(2)).poll!.needsAnswer, false);
  await request(2, path, { action: "answer", going: true, revision: 1 }, 409);
  assert.equal((await get(2)).members[1].attendance, "maybe");
});

test("Meet there is personal to the current pick and cannot remove, grant or obscure a seat",async t=>{
  const {request,create,send,advance,get,db,notices,shows}=await fixture(t);
  const path=await create();
  await request(2,path,{action:"join"});
  await request(1,path,send);
  advance("17:00");
  await request(2,path,{action:"confirm",eventId:21,revision:0});
  const action={action:"meet-there",eventId:21,startsAt:at("21:00"),revision:1};
  const before=await get(1);
  const count=notices.length;
  await request(3,path,action,404);
  await request(4,path,action,404);
  await request(2,path,{...action,member:1},400);
  await request(2,path,{...action,eventId:22,startsAt:at("22:00")},409);
  await request(2,path,{...action,revision:0},409);
  await request(2,path,{...action,startsAt:at("20:50")},409);
  await request(2,path,action);
  await request(2,path,action);
  assert.equal((await get(2)).poll?.myArrival,"own");
  assert.deepEqual(await get(1),before);
  assert.equal(notices.length,count);
  assert.equal(db.prepare("SELECT * FROM ride_pickups").get(),undefined);
  assert.equal(db.prepare("SELECT * FROM event_ride_requests").get(),undefined);
  assert.deepEqual(db.prepare("SELECT * FROM attendances").all(),[{user_id:1,event_id:22}]);
  db.exec(`INSERT INTO event_ride_offers VALUES(1,21,'2027-02-14',4),(2,21,'2027-02-13',4);
    INSERT INTO night_ride_plans VALUES(2,'home',NULL,NULL);
    INSERT INTO event_ride_requests VALUES(1,2,1),(2,2,1);`);
  assert.equal((await get(2)).poll?.myArrival,"own","Another date and the return ride stay independent");
  db.exec(`INSERT INTO event_ride_offers VALUES(3,21,'2027-02-13',1);
    INSERT INTO event_ride_requests VALUES(3,2,0)`);
  assert.equal((await get(2)).poll?.myArrival,"ride");
  await request(2,path,action,409);
  assert.deepEqual(db.prepare("SELECT accepted FROM event_ride_requests WHERE offer_id=3").get(),{accepted:0});
  db.exec("UPDATE event_ride_requests SET accepted=1 WHERE offer_id=3");
  assert.equal((await get(2)).poll?.myArrival,"ride");
  await request(2,path,action,409);
  assert.deepEqual(db.prepare("SELECT accepted FROM event_ride_requests WHERE offer_id=3").get(),{accepted:1});
  await request(1,path,action,409);
  db.exec("DELETE FROM event_ride_requests WHERE offer_id=3; DELETE FROM event_ride_offers WHERE id=3");
  db.exec("INSERT INTO event_ride_needs VALUES(21,'2027-02-13',2,'arriving')");
  await request(2,path,action,409);
  db.exec("DELETE FROM event_ride_needs");
  db.prepare("INSERT INTO ride_needs VALUES(8,2,21,'2027-02-13','arriving',?)").run(at("21:30"));
  await request(2,path,action,409);
  db.exec("DELETE FROM ride_needs");
  shows[0].startsAt=at("21:20");
  assert.equal((await get(2)).poll?.myArrival,"open");
  await request(2,path,action,409);
  await request(1,path,{action:"undo",revision:1});
  await request(2,path,{action:"confirm",eventId:21,revision:2});
  assert.equal((await get(2)).poll?.myArrival,"open");
  await request(2,path,action,409);
  advance("21:21");
  assert.equal((await get(2)).poll?.myArrival,null);
  await request(2,path,{...action,startsAt:at("21:20"),revision:3},409);
});

test("Hub private plan, both receipts, confirmation, individual replies and undo on phones", {
  skip: !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && "Set PLAYWRIGHT_CHROMIUM_EXECUTABLE for the isolated UI test",
  timeout: 90_000,
}, async t => {
  const { request, notices, advance, get } = await fixture(t);
  const { chromium } = await import("playwright");
  const { build } = await import("esbuild");
  const { outputFiles } = await build({
    bundle: true, write: false, outdir: "out", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    loader: { ".woff": "dataurl", ".woff2": "dataurl" },
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
      import "./client/src/fonts.css";
      import "./client/src/components/ds/tokens/colors.css";
      import "./client/src/components/ds/tokens/typography.css";
      import Host, { PlanHub } from "@/components/plans/FriendPlans";
      const client = new QueryClient();
      window.refresh = () => client.invalidateQueries();
      createRoot(document.querySelector("main")).render(
        <QueryClientProvider client={client}><PlanHub/><Host/></QueryClientProvider>
      );
    ` },
    // Exercise the actual plan and expense endpoints, isolating sign-in and the Ridez handoff.
    plugins: [{ name: "plan-fixtures", setup(builder) {
      builder.onResolve({ filter: /^@\/(context\/AuthContext|components\/events\/EventPlanning)$/ },
        ({path}) => ({path, namespace:"fixture"}));
      builder.onLoad({filter:/.*/, namespace:"fixture"}, () => ({ resolveDir: process.cwd(), loader:"tsx", contents: `
        export function useAuth(){return {user:{id:window.member}}}
        export default function Rides({eventId,occurrenceDate,initialIntent,section}){
          return <output>{[eventId,occurrenceDate,initialIntent,section].join("/")}</output>
        }
      ` }));
    }}],
  });
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--disable-gpu", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"] });
  t.after(() => browser.close());
  const errors: string[] = [];
  const member = async (viewer: number, width: number) => {
    const page = await browser.newPage({ viewport: { width, height: 874 }, isMobile: true,
      reducedMotion: "reduce", serviceWorkers: "block" });
    page.setDefaultTimeout(6_000);
    page.on("pageerror", error => errors.push(error.message));
    await page.clock.setFixedTime(at("15:00"));
    await page.route("**/*", async route => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname === "/") return route.fulfill({ contentType:"text/html", body:
        '<meta name="viewport" content="width=device-width"><style>body{margin:0;background:black}</style><main></main>' });
      if (url.pathname === "/api/ridez/pickups") return route.fulfill({ json: [] });
      if (!url.pathname.startsWith(friendPlansPath)) return route.abort();
      const payload = req.method() === "POST" ? req.postDataJSON() : undefined;
      const status = payload && url.pathname.endsWith("/expenses") ? 201 : 200;
      const json = await request(viewer, url.pathname.slice(friendPlansPath.length) + url.search, payload, status);
      return route.fulfill({ json, status });
    });
    await page.goto("https://localhost/");
    await page.evaluate(id => { (window as any).member = id; }, viewer);
    for (const file of outputFiles) {
      if (file.path.endsWith("css")) await page.addStyleTag({ content: file.text });
      else await page.addScriptTag({ content: file.text });
    }
    const panel = page.getByRole("dialog", { name:"Plan with friends" });
    const check = async (screen: string) => {
      const surface = panel.locator('[data-plan="' + screen + '"]');
      await surface.waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (process.env.V9_SCREENSHOTS) await page.screenshot({
        path: process.env.V9_SCREENSHOTS + "/plan-" + screen + "-" + viewer + "-" + width + ".png",
      });
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), screen + " overflows at " + width);
      for (const [font, weight, caps, tracking, height] of await surface.locator("button.fp-cta").evaluateAll(nodes =>
        nodes.map(el => {
          const css = getComputedStyle(el);
          return [css.fontFamily.split(",")[0].replaceAll('"', ""), css.fontWeight, css.textTransform,
            parseFloat(css.letterSpacing)/parseFloat(css.fontSize), el.getBoundingClientRect().height] as const;
        }))) {
        assert.deepEqual([font, weight, caps], ["Barlow Semi Condensed", "700", "uppercase"]);
        assert.ok(Math.abs(tracking - 0.06) < 0.001 && height >= 44);
      }
    };
    const click = (name: RegExp) => panel.getByRole("button", { name }).click();
    const refresh = () => page.evaluate(() => (window as any).refresh());
    const vote = async (first: boolean) => {
      await check("U10");
      await click(first ? /^Phase/i : /^Echo/i);
      await check(first ? "U11" : "U53");
      await click(/^Submit vote$/i);
      await check("vote-receipt");
      assert.equal((await get(viewer)).poll?.myVote, first ? 21 : 22);
    };
    const ownWay = async () => {
      const card=panel.locator('[data-plan="arrival"]');
      const action=card.getByRole("button",{name:/^I.ll meet you there$/i});
      await action.waitFor();
      await card.evaluate(node=>node.scrollIntoView({block:"center"}));
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
      const appearance=await action.evaluate(node=>{
        const css=getComputedStyle(node);
        return {family:css.fontFamily,weight:css.fontWeight,caps:css.textTransform,
          spacing:parseFloat(css.letterSpacing)/parseFloat(css.fontSize),height:node.getBoundingClientRect().height};
      });
      assert.match(appearance.family,/Barlow Semi Condensed/);
      assert.equal(appearance.weight,"700");
      assert.equal(appearance.caps,"uppercase");
      assert.ok(appearance.height>=44 && Math.abs(appearance.spacing-.06)<.001);
      if(process.env.V9_SCREENSHOTS)await page.screenshot({path:process.env.V9_SCREENSHOTS+"/ridez-own-way-"+width+".png"});
      await action.click();
      const receipt=card.getByRole("status").filter({hasText:"No seat or pickup reminder"});
      await receipt.waitFor();
      await refresh();
      await receipt.waitFor();
      assert.equal((await get(viewer)).poll?.myArrival,"own");
      await card.evaluate(node=>node.scrollIntoView({block:"center"}));
      if(process.env.V9_SCREENSHOTS)await page.screenshot({path:process.env.V9_SCREENSHOTS+"/ridez-own-way-saved-"+width+".png"});
      await card.getByRole("button",{name:/^Find a ride$/i}).waitFor();
    };
    return { page, panel, click, refresh, check, vote, ownWay };
  };
  const creator = await member(1, 402);
  await creator.page.getByRole("button", { name:/^Plan with friends$/i }).click();
  await creator.check("U69");
  await creator.panel.getByLabel("Plan name").fill("Meet at the show");
  await creator.panel.locator('[name=startsAt]').fill("2027-02-13T18:30");
  await creator.click(/^Lee$/i);
  await creator.click(/^Sam$/i);
  await creator.click(/^Choose a show$/i);
  await creator.check("HP2");
  await creator.click(/^Back to the plan$/i);
  assert.equal(await creator.panel.getByLabel("Plan name").inputValue(), "Meet at the show");
  await creator.click(/^Choose a show$/i);
  await creator.click(/^Phase/i);
  await creator.click(/^Echo/i);
  await creator.panel.locator('[name=deadline]').fill("2027-02-13T17:00");
  assert.equal(notices.length, 0);
  await creator.click(/^Send to the group$/i);
  await creator.vote(true);
  await creator.click(/^View results at/i);
  await creator.panel.getByText(/Voting is still open/).waitFor();
  assert.deepEqual(notices.map(n=>n.to),[2,3]);
  const confirmer = await member(2, 320), other = await member(3, 402);
  for (const person of [confirmer, other]) {
    await person.page.getByRole("button", { name:/Meet at the show/i }).click();
    await person.click(/^Join plan$/i);
    await person.vote(person === confirmer);
  }
  await creator.click(/^Close plans$/i);
  await other.click(/^Close plans$/i);
  advance("17:00");
  await confirmer.refresh();
  await confirmer.check("U12");
  await confirmer.click(/^Confirm Phase$/i);
  await confirmer.check("U13");
  assert.equal(await confirmer.panel.getByRole("button", {name:/Unconfirm pick/i}).count(), 0);
  await confirmer.ownWay();
  await confirmer.click(/^Find a ride$/i);
  await confirmer.panel.getByText("21/2027-02-13/need/rides").waitFor();
  await confirmer.click(/^Close Ridez$/i);
  await creator.refresh();
  await other.refresh();
  await creator.check("XMAYBE");
  await other.check("XMAYBE");
  await creator.click(/^Yes, I.m going$/i);
  await creator.check("XYES");
  await creator.ownWay();
  await other.click(/^Stay maybe$/i);
  await other.check("XSTAY");
  assert.deepEqual((await get(1)).members.map(m=>m.attendance), ["confirmed","confirmed","maybe"]);
  assert.equal(await creator.panel.getByRole("link",{name:/My schedule/i}).getAttribute("href"),
    "/b?drawer=hub&tab=schedule&date=2027-02-13");
  await creator.click(/^Shared expenses$/i);
  await creator.click(/^Add expense$/i);
  await creator.panel.getByLabel("Expense name").fill("Dinner");
  await creator.panel.getByLabel("Total amount in dollars").fill("42");
  await creator.click(/^Save expense$/i);
  await creator.panel.getByText(/Your share \$14.00/).waitFor();
  await creator.click(/^Unconfirm pick$/i);
  await creator.check("XUNDO");
  await creator.click(/^Return to results$/i);
  await creator.check("U12");
  assert.deepEqual((await get(1)).poll?.choices.map(c=>c.votes), [2,1]);
  assert.deepEqual(errors, []);
});
