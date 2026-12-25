import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "esbuild";
import { chromium } from "playwright";

// Exercise the shared component with a synthetic deck. No server, profiles,
// external requests or live presence are needed to test the top layer.
test("Swipez keeps the drawer in place and stops on close, Escape and hide", {
  skip: !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && "Set PLAYWRIGHT_CHROMIUM_EXECUTABLE",
  timeout: 60000,
}, async (t) => {
  const { outputFiles } = await build({
    loader:{".woff":"dataurl",".woff2":"dataurl"},
    external:["/assets/*","/fonts/*","/logos/*"],
    bundle: true, write: false, outdir: "out", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      resolveDir: process.cwd(), loader: "tsx",
      contents: `
        import {createRoot} from "react-dom/client";
        import {QueryClient, QueryClientProvider} from "@tanstack/react-query";
        import "./client/src/fonts.css";
        import "./client/src/components/ds/tokens/colors.css";
        import "./client/src/components/ds/tokens/typography.css";
        import "./client/src/components/ds/tokens/rooms.css";
        import "./client/src/components/demo-b/NightWorld.css";
        import "./client/src/components/map-drawers/zaydark-room.css";
        import ZayLive from "./client/src/components/map-drawers/ZayLive";
        createRoot(document.querySelector("main")).render(
          <QueryClientProvider client={new QueryClient()}>
            <div className="b-night" data-night="zaydark" onKeyDown={e=>{
              if (e.key==="Escape") document.body.dataset.escaped="true";
            }}>
              <div className="zd-live-room">
                <ZayLive account={1} name="Jax"/>
              </div>
            </div>
          </QueryClientProvider>
        );`,
    },
    plugins: [{
      name: "isolated-swipez",
      setup(builder) {
        builder.onResolve({filter:/^@\/(lib\/queryClient|components\/profile\/DiscoveryIdentityEditor)$/},
          ({path})=>({path,namespace:"fixture"}));
        builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({
          contents:"export const apiRequest=(method,url)=>fetch(url,{method}); export default function Editor(){return null}",
        }));
      },
    }],
  });
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,args:["--disable-gpu"]});
  t.after(()=>browser.close());
  for(const width of [320,402]){
    const page = await browser.newPage({viewport:{width,height:874},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    page.setDefaultTimeout(4000);
    const actions=[];
    const errors=[];
    page.on("pageerror", e=>errors.push(e.message));
    let optedIn=false;
    await page.route("**/*",async route=>{
      const req=route.request();
      const path=new URL(req.url()).pathname;
      if(path==="/")return route.fulfill({contentType:"text/html",body:
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><main style="transform:translateY(24px);overflow:hidden;height:300px"></main>'});
      if(path==="/api/maps/v1/zaydark/consent")
        return route.fulfill({json:{signedIn:true,adultOptIn:optedIn}});
      if(path!=="/api/maps/v1/zaydark/live")return route.abort();
      const {action}=req.postDataJSON();
      actions.push(action);
      return route.fulfill({json:{
        remaining:20000,swipes:{limit:10,left:action==="pass"?0:9},
        next:action==="pass"?null:{name:action==="like"?"Nico":"Ash",card:action==="like"?"second":"first",answers:action==="like"?["Late nights","Dancing"]:["Coffee","Live shows"]},
        matches:action==="like"?[{name:"Ash",username:"mutual"}]:[],
      }});
    });
    async function mount(){
      await page.goto("https://localhost/");
      for(const file of outputFiles){
        if(file.path.endsWith(".css"))await page.addStyleTag({content:file.text});
        else await page.addScriptTag({content:file.text});
      }
    }
    const consent=page.waitForResponse(/\/consent$/);
    await mount();
    await consent;
    assert.equal(await page.locator(".zl").count(),0);
    assert.deepEqual(actions,[]);
    optedIn=true;
    await mount();
    const enter=page.getByRole("button",{name:/^go live$/i});
    const dialog=page.getByRole("dialog",{name:"Swipez"});
    const stop=dialog.getByRole("button",{name:/^stop live$/i});
    await enter.tap();
    await dialog.waitFor();
    assert.deepEqual(await dialog.boundingBox(),{x:0,y:0,width,height:874});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth&&el.scrollHeight<=el.clientHeight));
    assert.ok(await stop.evaluate(el=>el===document.activeElement));
    assert.equal(await dialog.getByRole("link").count(),0);
    for(const button of await dialog.getByRole("button").all()){
      const box=await button.boundingBox();
      assert.ok(box.width>=44&&box.height>=44);
    }
    const card=await dialog.locator(".zl-card").boundingBox();
    assert.ok(card.width>=width-32&&card.height>400);
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await dialog.evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(0, 0, 0)");
    assert.ok(await dialog.locator(".zl-card").evaluate(el=>getComputedStyle(el).backgroundImage.includes("radial-gradient")));
    if (process.env.V9_SCREENSHOTS) await page.screenshot({path:join(process.env.V9_SCREENSHOTS,"swipez-live-"+width+".png")});
    await page.mouse.move(96,card.y+120);
    await page.mouse.down();
    await page.mouse.move(200,card.y+120);
    await page.mouse.up();
    const match=dialog.getByRole("link",{name:/view profile/i});
    await match.waitFor();
    if (process.env.V9_SCREENSHOTS) await page.screenshot({path:join(process.env.V9_SCREENSHOTS,"swipez-match-"+width+".png")});
    assert.equal(await match.getAttribute("href"),"/u/mutual");
    await dialog.getByRole("button",{name:/^pass$/i}).tap();
    await dialog.getByText(/Out of swipes/).waitFor();
    if (process.env.V9_SCREENSHOTS) await page.screenshot({path:join(process.env.V9_SCREENSHOTS,"swipez-limit-"+width+".png")});
    await page.keyboard.press("Escape");
    await enter.waitFor();
    assert.ok(await enter.evaluate(el=>el===document.activeElement));
    assert.equal(await page.locator("body").getAttribute("data-escaped"),null);
    await enter.tap();
    await stop.tap();
    await enter.waitFor();
    await enter.tap();
    await dialog.waitFor();
    const stopped=page.waitForRequest(r=>r.url().endsWith("/live")&&r.postDataJSON().action==="stop");
    await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
    await stopped;
    await enter.waitFor();
    assert.deepEqual(actions,["start","like","pass","stop","start","stop","start","stop"]);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
