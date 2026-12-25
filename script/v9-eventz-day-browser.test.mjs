// Isolated UI rehearsal. Fixture writes are intercepted and never sent to an account.
import {chromium} from "playwright";
import {join} from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";
const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW, out=process.env.V9_SCREENSHOTS;
const day="2026-11-14";
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",
  accountStatus:"active",avatarChoice:1,communityStandardsAgreedAt:"2026-10-01T00:00:00Z",
  communityStandardsVersion:"2026-07-15",isAdmin:false,isPrimaryOwner:false};
const plan={id:"6fc182ba-dc55-43ed-949d-be757cd4b802",city:"Portland",name:"Saturday night",creator:{id:912,name:"Jordan"},
  startsAt:Date.parse(day+"T20:00-08:00"),poll:null,invited:false,privateStops:[],
  members:["Jordan","Lee","Sam"].map((name,i)=>({id:912+i,name,status:"joined",attendance:null}))};
const events=[
  [8101,"Phase",14,21,"Alder Hall","Main room","/stock/portland/nightlife.jpg"],
  [8102,"Echo",14,22,"Alder Hall","Small room","/stock/portland/bar.jpg"],
  [8103,"Yes Coach",15,18,"Sanctuary Club",null,"/posters/stank-yes-coach.jpg"],
  [8104,"Trivia Thursdays",19,19,"Badlands",null,"/posters/badlands-trivia.jpg"],
  [8105,"Next Saturday",21,20,"One week later",null,null],
].map(([id,title,d,h,venueName,roomName,posterImageUrl])=>({
  id,title,venueName,roomName,posterImageUrl,dateStart:"2026-11-"+d+"T"+h+":00",dateEnd:"2026-11-"+d+"T23:30",
  dayOfWeek:d===15?"SUN":d===19?"THU":"SAT",address:"123 Sample Street",lat:45.52,lng:-122.67,
  isPublic:true,isPrivate:false,status:"LIVE",admission:id===8104?"FREE":"TICKETED",ageRequirement:"21_PLUS",
  eventTypes:'["DANCE"]',description:id===8104?"Meet your team for trivia.":"Check admission with the host.",
}));
const picks=events.slice(0,2).map(s=>({id:s.id,title:s.title,venue:s.venueName+" · "+s.roomName,
  startsAt:Date.parse(s.dateStart+"-08:00"),poster:s.posterImageUrl,day:s.dayOfWeek}));
for(const width of [320,402])test("Eventz date, vote, public attendance and the shared Flyer Wall at "+width,{
  timeout:205000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Only isolated local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"Asia/Tokyo"});
  const errors=[],writes=[];
  t.after(async()=>{
    if(!t.passed){
      t.diagnostic(page.url()+" "+(await page.locator("body").innerText()).slice(-920));
      if(out)await page.screenshot({path:join(out,"eventz-day-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(45000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.clock.setFixedTime(new Date(day+"T16:36-08:00"));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"])localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  let sent=false,going=false,rejectFirst=true;
  await page.route("**/api/**",route=>{
    const r=route.request(),path=new URL(r.url()).pathname;
    if(r.method()!=="GET"){
      if(path==="/api/friend-plans/"+plan.id){
        writes.push(r.postDataJSON());sent=true;return route.fulfill({json:{id:plan.id}});
      }
      if(path.endsWith("/attendance")){
        if(rejectFirst){rejectFirst=false;return route.fulfill({status:503,json:{error:"No attendance recorded"}});}
        writes.push(path);going=true;return route.fulfill({json:{ok:true}});
      }
      return route.fulfill({json:{ok:true}});
    }
    const poll={revision:1,closesAt:Date.parse(day+"T17:00-08:00"),closed:false,
      choices:picks.map(show=>({eventId:show.id,show,votes:null})),needsAnswer:false,pick:null,myVote:null};
    const fixtures={
      ...Object.fromEntries(events.slice(0,2).map(show=>["/api/events/"+show.id+"/detail",{
        hostGroup:{slug:"dance-club",name:"Dance club",
          meetup:{eventId:show.id,dateStart:show.id===8101?show.dateStart:"2026-11-15T22:00",
            meetingPoint:"Stage left",arrivalCue:"Look for the silver jackets."}},
      }])),
      "/api/auth/session":member,"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
      "/api/events":events,"/api/friend-plans":[{...plan,poll:sent?poll:null}],
      "/api/friend-plans/friends":[{id:913,name:"Lee"}],"/api/friend-plans/shows":picks,
      ["/api/friend-plans/"+plan.id+"/shows"]:picks,"/api/events/mine/check-ins":going?[{eventId:8101}]:[],
    };
    return route.fulfill({json:fixtures[path]??[]});
  });
  const directory=page.getByRole("region",{name:"Eventz directory"});
  const button=(el,name)=>el.getByRole("button",{name});
  async function shot(id,el){
    await el.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await el.evaluate(n=>Promise.all([...n.querySelectorAll("img")].filter(i=>i.loading!=="lazy").map(i=>i.decode().catch(()=>{}))));
    assert.ok(await el.evaluate(n=>n.scrollWidth<=n.clientWidth+1),id+" fits");
    if(out)await page.screenshot({path:join(out,"eventz-"+id+"-"+width+".png")});
  }
  await page.goto("/b?drawer=eventz",{waitUntil:"domcontentloaded"});
  await button(directory,/Add both to vote/i).waitFor();
  await page.locator(".mobile-home__grip").press("ArrowUp");
  await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  await button(directory,/^Tonight$/i).waitFor();
  await shot("U5",directory);
  await button(directory,/^Tomorrow$/i).click();
  await button(directory,/Open Yes Coach/).waitFor();
  await shot("U46",directory);
  await button(directory,/^This week$/i).click();
  assert.equal(await directory.locator(".ez-show-open").count(),4);
  await shot("U47",directory);
  await button(directory,/Choose a date/i).click();
  await shot("U49",directory);
  await button(directory,/^Tonight/i).click();
  for(const [title,id] of [["Phase","U6"],["Echo","U7"]]){
    await button(directory,new RegExp("Open "+title)).click();
    const detail=page.getByRole("region",{name:title,exact:true});
    await button(detail,/Add both to vote/i).waitFor();
    const point=detail.locator(".sc-event-meet");
    if(title==="Phase"){
      await point.waitFor();
      assert.match(await point.innerText(),/silver jackets/);
      assert.equal(await point.locator("a").getAttribute("href"),
        "/b?drawer=scenez&community=dance-club&meetup=8101&date=2026-11-14");
      await point.scrollIntoViewIfNeeded();
      await shot("meetup",detail);
    } else {
      assert.equal(await point.count(),0,"a later performance cannot supply today's directions");
    }
    await shot(id,detail);
    await button(detail,/^Back$/i).click();
  }
  await button(directory,/Add both to vote/i).click();
  const plans=page.getByRole("dialog",{name:"Plan with friends"});
  if(width===402){
    await button(plans,/^Plan with friends$/i).click();
    await plans.locator('input[name=name]').fill("Saturday night");
    assert.equal(await plans.locator('input[name=startsAt]').inputValue(),day+"T21:00");
    await button(plans,/Lee/).click();
    await button(plans,/Review both shows/i).click();
    await plans.locator("[data-plan=U8] .fp-choice").first().waitFor();
    assert.equal(await plans.locator("[data-plan=U8] .fp-choice").count(),2);
    await button(plans,/Close plans/).click();
    await button(directory,/Add both to vote/i).click();
  }
  await button(plans,/Saturday night/i).click();
  await plans.locator('input[name=deadline]').fill(day+"T17:00");
  await plans.locator('input[name=deadline]').blur();
  await shot("U8",plans);
  assert.equal(writes.length,0);
  await button(plans,/^Send vote$/i).click();
  await plans.locator('[data-plan=U8]').waitFor({state:"detached"});
  assert.deepEqual(writes,[{action:"send",events:[8101,8102],closesAt:day+"T17:00"}]);
  await button(plans,/Close plans/).click();
  await button(directory,/Open Phase/).click();
  const detail=page.getByRole("region",{name:"Phase",exact:true});
  await detail.getByText(/shares your name publicly/i).waitFor();
  await button(detail,/^I'm going$/i).click();
  await page.getByText(/Attendance could not be updated/i).first().waitFor();
  assert.equal(await detail.locator('[data-eventz=U48]').count(),0);
  await button(detail,/^I'm going$/i).click();
  await button(page,/^No thanks$/i).click();
  const receipt=detail.locator('[data-eventz=U48]');
  await receipt.scrollIntoViewIfNeeded();
  await receipt.getByText(/Admission is separate/).waitFor();
  assert.equal(writes[1],"/api/events/8101/attendance");
  await page.getByText(/Attendance could not be updated/i).first().waitFor({state:"hidden"});
  await shot("U48",receipt);
  await button(detail,/^Back$/i).click();
  await button(directory,/^This week$/i).click();
  await directory.getByRole("link",{name:/Open Flyer Wall/i}).click();
  const wall=page.locator(".dbfw");
  await wall.locator(".dbfw-art").first().waitFor();
  assert.equal(await wall.locator(".dbfw-art").count(),4);
  await shot("U50",wall);
  for(const [title,id] of [["Yes Coach","U51"],["Trivia Thursdays","U52"]]){
    await wall.getByRole("link",{name:new RegExp("Open "+title)}).click();
    const frame=page.getByRole("region",{name:title,exact:true});
    await shot(id,frame);
    await button(frame,/Back to Flyer Wall/i).click();
    await wall.locator(".dbfw-art").first().waitFor();
  }
  await page.goto("/b?drawer=eventz&view=posters",{waitUntil:"domcontentloaded"});
  await wall.locator(".dbfw-art").first().waitFor();
  assert.equal(new URL(page.url()).pathname,"/flyer-wall");
  assert.equal(writes.length,2);
});
