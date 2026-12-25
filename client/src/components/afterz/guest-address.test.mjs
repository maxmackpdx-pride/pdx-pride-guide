import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { build } from "esbuild";

// Render the real component against a local, synthetic room. Only the server
// response grants access, no matter how much time passes on the client.
test("a confirmed Afterz guest sees stable actions, a gated reveal and prompt removal", {
  skip: !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && "Set PLAYWRIGHT_CHROMIUM_EXECUTABLE",
  timeout: 45_000,
}, async (t) => {
  const { outputFiles } = await build({
    write: false, bundle: true, outdir: "out", jsx: "automatic",
    loader: { ".woff": "dataurl", ".woff2": "dataurl", ".webp": "dataurl" },
    external: ["/assets/*", "/fonts/*", "/brand/*"],
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: process.cwd(), loader: "tsx", contents: `
      import { createRoot } from "react-dom/client";
      import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
      import "./client/src/fonts.css";
      import "./client/src/components/ds/tokens/colors.css";
      import "./client/src/components/ds/tokens/typography.css";
      import "./client/src/components/demo-b/NightWorld.css";
      import "./client/src/components/afterz/invitations.css";
      import "./client/src/components/afterz/room.css";
      import { CatalogRow } from "./client/src/components/catalog/CatalogRow";
      import { MessageCircle, CalendarPlus, LogOut } from "lucide-react";
      import AfterzPrivateLocation from "./client/src/components/afterz/AfterzPrivateLocation";
      const client = new QueryClient();
      window.refresh = () => client.invalidateQueries();
      createRoot(document.querySelector("main")).render(
        <QueryClientProvider client={client}>
          <AfterzPrivateLocation host={false} path="/sample" userId={1}
            neighborhood="Kerns, Portland" instructions="Ring the tiny bell.">
            <div id="actions" className="az-room-actions">
              <CatalogRow icon={MessageCircle} title="Party chat" detail="Room members only"/>
              <CatalogRow icon={CalendarPlus} title="Add a private stop" detail="Friends see only the time."/>
              <button className="az-room-leave"><LogOut size={20}/>Leave gathering</button>
            </div>
          </AfterzPrivateLocation>
        </QueryClientProvider>
      );`,
    },
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--disable-gpu", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  t.after(() => browser.close());
  for (const width of [402, 380, 320]) {
    const page = await browser.newPage({ viewport: { width, height: 874 }, serviceWorkers: "block", reducedMotion: "reduce" });
    page.setDefaultTimeout(6_000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const unlocksAt = Date.parse("2026-11-13T23:45:00-08:00");
    const data = {
      serverTime: unlocksAt - 59000, expiresAt: unlocksAt + 86400000, unlocksAt,
      locked: true, location: null,
    };
    let denied = false;
    await page.route("**/*", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/sample/chat/location") return route.fulfill(denied ? { status: 403 } : { json: data });
      if (path !== "/") return route.abort();
      return route.fulfill({ contentType: "text/html", body: `
        <style>
          body{margin:0;background:black;color:white}
          *{box-sizing:border-box}
          button{border:0;background:transparent}
          .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
        </style>
        <div class="b-night"><div class="afterz-drawer"><div class="afterz-invite-sheet">
          <main class="afterz-room"></main>
        </div></div></div>` });
    });
    await page.goto("http://127.0.0.1/");
    for (const file of outputFiles) {
      if (file.path.endsWith(".css")) await page.addStyleTag({ content: file.text });
      else await page.addScriptTag({ content: file.text });
    }
    const card = page.locator(".az-guest-address");
    const action = page.locator(".az-guest-directions");
    const note = page.getByText("Ring the tiny bell.");
    const refresh = () => page.evaluate(() => window.refresh());
    const capture = async name => {
      if (process.env.V9_SCREENSHOTS) await page.locator("main").screenshot({
        path: join(process.env.V9_SCREENSHOTS, "az-address-" + name + "-" + width + ".png"),
      });
    };
    const fit = () => card.evaluate(el => el.scrollWidth <= el.clientWidth && document.documentElement.scrollWidth <= innerWidth);
    await page.getByRole("timer").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const actionY = () => page.locator("#actions").evaluate(el => el.getBoundingClientRect().top);
    const top = await actionY();
    assert.ok(await fit());
    assert.equal(await action.evaluate(el => el.offsetHeight), 52);
    assert.ok(await action.isDisabled());
    assert.match(await action.textContent(), /11:45/);
    assert.equal(await note.count(), 0);
    await capture("locked");

    // Even a clock at zero cannot authorize sharing.
    data.serverTime = unlocksAt;
    await refresh();
    await page.getByText("Checking access…").waitFor();
    assert.equal(await note.count(), 0);
    assert.equal(await page.getByRole("link").count(), 0);
    data.locked = false;
    data.location = { address: "918 NE Ember Ave", lat: null, lng: null };
    await refresh();
    await note.waitFor();
    assert.ok(await fit());
    assert.equal(await actionY(), top);
    assert.equal(await action.evaluate(el => el.offsetHeight), 52);
    assert.equal(await action.getAttribute("href"), "/sample/chat/location/directions");
    assert.equal(await action.evaluate(el => getComputedStyle(el).letterSpacing), "0.96px");
    await capture("revealed");
    denied = true;
    await refresh();
    await page.getByRole("alert").waitFor();
    assert.equal(await note.count(), 0);
    assert.equal(await page.getByRole("link").count(), 0);
    assert.equal(await page.getByText("918 NE Ember Ave").count(), 0);

    denied = false;
    data.location = null;
    await page.getByRole("button", { name: /try again/i }).click();
    await page.getByText(/hasn’t added/).waitFor();
    assert.equal(await page.getByRole("link").count(), 0);
    data.location = { address: "X".repeat(240), lat: null, lng: null };
    data.expiresAt = data.serverTime + 1200;
    await refresh();
    await page.getByRole("link").waitFor();
    assert.ok(await fit());
    await page.getByText("This room has closed.").waitFor();
    assert.equal(await page.getByRole("link").count(), 0);
    assert.equal(await note.count(), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
});
