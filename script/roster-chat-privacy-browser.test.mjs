import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const base = "/api/hub/roster-chats/events/31";

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test("mobile roster rechecks membership on open and discards a previous account's pending history and draft", async t => {
  const bundle = await build({
    absWorkingDir: root,
    stdin: {
      resolveDir: root,
      loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { QueryClientProvider } from "@tanstack/react-query";
        import { AuthProvider, useAuth } from "@/context/AuthContext";
        import { queryClient } from "@/lib/queryClient";
        import RosterChat from "@/components/zaylist/RosterChat";
        function Fixture() {
          const {refreshUser, user} = useAuth();
          return <><p>Account {user?.id}</p>
            <button onClick={refreshUser}>Refresh account</button>
            <button onClick={() => queryClient.invalidateQueries({predicate: q => q.queryKey.includes("messages")})}>Refresh history</button>
            <RosterChat kind="events" id={31}/></>;
        }
        createRoot(document.getElementById("root")).render(
          <QueryClientProvider client={queryClient}><AuthProvider><Fixture/></AuthProvider></QueryClientProvider>
        );`,
    },
    loader: { ".css": "empty" },
    bundle: true,
    write: false,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  });
  t.after(() => browser.close());
  const page = await browser.newPage({viewport: {width: 402, height: 874}, isMobile: true, hasTouch: true});
  page.setDefaultTimeout(6000);
  let account = 1;
  let member = true;
  let holdAccess, holdHistory;
  let historyReads = 0;
  await page.route("https://roster.test/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/") return route.fulfill({contentType: "text/html", body: '<meta name="viewport" content="width=device-width"><div id="root"></div><script src="/fixture.js"></script>'});
    if (path === "/fixture.js") return route.fulfill({contentType: "text/javascript", body: bundle.outputFiles[0].text});
    if (path === "/api/auth/session") return route.fulfill({json: {id: account, username: "member" + account}});
    if (path === base) {
      const allowed = member;
      if (holdAccess) await holdAccess.promise;
      return route.fulfill(allowed
        ? {json: {owner: false, automatic: true, role: "staff", pending: false, mode: "combined", rooms: ["combined"]}}
        : {status: 404});
    }
    if (path === base + "/rooms/combined") {
      const identity = account;
      ++historyReads;
      if (holdHistory && identity === 1) await holdHistory.promise;
      return route.fulfill({json: {items: [{id: 1, username: "staff", body: "Private history for member " + identity}]}});
    }
    return route.fulfill({status: 404});
  });

  await page.goto("https://roster.test/");
  await page.getByText("Account 1", {exact: true}).waitFor();
  const toggle = page.locator("summary", {hasText: "Team chat"});
  const history = page.getByRole("list", {name: "Recent messages"});
  await toggle.click();
  await history.getByText("Private history for member 1", {exact: false}).waitFor();
  await toggle.click();
  await history.waitFor({state: "detached"});

  member = false;
  holdAccess = deferred();
  const recheck = page.waitForRequest(request => new URL(request.url()).pathname === base);
  await toggle.click();
  await recheck;
  assert.equal(await history.count(), 0);
  assert.equal(await page.getByRole("textbox", {name: "Team message"}).count(), 0);
  assert.equal(historyReads, 1);
  holdAccess.resolve();
  await page.getByText("Roster chat is unavailable.").waitFor();
  assert.equal(historyReads, 1);

  await toggle.click();
  member = true;
  const delayedGrant = deferred();
  holdAccess = delayedGrant;
  const earlierCheck = page.waitForRequest(request => new URL(request.url()).pathname === base);
  await toggle.click();
  const earlierRead = await earlierCheck;
  const abandoned = page.waitForEvent("requestfailed", {predicate: request => request === earlierRead});
  await toggle.click();
  await abandoned;

  member = false;
  holdAccess = undefined;
  await toggle.click();
  await page.getByText("Roster chat is unavailable.").waitFor();
  delayedGrant.resolve();
  assert.equal(historyReads, 1);

  await toggle.click();
  member = true;
  await toggle.click();
  await history.getByText("Private history for member 1", {exact: false}).waitFor();
  await page.getByRole("textbox", {name: "Team message"}).fill("Member one's unfinished note");

  holdHistory = deferred();
  const oldRequest = page.waitForRequest(request => new URL(request.url()).pathname === base + "/rooms/combined");
  await page.getByRole("button", {name: "Refresh history"}).click();
  const previousRead = await oldRequest;
  const cancelled = page.waitForEvent("requestfailed", {predicate: request => request === previousRead});
  account = 2;
  await page.getByRole("button", {name: "Refresh account"}).click();
  await page.getByText("Account 2", {exact: true}).waitFor();
  await cancelled;
  holdHistory.resolve();
  assert.equal(await history.count(), 0);
  await toggle.click();
  await history.getByText("Private history for member 2", {exact: false}).waitFor();
  assert.equal(await history.getByText("Private history for member 1", {exact: false}).count(), 0);
  assert.equal(await page.getByRole("textbox", {name: "Team message"}).inputValue(), "");
});
