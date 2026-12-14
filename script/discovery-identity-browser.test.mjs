import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { isolateMobilePreview } from "./isolate-mobile-preview.mjs";

const baseURL = process.env.ZAYLIST_LOCAL_PREVIEW;
const options = {
  skip: (!baseURL || process.env.ZAYLIST_DISPOSABLE_DB !== "1") && "Requires a disposable local built preview",
  timeout: 120000,
};

async function signUp(request) {
  const preview = await request.get("/",{maxRedirects:0});
  assert.match(await preview.text(), /window\.__PDX_LOCAL_PREVIEW__=1/);
  const username="qa"+crypto.randomUUID().replaceAll("-","").slice(0,12);
  const signup=await request.post("/api/auth/register",{maxRedirects:0,data:{
    username,displayName:"River",email:username+"@preview.invalid",password:crypto.randomUUID(),
    agreedToCommunityStandards:true,
  }});
  assert.equal(signup.status(),200);
  return {account:await signup.json(),username};
}

async function localMember(t, width) {
  assert.ok(["localhost","127.0.0.1"].includes(new URL(baseURL).hostname));
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"],
  });
  t.after(()=>browser.close());
  const page = await browser.newPage({baseURL, viewport:{width,height:844},
    isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  page.setDefaultTimeout(25000);
  await isolateMobilePreview(page);
  const {account,username}=await signUp(page.request);
  await page.addInitScript(id=>{
    for (const key of ["welcome","skip"]) localStorage.setItem("zaylist:whats-new:2.0:"+id+":"+key,"1");
  },account.id);
  const errors=[];
  page.on("pageerror",error=>errors.push(error.message));
  t.after(()=>assert.deepEqual(errors,[]));
  return {page,username};
}
const button=(scope,name)=>scope.getByRole("button",{name,exact:true});
async function visit(page,url) {
  assert.equal((await page.goto(url,{waitUntil:"domcontentloaded"})).status(),200);
  assert.equal(await page.locator("header.site-header, nav.z-mobile-dock").count(),0);
}
async function fit(node) {
  assert.ok(await node.evaluate(n=>n.scrollWidth <= n.clientWidth+1));
}

test("Mobile identity saves only selected public answers and is reused in Swipez",options,async t=>{
  const {page,username}=await localMember(t,390);
  await visit(page,"/b?drawer=hub&builder=profile");
  const editor=page.locator(".pbuild .identity-edit");
  await editor.locator(":scope > summary").tap();
  await editor.getByLabel("Pronouns",{exact:true}).fill("they/them");
  await editor.locator("summary").filter({hasText:/^Sexuality$/}).tap();
  const sexuality=editor.getByRole("group",{name:"Sexuality",exact:true});
  for(const name of ["Questioning","Straight and here to get a need met","Not into labels"]) {
    await button(sexuality,name).tap();
  }
  await button(editor,"Show Not into labels on my profile").tap();
  await editor.locator("summary").filter({hasText:/^Age ranges/}).tap();
  await button(editor.getByRole("group",{name:"Audience by age ranges"}),"30–34").tap();
  await editor.getByLabel("Member search & suggestions").selectOption("audience");
  await editor.getByText(/Keep an open mind/).waitFor();
  await fit(editor);
  await button(editor,"Save choices").tap();
  await editor.getByText("Choices saved",{exact:true}).waitFor();
  const visitor=await page.context().browser().newContext({baseURL});
  const profile=await (await visitor.request.get("/api/users/"+username)).json();
  assert.deepEqual(profile.identityAnswers,["Not into labels"]);
  assert.equal(profile.pronouns,null);
  const projected=JSON.stringify(profile);
  assert.doesNotMatch(projected,/Questioning|get a need met|they\/them|30–34/);
  await signUp(visitor.request);
  const search="/api/users/search?q="+username;
  for(const path of [search,...["following","followers","discover"].map(tab=>"/api/users/me/people/"+tab)]){
    const response=await visitor.request.get(path);
    assert.equal(response.status(),200);
    assert.equal((await response.text()).includes(username),false,path);
  }
  const settings="/api/users/me/discovery";
  const choicesForVisitor=await (await visitor.request.get(settings)).json();
  choicesForVisitor.identity.answers.ages=[{value:"30–34",show:true}];
  const result=await visitor.request.put(settings,{headers:{origin:baseURL},data:choicesForVisitor});
  assert.equal(result.status(),200);
  const matched=await (await visitor.request.get(search)).json();
  assert.equal(matched[0].username,username);
  await visitor.close();
  await page.setViewportSize({width:320,height:740});
  await visit(page,"/zaydark");
  const live=page.locator(".zd-live-room");
  await live.getByRole("button",{name:/18\+.*Enter/i}).tap();
  const choices=live.locator(".identity-edit");
  await choices.locator(":scope > summary").tap();
  await choices.locator("summary").filter({hasText:/^Age ranges/}).tap();
  const age=button(choices.getByRole("group",{name:"Audience by age ranges"}),"30–34");
  assert.equal(await age.getAttribute("aria-pressed"),"true");
  assert.equal(await choices.getByLabel("Pronouns",{exact:true}).inputValue(),"they/them");
  await choices.locator("summary").filter({hasText:/^Sexuality · 3$/}).tap();
  await fit(choices);
  await age.tap();
  assert.ok(await button(live,"Go Live").isDisabled());
  await button(choices,"Cancel").tap();
  assert.ok(await button(live,"Go Live").isEnabled());
});

test("Trail Mate goals persist through post and edit at phone width",options,async t=>{
  const {page}=await localMember(t,320);
  await visit(page,"/?drawer=outzide");
  const spot=page.locator(".bdis-place",{hasText:"Rooster Rock"}).first();
  await spot.getByRole("button",{name:/Buddies/}).tap();
  const card=page.getByTestId("outz-destination-card");
  const goals=card.locator(".outz-wall-composer .trail-goals");
  await goals.locator("summary").tap();
  await goals.getByLabel("Who it’s for",{exact:true}).fill("First timers");
  for(const tag of ["Easy pace","Under 3 mi","Quiet"]) await button(goals,tag).tap();
  await fit(goals);
  const body="Loop "+crypto.randomUUID().slice(0,8);
  await card.getByLabel("Your destination post").fill(body);
  await button(card,"POST TO WALL").tap();
  const post=card.locator(".outz-wall-post",{hasText:body});
  await post.getByText("First timers · Easy pace · Under 3 mi · Quiet").waitFor();
  await button(post,"EDIT").tap();
  await post.locator(".trail-goals summary").tap();
  await button(post,"Social").tap();
  await button(post,"SAVE").tap();
  await post.getByText("First timers · Easy pace · Under 3 mi · Social").waitFor();
  await fit(card);
});
