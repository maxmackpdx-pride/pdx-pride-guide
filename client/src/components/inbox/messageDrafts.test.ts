import {test, beforeEach, after} from "node:test";
import assert from "node:assert/strict";
import {clearSentDraft, draftKey, listDrafts, loadDraft, saveDraft} from "./messageDrafts";

const original = Object.getOwnPropertyDescriptor(globalThis,"sessionStorage");
const draft = {body:"For your eyes only",handle:"@poster",requestId:"first",attempted:false};
beforeEach(()=>{
  const data = new Map<string,string>();
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{
    get length() {return data.size;},
    key:(i:number)=>Array.from(data.keys())[i] ?? null,
    setItem:(key:string,value:string)=>data.set(key,value),
    getItem:(key:string)=>data.get(key) ?? null,
    removeItem:(key:string)=>data.delete(key),
  }});
});
after(()=>{
  if (original) Object.defineProperty(globalThis,"sessionStorage",original);
  else Reflect.deleteProperty(globalThis,"sessionStorage");
});

test("private drafts belong to the member, composer and original thread",()=>{
  const key = draftKey(12,"thread","t1");
  assert.equal(saveDraft(key,draft),true);
  assert.deepEqual(loadDraft(key),draft);
  for(const other of [draftKey(1,"thread","t1"),draftKey(12,"new","t1"),draftKey(12,"thread","t2")])
    assert.equal(loadDraft(other),null);
  assert.deepEqual(listDrafts(1),[]);
  assert.deepEqual(listDrafts(12),[{kind:"thread",id:"t1"}]);
});

test("retry retains its request ID and stale acknowledgements cannot clear newer edits",()=>{
  const key = draftKey(5,"thread","one");
  saveDraft(key,{...draft,attempted:true});
  assert.deepEqual(loadDraft(key),{...draft,attempted:true});
  saveDraft(key,{...draft,body:"New note",requestId:"second"});
  clearSentDraft(key,"first");
  assert.equal(loadDraft(key)?.body,"New note");
  clearSentDraft(key,"second");
  assert.deepEqual(listDrafts(5),[]);
});

test("R1 can resume existing Mizzed and listing drafts without indexing private content",()=>{
  const mizzed = {body:draft.body,requestId:"private"};
  sessionStorage.setItem("zaylist.mizzed.draft.23.123", JSON.stringify(mizzed));
  sessionStorage.setItem("zaylist.mizzed.draft.23.bad/path", JSON.stringify(mizzed));
  sessionStorage.setItem("zaylist.mizzed.draft.23.56", "malformed");
  const key=draftKey(23,"listing","sellz:14");
  saveDraft(key,{...draft,title:"Two stools"});
  assert.equal(loadDraft(key)?.title,"Two stools");
  assert.deepEqual(listDrafts(23),[{kind:"mizzed",id:"123"},{kind:"listing",id:"sellz:14"}]);
  saveDraft(key,{...draft,body:"    "});
  assert.equal(loadDraft(key),null);
});

test("blocked tab storage never claims to save or recover a draft",()=>{
  Object.defineProperty(globalThis,"sessionStorage",{configurable:true,get(){throw new Error("Disabled");}});
  const key = draftKey(2,"new","ordinary");
  assert.equal(saveDraft(key,draft),false);
  assert.deepEqual(listDrafts(2),[]);
  assert.equal(loadDraft(key),null);
  assert.doesNotThrow(()=>clearSentDraft(key,draft.requestId));
});
