// Run the built mobile app with a deterministic directory and delayed venue.
// All requests stay on the local preview. No device location or live writes.
import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const output = process.env.V9_SCREENSHOTS;
const member = {id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};

// Use fixture IDs outside the production venue artwork registry.
function listing(id,name,photo,description,lat,changes={}) {
  return {id,name,description,lat,lng:-122.67,type:"restaurant",active:true,status:"OPEN",
    address:id+" NE Broadway, Portland, OR",neighborhood:"Portland",imageUrl:"/placez-photos/"+photo+".webp",
    hours:"Daily 5pm-11pm",isFollowing:false,upcomingEvents:[],gigs:[],...changes};
}
const sidecar = listing(7007,"Sidecar","kann","Dinner and drinks",45.524);
const hall = listing(7001,"Alder Hall","echo-theater","Live music and gallery",45.52,{
  type:"venue",hours:null,gigs:[{id:1,title:"Opening DJ"}],
  upcomingEvents:[{id:45,title:"Phase",dateStart:"2030-05-19T04:00:00Z",dateEnd:"2030-05-19T06:00:00Z"},
    {id:46,title:"Echo",dateStart:"2030-05-19T05:00:00Z",dateEnd:"2030-05-19T06:00:00Z"}],
});
const gallery = {id:2,name:"East Studio",type:"Gallery",entrance:"East entrance, blue gallery door"};
const places = [hall,sidecar,
  listing(30,"Holocene","echo-theater","Music venue",45.53,{type:"venue",imageUrl:"/placez-six/Holocene-hero-720.webp",
    spotted:[{id:8,title:"On the dance floor"}]}),
  listing(5,"Eagle Portland","badlands","Bar",45.53,{type:"bar",imageUrl:"/placez-six/Eagle-Portland-hero-720.webp",
    gigs:[{id:6,title:"Friday shift"}]}),
  listing(7104,"Ember Room","the-nest-lounge","Dinner until 10 PM",45.528,{hours:"Daily 4pm-10pm"}),
  listing(7201,"Juniper","either-or","Small plates",45.529),
  listing(7270,"City Café","nova-pdx","Breakfast",45.525,{hours:"Daily 8am-11am"}),
  listing(7390,"West Kitchen","badlands","Dinner",45.56),
];

for (const width of [320,402]) test("Placez dinner, recovery and building directory at "+width,{
  timeout:180000,skip:(!baseURL || process.env.LOCAL_PREVIEW!=="1") && "Use an isolated local preview",
},async t => {
  assert.match(baseURL,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page = await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    serviceWorkers:"block",timezoneId:"America/Los_Angeles",reducedMotion:"reduce"});
  const errors = [], writes = [];
  let releaseDetail, offline = true, attempts = 0;
  const gate = new Promise(resolve => {releaseDetail=resolve;});
  t.after(async()=>{
    releaseDetail();
    if (!t.passed) {
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1150));
      if (output) await page.screenshot({path:join(output,"placez-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[],"discovery must never book a table or edit a venue");
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(25000);
  page.on("pageerror",err => errors.push(err.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  await page.route("**/api/**",async route => {
    const request=route.request(), path=new URL(request.url()).pathname;
    if (request.method() !== "GET") {
      if (/\/directory|reserv|booking/.test(path)) writes.push(path);
      return route.fulfill({json:{ok:true}});
    }
    if (path === "/api/directory/"+sidecar.id) {
      attempts++;
      await gate;
      if (offline) return route.fulfill({status:503,json:{error:"Please try again."}});
    }
    const dir = /^\/api\/directory\/(\d+)(\/rooms)?$/.exec(path);
    if (dir) {
      const place = places.find(p => p.id===Number(dir[1]));
      if (!place) return route.fulfill({status:404,json:{error:"Unknown venue."}});
      return route.fulfill({json:dir[2] ? {rooms:place.id===hall.id ? [
        {id:3,name:"Main room",type:"Stage",entrance:"Lobby",eventIds:[45]},
        {id:4,name:"Small room",type:"Stage",entrance:"Side door",eventIds:[46]},gallery] : []} : place});
    }
    const fixtures = {
      "/api/directory":places,"/api/auth/session":member,"/api/home/stats":{},
      "/api/hub/feed":{items:[],nextCursor:null},"/api/hub/workspace":{events:[],venues:[],personal:{}},
      "/api/hub/deck":{events:[],places:[]},"/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
    };
    return route.fulfill({json:fixtures[path] ?? []});
  });
  const drawer=page.locator("#pzr"), list=drawer.locator("#pzrList"), detail=page.locator("#pzrDetail[open]");
  const screen=id=>page.locator('[data-placez="'+id+'"]');
  const card=name=>drawer.getByRole("button",{name:"View details for "+name,exact:true});
  const ids=()=>list.locator("[data-pzr-id]").evaluateAll(cards=>cards.map(el=>Number(el.dataset.pzrId)).sort());
  const shot=async(id,scope=screen(id))=>{
    await scope.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await scope.locator("img.pzr-photo").evaluateAll(images=>Promise.all(images.map(img=>img.decode())));
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1), id+" fits the viewport");
    if (output) await page.screenshot({path:join(output,"placez-"+id+"-"+width+".png")});
  };
  await page.goto("/b?drawer=placez&type=restaurant",{waitUntil:"domcontentloaded"});
  await card(sidecar.name).waitFor();
  await page.locator(".mobile-home__grip").press("ArrowUp");
  await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  const filters=screen("U70");
  await drawer.getByRole("button",{name:"Dinner filters",exact:true}).click();
  await filters.getByLabel("Near",{exact:true}).selectOption(String(hall.id));
  await filters.getByLabel("Within",{exact:true}).selectOption("1");
  const time = filters.getByLabel("Dinner time");
  await time.fill("2030-05-18T14:30");
  await filters.getByText(/No matching places/i).waitFor();
  await filters.getByRole("button",{name:/^Clear filters$/i}).waitFor();
  await time.fill("2030-05-18T18:30");
  await filters.getByRole("button",{name:"3",exact:true}).click();
  const apply=filters.getByRole("button",{name:/^Show 3 places$/i});
  await apply.waitFor();
  await filters.evaluate(el=>el.scrollIntoView({block:"start"}));
  await shot("U70");
  await apply.click();
  const picked=[sidecar.id,7104,7201];
  for (const size of ["wide","small"]) {
    await drawer.locator(".pzr-sizes").getByRole("button",{name:new RegExp(size+" cards","i")}).click();
    assert.equal(await list.getAttribute("data-size"),size);
    assert.deepEqual(await ids(),picked);
    await screen("U3").evaluate(el=>el.scrollIntoView({block:"start"}));
    await shot("U3"+size,list);
  }
  const original=await list.elementHandle();
  await card(sidecar.name).click();
  assert.match(await screen("PL4").innerText(),/alder hall/i);
  await shot("PL4");
  releaseDetail();
  assert.match(await screen("PL5").innerText(),/alder hall/i);
  await shot("PL5");
  const before=attempts;
  offline=false;
  await screen("PL5").getByRole("button",{name:/Try again/i}).click();
  await detail.locator("h2").filter({hasText:sidecar.name}).waitFor();
  assert.equal(attempts,before+1);
  assert.doesNotMatch(await detail.innerText(),/table.*reserved/i);
  const more=detail.getByRole("button",{name:/more dinner picks/i});
  await more.waitFor();
  await shot("U4",detail);
  await more.click();
  await detail.waitFor({state:"hidden"});
  await card(sidecar.name).waitFor();
  assert.ok(await original.evaluate(el=>el.isConnected),"original Placez results stay mounted");
  assert.equal(await list.getAttribute("data-size"),"small");
  assert.deepEqual(await ids(),picked);
  assert.match(await screen("U3").innerText(),/alder hall/i);
  for (const [name,id] of [["Ember Room","U71"],["Juniper","U72"]]) {
    await card(name).click();
    await detail.locator("h2").filter({hasText:name}).waitFor();
    await more.waitFor();
    await shot(id,detail);
    await more.click();
    await detail.waitFor({state:"hidden"});
  }
  // A second discovery in the same drawer opens only the venue's public rooms.
  await drawer.getByRole("button",{name:"Clear dinner filters",exact:true}).click();
  await drawer.locator('[data-pzr-cat="all"]').click();
  await card(hall.name).click();
  const directory=detail.getByRole("button",{name:/^Building directory$/i});
  await directory.click();
  const east=detail.getByRole("button",{name:/East Studio/i});
  assert.match(await east.innerText(),/east entrance, blue gallery door/i);
  await detail.getByRole("link",{name:/Opening DJ/i}).waitFor();
  assert.match(await detail.getByRole("button",{name:/Main room/i}).innerText(),/Phase/i);
  assert.match(await detail.getByRole("button",{name:/Small room/i}).innerText(),/Echo/i);
  await shot("U76");
  await east.click();
  await detail.locator("h2").filter({hasText:gallery.name}).waitFor();
  await detail.getByText(gallery.entrance,{exact:true}).waitFor();
  await shot("U75");
  await directory.click();
  await detail.getByRole("button",{name:/^Compare shows$/i}).click();
  const show=detail.getByRole("link",{name:/Phase/i});
  assert.equal(await show.getAttribute("href"),"/events/45");
  assert.match(await show.innerText(),/9:00 PM/i);
  assert.match(await show.innerText(),/Main room/i);
  const echo=detail.getByRole("link",{name:/Echo/i});
  assert.match(await echo.innerText(),/Small room.*10:00 PM/i);
  await shot("compare",detail);
  await detail.locator(".pzr-d-close").click();
  await detail.waitFor({state:"hidden"});
  for (const [name,id,action,target] of [
    ["Holocene","U73",/Mizzed at Holocene/i,"mizzed%3A8"],
    ["Eagle Portland","U74",/Browse Gigz/i,"gigz%3A6"],
  ]) {
    await card(name).click();
    await detail.locator("h2").filter({hasText:name}).waitFor();
    const link=detail.getByRole("link",{name:action});
    assert.ok((await link.getAttribute("href")).includes(target));
    if(id==="U73")await detail.getByRole("button",{name:/Pick again/i}).waitFor();
    await shot(id,detail);
    await detail.locator(".pzr-d-close").click();
    await detail.waitFor({state:"hidden"});
  }
  const map=drawer.locator(".pzr-links").getByRole("link",{name:"Mapz",exact:true});
  assert.match(await map.getAttribute("href"),/mapRoom=placez/);
});
