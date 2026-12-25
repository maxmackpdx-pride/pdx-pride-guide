import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build } from "esbuild";

// Both real entry points use the same consent form. Only the session, unrelated
// widgets and the server are fixtures. Assert the actual outgoing JSON.
test("Afterz U23–28, U66–68 and AF3: consent, guest identity, withdrawal and decline", {
  skip: !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && "Set PLAYWRIGHT_CHROMIUM_EXECUTABLE",
  timeout: 60_000,
}, async t => {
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
        import NightAfterz from "@/components/demo-b/NightAfterz";
        const client = new QueryClient();
        window.refresh = () => client.invalidateQueries();
        createRoot(document.querySelector("main")).render(
          <QueryClientProvider client={client}>
            <NightAfterz/>
          </QueryClientProvider>
        );`,
    },
    plugins: [{
      name: "guest-fixtures",
      setup(b) {
        b.onResolve({ filter: /^@\/(context\/(AuthContext|InboxSheetContext)|components\/(AuthModal|dock\/DockDrawer|GatheringLocation|plans\/FriendPlans))$/ },
          ({path}) => ({path,namespace:"fixture"}));
        b.onLoad({filter:/.*/, namespace:"fixture"}, () => ({contents:`
          export const useAuth=()=>({user:{id:2, displayName:"Jordan"}});
          export const useInboxSheet=()=>({openSheet:(opts,el)=>{window.sheet=opts;window.trigger=el;}});
          export default function Mock(){return null}
          export const ArrivalAlerts=()=>null, GatheringLocation=()=>null, AddPrivateStop=()=>null;`}));
      },
    }],
  });
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args: ["--disable-gpu", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"],
  });
  t.after(() => browser.close());
  for (const invite of [false, true]) {
    const page = await browser.newPage({ viewport: { width: invite ? 320 : 402, height: 874 }, serviceWorkers: "block" });
    page.setDefaultTimeout(5000);
    const errors = [], posts = [];
    page.on("pageerror", e => errors.push(e.message));
    const path = "/api/afterz/gatherings/party";
    const room = { id:"party", title:"After the Show", hostName:"Alex", role:"guest", neighborhood:"Kerns",
      closesAt:Date.now()+86400000, guestProfile:"zaylist", houseRules:"No photos" };
    await page.route("**/*", route => {
      const req = route.request(), url = new URL(req.url()).pathname;
      if (url === "/") return route.fulfill({contentType:"text/html", body:`
        <style>*{box-sizing:border-box}body{margin:0;background:black}</style>
        <main class="b-night" data-night="afterz"></main>`});
      if (url === "/api/afterz/gatherings") return route.fulfill({json:invite ? [room] : []});
      if (url === "/api/afterz/nights") return route.fulfill({json:[]});
      if (url === "/api/afterz/discovery") return route.fulfill({json:{confirmed:true}});
      if (url === path && req.method() === "GET") return route.fulfill({json:room});
      if (req.method() === "POST" && (url === path+"/request" || url === path+"/leave")) {
        const data = req.postDataJSON();
        posts.push([url.slice(path.length), data]);
        room.role = url.endsWith("/request") ? "pending" : data.pass ? "passed" : "guest";
        return route.fulfill({json:{status:room.role}});
      }
      return route.abort();
    });
    await page.goto("https://localhost/?gathering=party&tab=going");
    for (const file of outputFiles) {
      if (file.path.endsWith(".css")) await page.addStyleTag({ content:file.text });
      else await page.addScriptTag({ content:file.text });
    }
    const button = name => page.getByRole("button",{name});
    const age = page.getByRole("checkbox",{name:/18 or older/i});
    const rules = page.getByRole("checkbox",{name:/house rules/i});
    const alias = page.getByPlaceholder("Type an alias");
    const warning = page.getByText("Enter a name to send your request.");
    const submit = button(/get on the zay/i);
    const count = n => page.getByText(n+" / 2",{exact:true}).waitFor();
    const refresh = () => page.evaluate(() => window.refresh());
    const withdraw = button(/withdraw request/i);
    const checks = {confirmed18:true,agreeRules:true};
    await page.getByText("No photos",{exact:true}).waitFor();
    await page.getByText("What Alex will see",{exact:true}).waitFor();
    if (invite) {
      await button(/^pass$/i).click();
      await page.getByText(/you passed/i).waitFor();
      assert.deepEqual(posts.shift(),["/leave",{pass:true}]);
    }
    await count(0);
    assert.equal(await warning.count(),0);
    await alias.focus();
    await alias.blur();
    await warning.waitFor();
    assert.equal(await alias.getAttribute("aria-describedby"),await warning.getAttribute("id"));
    await alias.fill("Fox");
    assert.equal(await warning.count(),0);
    assert.ok(await submit.isDisabled());
    await age.check();
    await count(1);
    assert.ok(await submit.isDisabled());
    await rules.check();
    await count(2);
    assert.ok(await submit.isEnabled());
    await alias.fill("   ");
    await alias.blur();
    await warning.waitFor();
    assert.ok(await submit.isDisabled());
    await button(/share my profile/i).click();
    assert.equal(await warning.count(),0);
    await page.getByText("Jordan",{exact:true}).waitFor();
    assert.ok(await submit.isEnabled());
    await button(/use an alias/i).click();
    assert.equal(await page.getByText("Jordan").count(),0);
    assert.ok(await submit.isDisabled());
    await alias.fill(" Fox ");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await submit.click();
    await withdraw.waitFor();
    const notifications = button(/check notifications/i);
    await notifications.click();
    assert.deepEqual(await page.evaluate(()=>window.sheet),{view:"alerts",account:"personal"});
    assert.ok(await notifications.evaluate(el=>el===window.trigger));
    assert.deepEqual(posts.shift(),["/request",{...checks,profileConsent:"alias",privateCard:{alias:"Fox"}}]);
    await withdraw.click();
    await count(0);
    assert.deepEqual(posts.shift(),["/leave",{}]);
    assert.equal(await alias.inputValue(),"");
    assert.equal(await warning.count(),0);

    await age.check();
    await rules.check();
    await button(/share my profile/i).click();
    room.houseRules = "No extra guests";
    await refresh();
    await count(1);
    assert.ok(await submit.isDisabled());
    await rules.check();
    await submit.click();
    await withdraw.waitFor();
    assert.deepEqual(posts.shift(),["/request",{...checks,profileConsent:"zaylist"}]);
    await withdraw.click();
    await count(0);
    assert.deepEqual(posts.shift(),["/leave",{}]);

    room.guestProfile = "zaydark";
    room.houseRules = "";
    await refresh();
    await button(/share a zaydark card/i).click();
    assert.equal(await alias.inputValue(),"");
    assert.equal(await page.getByText("Jordan").count(),0);
    await age.check();
    assert.ok(await submit.isDisabled());
    await alias.fill("Midnight");
    await submit.click();
    await withdraw.waitFor();
    assert.deepEqual(posts, [["/request",{confirmed18:true,agreeRules:false,profileConsent:"zaydark",
      privateCard:{alias:"Midnight",interests:"",bio:""}}]]);
    room.role = "declined";
    await refresh();
    await page.getByText(/host declined your request/i).waitFor();
    assert.equal(await button(/withdraw request|party chat|get on the zay|check notifications/i).count(),0);
    await button(/back to invitations/i).click();
    assert.equal(await button(/^invites$/i).getAttribute("aria-pressed"),"true");
    assert.equal(new URL(page.url()).searchParams.has("gathering"),false);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
