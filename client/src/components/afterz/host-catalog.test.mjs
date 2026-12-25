import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { chromium } from "playwright";
import { build } from "esbuild";

// Test the actual Afterz list and forms using synthetic HTTP responses.
// Neither image requests nor account data can leave this browser.
test("Afterz U22, U60–64, U144–145 and AF4 keep event waypoints public and room details private", {
  skip: !process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && "Set PLAYWRIGHT_CHROMIUM_EXECUTABLE",
  timeout: 90_000,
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
        import "./client/src/components/ds/tokens/rooms.css";
        import "./client/src/components/demo-b/NightWorld.css";
        import "./client/src/components/afterz/invitations.css";
        import NightAfterz from "./client/src/components/demo-b/NightAfterz";
        createRoot(document.querySelector("main")).render(
          <QueryClientProvider client={new QueryClient()}>
            <div className="b-night" data-night="afterz"><NightAfterz/></div>
          </QueryClientProvider>
        );
      `,
    },
    plugins: [{
      name: "afterz-fixtures",
      setup(b) {
        b.onResolve({ filter:/^@\/(lib\/queryClient|context\/(AuthContext|InboxSheetContext)|components\/(afterz\/(AfterzInvitations|NightDrawer)|AuthModal))$/ },
          ({ path }) => ({ path, namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          contents: `
            export const base="/api/afterz/gatherings";
            export const useAuth=()=>({user:{id:1,username:"guest"}});
            export const useInboxSheet=()=>({openSheet:()=>{}});
            export const useAfterzNights=()=>({data:window.testNights,isSuccess:true});
            export const privateRead=async (url,signal)=> (await fetch(url,{signal})).json();
            export const apiRequest=(method,url,data)=>fetch(url,{method,body:JSON.stringify(data)});
            export const parseApiError=()=> "Try again.";
            export const readableStatus={host:"Hosting",accepted:"Approved",pending:"Pending"};
            export default function Mock(){return null}
          `,
        }));
      },
    }],
  });
  const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    args:["--disable-gpu", "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"]});
  t.after(() => browser.close());
  for (const width of [320,402]) {
    const page = await browser.newPage({viewport:{width,height:874}, serviceWorkers:"block", hasTouch:true, isMobile:true});
    const errors = [];
    page.on("pageerror", e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    const room = {id:"test",role:"host",title:"After the Show",hostName:"Alex",closesAt:Date.now()+86400000,
      plan:{door:{placeType:"house", neighborhood:"Kerns", startsAt: Date.now()+60000}, bring:[]}};
    let mine = [room, { ...room,id:"guest",title:"Friday Night",role:"guest",hostName:"Riley" }];
    let posted;
    await page.route("**/*", async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/") return route.fulfill({contentType:"text/html", body:`
        <meta name="viewport" content="width=device-width,initial-scale=1"><style>
        *{box-sizing:border-box}body{margin:0;background:var(--z-oled)}button{border:none;background:none;color:inherit;padding:0}
        </style><main></main>`});
      if (path === "/api/afterz/gatherings/test") return route.fulfill({json:{
        ...room, houseRules:"No photos", capacity:30, instructions:"Private bell", requests:[{username:"private"}],
      }});
      if (path === "/api/afterz/gatherings" && route.request().method()==="POST") {
        posted=route.request().postDataJSON();
        return route.fulfill({json:{id:"created"}});
      }
      if (path === "/api/afterz/gatherings") return route.fulfill({json:mine});
      if (path === "/api/afterz/discovery") return route.fulfill({json:{confirmed:true}});
      if (path === "/api/afterz/eligible-events") return route.fulfill({json:[]});
      if (path === "/api/afterz/vip") return route.fulfill({json:{members:[]}});
      return route.abort();
    });
    const mount = async (nights=[]) => {
      await page.goto("https://localhost/?tab=invites");
      await page.evaluate(data=>{window.testNights=data},nights);
      for (const file of outputFiles) {
        if (file.path.endsWith(".css")) await page.addStyleTag({content:file.text});
        else await page.addScriptTag({content:file.text});
      }
    };
    const shot = async name => {
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow "+width);
      if (process.env.V9_SCREENSHOTS) {
        // Let the native tap highlight fade before capturing a still.
        await page.waitForTimeout(320);
        await page.screenshot({path:join(process.env.V9_SCREENSHOTS,"afterz-"+name+"-"+width+".png")});
      }
    };
    const btn=name=>page.getByRole("button",{name});
    await mount();
    await btn(/^open invite$/i).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await shot("invites");
    await btn(/^info$/i).tap();
    await page.getByRole("heading",{name:/^door or area\?$/i}).waitFor();
    await page.getByRole("heading",{name:/^public venue$/i}).waitFor();
    await page.getByRole("heading",{name:/^private gathering$/i}).waitFor();
    await shot("info");
    await btn(/^back to invites$/i).tap();
    await btn(/^open invite$/i).waitFor();
    await btn(/^host$/i).tap();
    await btn(/^house/i).tap();
    const button=btn(/^host now$/i);
    const css=await button.evaluate(el=>{
      const s=getComputedStyle(el);
      return [s.fontFamily.split(",")[0],s.fontWeight,s.textTransform,s.letterSpacing,s.height];
    });
    assert.deepEqual(css,['"Barlow Semi Condensed"','700','uppercase','0.96px','52px']);
    await shot("start");
    await button.tap();
    assert.equal(await page.getByLabel("Place type").inputValue(),"house");
    await shot("host-editor");
    await btn(/^back$/i).tap();
    await btn(/reuse rules/i).tap();
    await btn(/copy rules/i).waitFor();
    await shot("copy-rules");
    await btn(/copy rules/i).tap();
    const houseRules=page.getByRole("textbox",{name:/^house rules/i});
    assert.equal(await houseRules.inputValue(),"No photos");
    assert.match(await houseRules.evaluate(el=>getComputedStyle(el).fontFamily),/^"?Barlow"?,/);
    assert.equal(await page.getByLabel("Max Spots").inputValue(),"30");
    assert.equal(await page.getByLabel("Door instructions",{exact:true}).inputValue(),"");
    assert.equal(await page.getByLabel("Neighborhood",{exact:true}).inputValue(),"");
    assert.equal(await page.getByPlaceholder("Name your Afterz").inputValue(),"");
    await shot("new-draft");
    await page.getByPlaceholder("Name your Afterz").fill("New night");
    await page.getByRole("switch",{name:"Alcohol"}).tap();
    for (const tag of ["No extra guests","Knock twice","No shoes"]) {
      await page.getByLabel("Custom house rule").fill(tag);
      await btn(/add tag/i).tap();
    }
    assert.equal(await page.getByLabel("Custom house rule").count(),0);
    await page.locator(".az-rules").evaluate(el=>el.scrollIntoView({block:"center"}));
    await shot("host-rules");
    await btn(/review invite/i).tap();
    await page.getByRole("checkbox",{name:/18 or older/i}).check();
    const pending=page.waitForResponse(r=>r.url().endsWith("/gatherings")&&r.request().method()==="POST");
    await btn(/create afterz/i).tap();
    await pending;
    assert.equal(posted.capacity,30);
    assert.equal(posted.houseRules,"No photos\nAlcohol allowed\n• No extra guests\n• Knock twice\n• No shoes");
    for (const field of ["requests","invitees","instructions","address","neighborhood","eventId","permissions","guestProfile"]) assert.equal(field in posted,false);

    mine=[];
    await mount();
    await page.getByRole("heading",{name:/^no invitations yet$/i}).waitFor();
    await page.getByText(/@guest/).waitFor();
    assert.equal(await page.getByRole("link",{name:/^back to hub$/i}).getAttribute("href"),"/b?drawer=hub");
    assert.equal(await page.getByRole("alert").count(),0);
    await shot("empty-invites");

    const event={...room,id:"linked",role:"accepted",attendanceConfirmed:true,venue:"Velvet Room",eventId:23,
      eventTitle:"Spring Show",occurrence:"2026-12-24",lat:45.52,lng:-122.67};
    await mount([
      event,
      {...event,id:"held",title:"Withheld",eventId:24,venue:"Hidden venue",lat:null,lng:null},
      {...event,id:"bad",title:"Invalid point",eventId:25,lat:91},
      {...event,id:"blank",title:"Unnamed",eventId:26,venue:" "},
      {...event,id:"pending",title:"Waiting",eventId:27,role:"pending",attendanceConfirmed:false},
    ]);
    const entrance=btn(/^public entrance/i);
    const map=page.getByRole("link",{name:/^event map$/i});
    await page.getByRole("article",{name:"Waiting"}).waitFor();
    assert.equal(await entrance.count(),0);
    await btn(/^going$/i).tap();
    await entrance.waitFor();
    assert.equal(await entrance.count(),1);
    assert.equal(await entrance.locator(".wp--eventz").count(),1);
    assert.equal(await entrance.getAttribute("aria-expanded"),"false");
    assert.equal(await map.count(),0);
    await entrance.tap();
    assert.equal(await entrance.getAttribute("aria-expanded"),"true");
    await page.getByRole("heading",{name:/^velvet room$/i}).waitFor();
    assert.equal(await map.getAttribute("href"),"/placez/map?mode=mapz&event=23&mapRoom=eventz");
    assert.equal(await page.locator('a[href*="&event="]').count(),1);
    assert.equal(await page.getByText("Hidden venue").count(),0);
    await shot("public-entrance");
    await entrance.tap();
    assert.equal(await map.count(),0);
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
