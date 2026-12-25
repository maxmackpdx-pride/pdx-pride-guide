import { strict as assert } from "node:assert";
import test from "node:test";
import { clearSentDraft, listDrafts, loadDraft } from "./messageDrafts";
import { listingDraftHref, listingScope, readListing, writeListing, type ListingTarget } from "./listingDrafts";

const post: ListingTarget = {
  source: "sellz", id: 3, viewer: 12, recipient: 24, handle: "@seller", title: "Walnut stools", intent: "selling",
};

function memory() {
  const items = new Map<string,string>();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    get length() { return items.size; },
    key: (index:number) => [...items.keys()][index],
    getItem: (key:string) => items.get(key) ?? null,
    removeItem: (key:string) => items.delete(key),
    setItem: (key:string, value:string) => items.set(key,value),
  }});
}

test("R1 returns to the exact native listing and preserves the artist view without including reply text", () => {
  assert.equal(listingDraftHref("artitz:3"), "/b?drawer=glitz&board=sellz&post=sellz%3A3&listing=1&art=1");
  assert.equal(listingDraftHref("giftz:3"), "/b?drawer=glitz&board=giftz&post=giftz%3A3&listing=1");
  assert.equal(listingDraftHref("sellz:3"), "/b?drawer=glitz&board=sellz&post=sellz%3A3&listing=1");
  assert.equal(listingDraftHref("housing:3"), "/b?drawer=houz&board=housing&post=housing%3A3&listing=1");
  assert.equal(listingDraftHref("gigz:3"), "/b?drawer=gigz&board=gigz&post=gigz%3A3&listing=1");
  assert.equal(listingDraftHref("gig-note:3"), listingDraftHref("gigz:3"));
  for (const id of ["giftz:0", "mizzed:4", "sellz:-3", "gigz:9007199254740992", "housing:4&chat=1", "gigz:4:5"]) {
    assert.equal(listingDraftHref(id),null);
  }
});

test("A different viewer, listing, recipient or action cannot restore the private note", () => {
  memory();
  const fields = { note:"Can we meet on Friday?", offer:"45", file: "blob:private" };
  assert.equal(writeListing(post, fields, "one"),true);
  assert.deepEqual(listDrafts(12), [{kind:"listing",id:"sellz:3"}]);
  assert.deepEqual(listDrafts(120), []);
  const key = listingScope(post).key;
  assert.ok(!loadDraft(key)?.body.includes("blob:"));
  assert.equal(loadDraft(key)?.handle, "@seller");
  assert.equal(loadDraft(key)?.title, "Walnut stools");
  assert.deepEqual(readListing(post)?.fields, {note:fields.note,offer:"45"});
  for (const change of [{id:4}, {viewer:2}, {recipient:25}, {intent:"other"}]) {
    assert.equal(readListing({...post,...change}),null);
  }
  for (const viewer of [null,post.recipient]) assert.equal(writeListing({...post,viewer},fields,"other"),false);
  writeListing(post,{note:"New question"},"two");
  clearSentDraft(key,"one");
  assert.equal(readListing(post)?.fields.note,"New question");
  clearSentDraft(key,"two");
  assert.deepEqual(listDrafts(12),[]);
});

test("A Gigz quote, offer, separate question and room note resume without submitting or sharing data", () => {
  memory();
  const gig: ListingTarget = {...post,source:"gigz",intent:"application"};
  const message: ListingTarget = {...gig,source:"gig-note"};
  const housing: ListingTarget = {...post,source:"housing"};
  const quote = {fee:"$350 flat",availability:"Saturday",message:"Any setup time?",quote:true};
  writeListing(gig,quote,"quote");
  writeListing(message,{note:"What is the venue?"},"question");
  writeListing(housing,{note:"Could I visit on Saturday?"},"room");
  assert.deepEqual(readListing(gig)?.fields,quote);
  assert.equal(readListing(message)?.fields.note,"What is the venue?");
  assert.equal(readListing(housing)?.fields.note,"Could I visit on Saturday?");
  const offer = {...gig, id: 5, intent:"offer"};
  const terms = {fee:"$100",callTime:"18:00",details:"Saturday setup"};
  writeListing(offer,terms,"offer");
  assert.deepEqual(readListing(offer)?.fields,terms);
  writeListing(gig,{quote:true, message:"  "},"cleared");
  assert.equal(readListing(gig),null);
  assert.equal(listDrafts(12).length,3);
});
