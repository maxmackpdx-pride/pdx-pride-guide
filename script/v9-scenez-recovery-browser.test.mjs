// Local-only Scenez public directory and member-only Following recovery.
import {chromium} from "playwright";
import {join} from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW, out=process.env.V9_SCREENSHOTS;
const member={id:912,username:"member",displayName:"Jordan",email:"member@demo.invalid",accountStatus:"active",
  avatarChoice:1,communityStandardsAgreedAt:"2026-12-01T00:00:00Z",communityStandardsVersion:"2026-07-15",
  isAdmin:false,isPrimaryOwner:false};
const club={id:"river",slug:"river-club",name:"River Club",description:"Walks along the river.",
  sceneCategory:"club",visibility:"public",membershipPolicy:"open",memberCount:8,
  viewerRole:"member",viewerMembershipStatus:"active",viewerFollowing:true,canManage:false};
const other={...club,id:"hills",slug:"hills",name:"Hill Club",viewerFollowing:false};
const directory="/api/communities",detail=directory+"/"+club.slug,board="/api/scenez/board/posts";

for(const width of [320,402])test("Scenez public recovery and Following retry keep search and audience at "+width,{
  timeout:210000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Only isolated local preview",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    reducedMotion:"reduce",serviceWorkers:"block"});
  await isolateMobilePreview(page);
  page.setDefaultTimeout(42000);
  const errors=[],writes=[],details=[];
  page.on("pageerror",err=>errors.push(err.message));
  await page.addInitScript(()=>{
    for(const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:912:"+key,"1");
  });
  let gate,loggedIn=false,clubs=[],boardReads=0,detailReady=false,boardReady=false;
  t.after(async()=>{
    gate?.resolve();
    if(!t.passed){
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(-1100));
      if(out)await page.screenshot({path:join(out,"scenez-recovery-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
  });
  await page.route("**/api/**",async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    const send=(json,status=200)=>route.fulfill({json,status});
    if(req.method()!=="GET"){
      if(/^\/api\/(communities|scenez)\b/.test(path))writes.push(path);
      return send({ok:true});
    }
    if(path==="/api/auth/session")return loggedIn?send(member):send({},401);
    if(path===directory){
      const state=gate;
      if(state){
        await state.promise;
        if(!state.retry)return send({error:"Directory temporarily offline"},503);
      }
      return send(clubs);
    }
    if(path===board){boardReads++;return boardReady?send([]):send({error:"No connection"},503);}
    if(path.startsWith(directory+"/")){
      details.push(path);
      if(!loggedIn||path!==detail)return send({error:"Not available"},403);
      if(!detailReady)return send({error:"No connection"},503);
      return send({...club,posts:[{id:3,title:"New meeting point",body:"At the fountain."}],
        rules:[],moderators:[],events:{upcoming:[],past:[]},related:[]});
    }
    const fixtures={
      "/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]},
      "/api/me/zaylist":{entries:[]},"/api/messages/unread-count":{count:0},
      "/api/hub/work-inbox":{items:[]},"/api/inbox/delivery":{items:[]},
    };
    return send(fixtures[path]??[]);
  });
  const scope=page.locator('[data-bdis="scenez"]');
  const button=name=>scope.getByRole("button",{name});
  const search=scope.getByRole("searchbox",{name:/search scenes/i});
  const open=async()=>{
    await page.goto("/b?drawer=scenez",{waitUntil:"domcontentloaded"});
    await button(/^featured$/i).waitFor();
  };
  async function following(){
    await button(/^board$/i).click();
    await scope.getByRole("searchbox",{name:/search scene posts/i}).waitFor();
    if(!loggedIn){
      const postSearch=scope.getByRole("searchbox",{name:/search scene posts/i});
      await postSearch.fill("River");
      await scope.getByText(/Couldn.t load the scene board/i).waitFor();
      const reads=boardReads;
      boardReady=true;
      await button(/^try again$/i).click();
      await scope.getByText(/No posts match your search/i).waitFor();
      assert.equal(await postSearch.inputValue(),"River");
      assert.equal(boardReads,reads+1);
      await button(/^clear search$/i).click();
      await scope.getByText(/No posts yet/i).waitFor();
    }
    await button(/^following$/i).click();
    await scope.getByRole("button",{name:/^following$/i,pressed:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("tab"),"news");
  }
  for(const [key,loading,failed,empty] of [
    ["scenes",/Loading scenes/i,/Couldn.t load scenes|Scenes unavailable/i,/No scenes listed yet|No groups or board posts yet/i],
    ["news",/Loading club news/i,/Clubs unavailable. Your place is saved/i,
      /No news yet. Discover clubs to follow/i],
  ]){
    loggedIn=key==="news";
    gate=Promise.withResolvers();
    await open();
    if(loggedIn)await following();
    const shot=async(state,text)=>{
      const note=scope.getByText(text).first();
      await note.waitFor();
      await note.scrollIntoViewIfNeeded();
      await page.evaluate(()=>document.fonts.ready);
      assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1),key+state+" fits the viewport");
      if(state!=="Empty")assert.equal(await scope.getByText(empty).count(),0);
      if(out)await page.screenshot({path:join(out,"scenez-"+key+state+"-"+width+".png")});
    };
    await shot("Loading",loading);
    await search.fill("River");
    const before=boardReads;
    gate.resolve();
    await shot("Error",failed);
    gate.retry=true;
    await button(/^try again$/i).click();
    await scope.getByText(failed).first().waitFor({state:"detached"});
    assert.equal(await search.inputValue(),"River");
    assert.equal(boardReads,before,"Retry stays on the affected tab");
    await button(/^clear search$/i).click();
    await shot("Empty",empty);
    assert.deepEqual(details,[],"Guests and people with no follows never fetch private club details");
    if(loggedIn){
      await button(/^discover$/i).click();
      await scope.getByRole("button",{name:/^directory$/i,pressed:true}).waitFor();
      await scope.getByLabel("Scene type").waitFor();
    }else{
      await following();
      await button(/^sign in$/i).waitFor();
      assert.deepEqual(details,[]);
    }
  }

  // A failure inside a followed club must retry only that club, preserving
  // both the Following selection and the member's search.
  gate=null;
  clubs=[club,other];
  await open();
  await following();
  await search.fill("River");
  await scope.getByText(/Clubs unavailable. Your place is saved/i).first().waitFor();
  const before=boardReads,reads=details.length;
  detailReady=true;
  await button(/^try again$/i).click();
  await scope.getByText("New meeting point",{exact:true}).waitFor();
  assert.equal(details.length,reads+1);
  assert.ok(details.every(item=>item===detail));
  assert.equal(boardReads,before);
  assert.equal(await search.inputValue(),"River");
  assert.equal(await button(/^following$/i).getAttribute("aria-pressed"),"true");
  assert.equal(await scope.getByText("Hill Club",{exact:true}).count(),0);
});
