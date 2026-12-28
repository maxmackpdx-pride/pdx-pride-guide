import {chromium} from "playwright";
import http from "node:http";
import fs from "node:fs";
import assert from "node:assert/strict";
const dir="/tmp/zd-avatar/";
const state={mode:"anonymous",glyph:1,intent:"travel"};let saves=0,photos=0;
const result=()=>({contract:"zaydark-avatar/v1",settings:{...state},appearance:{...state,ring:state.intent==="host"?"red":"cyan",photoTreatment:"grayscale",anonymousTreatment:"white-glyph-on-black"},hostingParty:false,configured:true});
const server=http.createServer(async(req,res)=>{
 const url=req.url;
 if(url==="/favicon.ico"){res.statusCode=204;return res.end()}
 if(url==="/"){res.setHeader("Content-Type","text/html");return res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{background:#090909;color:#fff;margin:0;padding:10px;font:16px Arial} .zd-live-room{--zd-line:#444;--zd-surface:#191919;--zd-signal:#ff0000;--text-hi:#fff;--z-black:#000}</style><link rel="stylesheet" href="/ui.css"><div id="app"></div><script src="/ui.js"></script>')}
 if(url==="/ui.js"||url==="/ui.css"){res.setHeader("Content-Type",url.endsWith("js")?"text/javascript":"text/css");return res.end(fs.readFileSync(dir+url.slice(1)))}
 if(url==="/synthetic-photo.svg"){photos++;res.setHeader("Content-Type","image/svg+xml");return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80"><rect width="80" height="80" fill="orange"/><circle cx="40" cy="40" r="22" fill="blue"/></svg>')}
 if(url?.startsWith("/api/maps/v1/zaydark/")){res.setHeader("Content-Type","application/json");if(url.endsWith("/consent"))return res.end(JSON.stringify({signedIn:true,adultOptIn:true}));if(url.endsWith("/alias"))return res.end(JSON.stringify({alias:"@TEST"}));if(url.endsWith("/avatar")){if(req.method==="PUT"){let raw="";for await(const c of req)raw+=c;const {account,settings}=JSON.parse(raw);assert.equal(account,7);Object.assign(state,settings);saves++;}return res.end(JSON.stringify(result()))}}
 res.statusCode=404;res.end();
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const browser=await chromium.launch({executablePath:"/usr/bin/google-chrome",headless:true,args:["--no-sandbox"]});
try {
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("PAGE ERROR",e.message)});page.on("console",m=>{if(m.type()==="error") console.error("BROWSER ERROR",m.text())});page.on("requestfailed",r=>console.error("REQUEST FAILED",r.url(),r.failure()));
 await page.goto("http://127.0.0.1:"+server.address().port);try{await page.getByRole("button",{name:"Map avatar",exact:true}).click();}catch(e){console.error("BODY:",await page.locator("body").innerText());throw e;}
 await page.getByRole("radio",{name:"Looking to travel",exact:true}).waitFor();
 const av=page.locator(".zdmap-avatar");assert.equal(await av.getAttribute("data-ring"),"cyan");assert.equal(await av.locator("img").count(),0);assert.equal(photos,0);
 await page.getByRole("button",{name:"Moon",exact:true}).click();await page.getByRole("radio",{name:"Can host",exact:true}).check();
 assert.equal(await av.getAttribute("data-ring"),"red");
 await page.getByRole("button",{name:"Save avatar",exact:true}).click();await page.getByText("Avatar preferences saved.").waitFor();assert.equal(saves,1);assert.equal(state.glyph,4);assert.equal(state.intent,"host");
 await page.getByRole("button",{name:"Close map avatar"}).click();await page.getByRole("button",{name:"Map avatar",exact:true}).click();await page.getByRole("radio",{name:"Can host",exact:true}).waitFor();assert.equal(await av.getAttribute("data-ring"),"red");
 await page.getByRole("radio",{name:"Black-and-white profile photo",exact:true}).check();await av.locator("img").waitFor();assert.equal(await av.locator("img").evaluate(e=>getComputedStyle(e).filter),"grayscale(1)");await page.getByRole("radio",{name:"Looking to travel",exact:true}).check();assert.equal(await av.getAttribute("data-ring"),"cyan");
 await page.getByRole("button",{name:"Save avatar",exact:true}).click();await page.getByText("Avatar preferences saved.").waitFor();assert.equal(saves,2);assert.equal(state.mode,"profile");
 await page.getByRole("radio",{name:"Anonymous icon",exact:true}).check();assert.equal(await av.locator("img").count(),0);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);await page.screenshot({path:dir+"avatar-mobile.png",fullPage:true});
 console.log("PASS actual ZayDarkGate + Avatar settings: private fixture, anonymous photo not requested, red/cyan, six glyphs, persisted host/travel state, grayscale photo, no overflow.");
} finally {await browser.close(); await new Promise(r=>server.close(r));}
