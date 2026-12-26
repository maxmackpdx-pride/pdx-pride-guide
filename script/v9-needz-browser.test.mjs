// Production UI, local data only. Do not open external links, place calls, text or request location.
import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {chromium} from "playwright";
import {isolateMobilePreview} from "./isolate-mobile-preview.mjs";

const baseURL=process.env.ZAYLIST_LOCAL_PREVIEW,out=process.env.V9_SCREENSHOTS;
const fixture={id:"eastbank",name:"Eastbank Pantry",distance:"0.8 mi",categories:["Free groceries"],
  hours:["Saturday 10 AM to 2 PM"],notes:"",serviceArea:"Portland",
  address:"Public entrance, Portland, OR",website:null,sourceUrl:"https://example.invalid/eastbank",
  phone:null,onlineUrl:null,onlineLabel:null};

const providerOnly=process.env.V9_NEEDZ_PROVIDER_ONLY==="1";
for(const width of providerOnly?[402]:[320,402])test((providerOnly?"Needz provider facts at ":"Needz pickup, service choices, urgent access and directory recovery at ")+width,{
  timeout:300000,skip:(!baseURL||process.env.LOCAL_PREVIEW!=="1")&&"Isolated local preview only",
},async t=>{
  assert.match(baseURL,/^http:\/\/(localhost|127\.0\.0\.1):\d+$/);
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
    args:["--disable-webgl","--disable-background-networking"]});
  const page=await browser.newPage({baseURL,viewport:{width,height:874},isMobile:true,hasTouch:true,
    reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/Los_Angeles"});
  const errors=[],writes=[],foodRequests=[],leaks=[];
  const foodGate=Promise.withResolvers(),directoryGate=Promise.withResolvers(),authGate=Promise.withResolvers();
  let pendingSessions=0;
  let foodOnline=false,holdDirectory=false,directoryOnline=false;
  t.after(async()=>{
    authGate.resolve();
    foodGate.resolve();
    directoryGate.resolve();
    if(!t.passed){
      t.diagnostic(page.url()+"\n"+(await page.locator("body").innerText()).slice(0,1400));
      if(out)await page.screenshot({path:join(out,"needz-failed-"+width+".png")});
    }
    await browser.close();
    assert.deepEqual(errors,[]);
    assert.deepEqual(writes,[]);
    assert.deepEqual(leaks,[]);
  });
  await isolateMobilePreview(page);
  page.setDefaultTimeout(45000);
  page.on("pageerror",error=>errors.push(error.message));
  page.on("popup",popup=>{errors.push("Unexpected external navigation");void popup.close();});
  await page.addInitScript(()=>{
    window.locationCalls=0;
    const denied=(_ok,fail)=>{window.locationCalls++;fail?.({code:1});return 1;};
    Object.defineProperty(navigator,"geolocation",{value:{getCurrentPosition:denied,watchPosition:denied,clearWatch(){}}});
  });
  await page.route("**/api/**",async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const send=(json,status=200)=>route.fulfill({json,status});
    if(path==="/api/system-diagnostics/client-error")errors.push(req.postDataJSON().message);
    if(path!=="/api/food-resources" && /97215|98660|10012|dentistry/i.test(url.search+" "+(req.postData()??"")))
      leaks.push(path);
    if(req.method()!=="GET"){
      if(/^\/api\/(food-resources|communities|needz|resources)\b/.test(path))writes.push(path);
      return send({ok:true});
    }
    if(path==="/api/auth/session"){
      pendingSessions++;
      await authGate.promise;
      pendingSessions--;
      return send({},401);
    }
    if(path==="/api/communities" && holdDirectory){
      await directoryGate.promise;
      return directoryOnline ? send([]) : send({error:"Directory offline"},503);
    }
    if(path==="/api/food-resources"){
      const params=Object.fromEntries(url.searchParams),{zip,type}=params;
      foodRequests.push(params);
      await foodGate.promise;
      if(!foodOnline)return send({error:"Food Finder unavailable"},503);
      const stale=zip==="98660";
      const resources=type!=="groceries"?[]:stale?[{...fixture,id:"van",name:"Vancouver Pantry",
        hours:[],address:"Vancouver, WA",serviceArea:"Vancouver",notes:"",distance:null}]:[fixture];
      return send({zip,type,page:1,totalPages:1,total:resources.length,resources,stale,
        fetchedAt:"2026-12-24T18:00:00Z",sourceUrl:"https://example.invalid/"});
    }
    const fixtures={"/api/home/stats":{},"/api/hub/feed":{items:[],nextCursor:null},
      "/api/hub/workspace":{events:[],venues:[],personal:{}},"/api/hub/deck":{events:[],places:[]}};
    return send(fixtures[path]??[]);
  });
  const room=page.locator('#home-drawer [data-bdis="needz"]');
  const view=id=>page.locator('[data-needz="'+id+'"]');
  const button=(scope,name)=>scope.getByRole("button",{name});
  const link=(scope,name)=>scope.getByRole("link",{name});
  const search=room.getByRole("searchbox",{name:"Search services or organizations"});
  const area=room.getByRole("combobox",{name:"Service area"});
  const urgent=()=>link(room,/are you safe|^urgent help$/i).first().tap();
  const expand=async()=>{
    if(!await page.locator('.mobile-home__sheet[data-stop="full"]').count())
      await page.locator(".mobile-home__grip").press("ArrowUp");
    await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
  };
  const start=async()=>{
    await page.goto("/b?drawer=needz",{waitUntil:"domcontentloaded"});
    await view("U43").waitFor();
    await expand();
  };
  const shot=async(id,element=view(id),marker=element)=>{
    await element.waitFor();
    await marker.waitFor();
    if(!await page.getByRole("dialog").count())await expand();
    await page.evaluate(()=>document.fonts.ready);
    await element.evaluate(el=>{
      if(el.matches("dialog"))el.scrollTop=0;
      else el.scrollIntoView({block:"start",behavior:"instant"});
    });
    if(marker!==element)await marker.scrollIntoViewIfNeeded();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.ok(await element.evaluate(el=>el.scrollWidth<=el.clientWidth+1),id+" fits at "+width);
    assert.doesNotMatch(page.url(),/97215|98660|10012|dentistry/i);
    assert.equal(await page.evaluate(()=>window.locationCalls),0);
    if(out)await page.screenshot({path:join(out,"needz-"+id+"-"+width+".png")});
  };
  const checkUrgent=async()=>{
    const help=view("U120");
    await help.waitFor();
    // Destination inspection only. No call, text or external link is opened.
    await room.locator('a[href="tel:911"]').first().waitFor();
    await room.locator('a[href="sms:911"]').first().waitFor();
    await room.locator('a[href="tel:988"]').first().waitFor();
    await room.locator('a[href="sms:988"]').first().waitFor();
    assert.equal(await page.locator("#home-drawer").count(),1);
  };

  const checkProvider=async()=>{
    // W279. Published information is inspectable without promising care.
    await view("U118").locator(".nz-provider").filter({hasText:/bywater health/i}).first().tap();
    const provider=page.getByRole("dialog",{name:/bywater health/i});
    const facts=provider.locator(".nz-provider-facts");
    await facts.waitFor();
    for(const label of [/directory description/i,/hours/i,/availability unconfirmed/i,/last checked/i])
      assert.match(await facts.innerText(),label);
    await facts.locator('a[href="https://www.bywaterhealth.com/services"]').first().waitFor();
    await provider.locator('a[href="https://www.bywaterhealth.com/appointment-booking"]').first().waitFor();
    // Expand via the existing grip without moving focus out of the provider dialog.
    if(!await page.locator('.mobile-home__sheet[data-stop="full"]').count()){
      await page.locator(".mobile-home__grip").dispatchEvent("keydown",{key:"ArrowUp",code:"ArrowUp"});
      await page.locator('.mobile-home__sheet[data-stop="full"]').waitFor();
    }
    await shot("W279",facts);
    const typography=await provider.evaluate(el=>Object.fromEntries(Object.entries({
      title:".event-modal__title",label:".nz-provider-facts .rg-eyebrow",body:".nz-provider-facts p",
      source:".nz-provider-facts a",appointment:'.rg-detail-actions a[href="https://www.bywaterhealth.com/appointment-booking"]',
    }).map(([name,selector])=>{
      const node=el.querySelector(selector);
      const {fontFamily,fontSize,fontWeight,letterSpacing,textTransform}=getComputedStyle(node);
      return [name,{fontFamily,fontSize,fontWeight,textTransform,em:Number((parseFloat(letterSpacing)/parseFloat(fontSize)||0).toFixed(3))}];
    })));
    t.diagnostic("W279 "+width+" "+JSON.stringify(typography));
    const role=(name,family,size,weight,em,transform="uppercase")=>{
      const style=typography[name];
      const familyName=style.fontFamily.split(",")[0].replaceAll('"',"").trim();
      assert.deepEqual([familyName,style.fontSize,style.fontWeight,style.em,style.textTransform],
        [family,size+"px",String(weight),em,transform],"W279 "+name);
    };
    role("title","Barlow Semi Condensed",24,900,.015);
    role("label","JetBrains Mono",11,500,.2);
    role("body","Barlow",16,400,0,"none");
    for(const name of ["source","appointment"])role(name,"Barlow Semi Condensed",16,700,.06);
    await button(provider,/close resource/i).tap();
    await provider.waitFor({state:"hidden"});
  };
  if(providerOnly){
    authGate.resolve();
    await start();
    await button(room,/^health/i).first().tap();
    await checkProvider();
    return;
  }

  // W496. Support stays public even when the session request never settles.
  await start();
  assert.ok(pendingSessions>0);
  await link(room,/talk to someone/i).first().waitFor();
  await shot("W496",view("U43"));
  await urgent();
  await checkUrgent();
  assert.ok(pendingSessions>0);
  authGate.resolve();
  await page.goBack();
  // U43, U115–117. The ZIP goes only to the local fixture on explicit submission.
  await shot("U43");
  await button(room,/food & groceries|food pantries/i).first().tap();
  const food=room.getByRole("region",{name:"Food Finder"});
  const zip=food.locator("#needz-food-zip");
  const find=button(food,/^find food$/i);
  for(const rejected of ["972","10012"]){
    await zip.fill(rejected);
    assert.equal(await zip.evaluate(el=>el.validity.patternMismatch),rejected.length!==5);
    await find.tap();
    await food.getByRole("alert").filter({hasText:/Oregon or Vancouver/i}).waitFor();
    assert.equal(await zip.getAttribute("aria-invalid"),"true");
  }
  await zip.fill("97215");
  assert.deepEqual(foodRequests,[]);
  await find.tap();
  await shot("foodLoading",food,food.getByText(/finding food near 97215/i));
  const submitted={zip:"97215",type:"groceries",page:"1"};
  assert.deepEqual(foodRequests,[submitted]);
  foodGate.resolve();
  await shot("foodError",food,food.getByText(/food finder couldn.t load/i));
  assert.equal(await zip.inputValue(),"97215");
  foodOnline=true;
  await button(food,/^try again$/i).tap();
  const pickup=button(food,/^check pickup details$/i);
  await pickup.waitFor();
  assert.deepEqual(foodRequests,[submitted,submitted]);
  await shot("U115",food,pickup);
  assert.match(await food.innerText(),/eastbank pantry/i);
  assert.match(await food.innerText(),/0\.8 mi/i);
  await pickup.tap();
  const dialog=page.getByRole("dialog").filter({hasText:/eastbank pantry/i});
  await shot("U116",dialog);
  assert.match(await dialog.innerText(),/10 AM to 2 PM/i);
  assert.match(await dialog.innerText(),/97215/);
  assert.match(await dialog.innerText(),/bring a bag/i);
  assert.doesNotMatch(await dialog.innerText(),/in stock|reserved for you|pickup confirmed/i);
  await button(dialog,/^prepare for pickup$/i).tap();
  await shot("U117",dialog,dialog.getByText(/which entrance should i use/i));
  assert.match(await dialog.innerText(),/can i pick up groceries today/i);
  assert.match(await dialog.innerText(),/what should i bring/i);
  await button(dialog,/^back to pantry$/i).tap();
  await button(dialog,/^prepare for pickup$/i).waitFor();
  await button(dialog,/^back to results$/i).tap();
  await dialog.waitFor({state:"hidden"});
  assert.equal(await zip.inputValue(),"97215");
  assert.match(await food.innerText(),/eastbank pantry/i);
  const callsBeforeUrgent=foodRequests.length;
  await urgent();
  await checkUrgent();
  await page.goBack();
  await pickup.waitFor();
  assert.equal(await zip.inputValue(),"97215");
  assert.equal(foodRequests.length,callsBeforeUrgent,"Returning from urgent help preserves results without a new ZIP request");
  const types=food.getByRole("group",{name:"Food type"});
  await button(types,/^meals$/i).tap();
  await shot("foodEmpty",food,food.getByText(/try another food type or a nearby zip code/i));
  assert.equal(await pickup.count(),0);
  await zip.fill("98660");
  await button(types,/^pantries$/i).tap();
  await find.tap();
  await shot("foodStale",food,food.getByText(/earlier results/i).first());
  assert.match(await food.innerText(),/vancouver pantry/i);
  assert.doesNotMatch(await food.innerText(),/eastbank pantry/i);
  assert.deepEqual(foodRequests.slice(2),[{...submitted,type:"meals"},{...submitted,zip:"98660"}]);

  // U119, ND1 and U120. Exercise on-screen controls without activating communication links.
  await start();
  await link(room,/talk to someone/i).first().tap();
  const peerCard=view("U119").locator(".nz-peer").first();
  await peerCard.waitFor();
  const peerStyle=await peerCard.evaluate(el=>{
    const computed=getComputedStyle(el);
    const [art,,arrow]=computed.gridTemplateColumns.split(" ");
    return {art,arrow,gap:computed.columnGap,width:el.clientWidth,height:el.clientHeight,scrollWidth:el.scrollWidth};
  });
  assert.deepEqual([peerStyle.art,peerStyle.arrow,peerStyle.gap],width<=320?["48px","12px","8px"]:["60px","16px","12px"],"Needz provider cards honor the narrow layout without shrinking actions");
  assert.ok(peerStyle.height>=44 && peerStyle.width>=44 && peerStyle.scrollWidth<=peerStyle.width+1);
  await shot("U119");
  await button(view("U119"),/^before you call$/i).first().tap();
  await shot("ND1");
  const questions=await view("ND1").innerText();
  assert.match(questions,/accepting new visitors/i);
  assert.match(questions,/which entrance/i);
  assert.match(questions,/what should i bring/i);
  await button(view("ND1"),/^back to services$/i).tap();
  await view("U119").waitFor();
  await urgent();
  await checkUrgent();
  await shot("U120");

  // U118, U121. A resource is a separate step before housing search.
  await start();
  await button(room,/^health/i).first().tap();
  await shot("U118");
  assert.match(await view("U118").innerText(),/Check availability with the provider/i);
  assert.equal(await view("U118").locator(".nz-cards .nz-provider").count(),2);
  await checkProvider();
  await button(view("U118"),/^back to services$/i).first().tap();
  await button(room,/^housing/i).first().tap();
  await shot("U121");
  const resources=view("U121").locator(".nz-housing");
  const regionalLinks=async selected=>{
    await area.selectOption(selected);
    const anchors=await resources.locator("a").evaluateAll(links=>links.map(link=>link.href));
    assert.equal(anchors.includes("https://www.211info.org/"),selected!=="VAN");
    assert.equal(anchors.includes("https://wa211.org/"),selected!=="OR");
    assert.equal(anchors.includes("https://www.homeforward.org/waitlists/"),selected!=="VAN");
    assert.equal(anchors.includes("https://www.oregon.gov/oha/hsd/ohp/pages/housing.aspx"),selected!=="VAN");
    assert.equal(await resources.getByText("Share Vancouver",{exact:true}).count(),selected==="OR"?0:1);
  };
  await regionalLinks("ALL");
  await regionalLinks("OR");
  await regionalLinks("VAN");
  await shot("housingVancouver",view("U121"));
  const housing=link(room,/open housing search/i).first();
  assert.match(await housing.getAttribute("href"),/houz/);
  await housing.tap();
  await page.locator('.mobile-home[data-room="houz"]').waitFor();

  // Both directory and nearby selections keep local support during a failed remote read.
  holdDirectory=true;
  await start();
  const pending=room.getByText(/^loading services/i).first();
  await shot("directoryLoading",room,pending);
  await area.selectOption("OR");
  await button(room,/^health/i).first().tap();
  await shot("nearbyLoading",view("U118").locator(".nz-hint").first(),room.getByText(/^loading nearby services/i).first());
  directoryGate.resolve();
  await shot("nearbyError",view("U118").locator(".nz-hint").first(),room.getByText(/directory unavailable. your place is saved/i).first());
  await button(room,/^back$|^back to services$/i).first().tap();
  await shot("directoryError",room,room.getByText(/directory unavailable/i).first());
  await urgent();
  await checkUrgent();
  await page.goBack();
  await view("U43").waitFor();
  await room.getByText(/directory unavailable/i).first().waitFor();
  directoryOnline=true;
  await button(room,/^try again$/i).first().tap();
  await room.getByText(/directory unavailable/i).first().waitFor({state:"detached"});
  assert.equal(await area.inputValue(),"OR");
  await area.selectOption("VAN");
  await search.fill("Sunday walk-in dentistry");
  await shot("directoryEmpty",room,room.getByText(/no matching services/i).first());
  await search.fill("");
  await button(room,/^health/i).first().tap();
  await search.fill("Sunday walk-in dentistry");
  await shot("nearbyEmpty",room,room.getByText(/no services in this selection/i).first());
  await button(room,/^start over$/i).first().tap();
  assert.equal(await search.inputValue(),"");
  assert.deepEqual(writes,[]);
});
