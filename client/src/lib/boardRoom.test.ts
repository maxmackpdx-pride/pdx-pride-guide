import assert from "node:assert/strict";
import test from "node:test";
import { boardBrowseHref } from "./boardBrowseHref";
import { listingHref, boardListHref, boardRoom, needsBoardPage, selectedBoardPost } from "./boardRoom";
import { outzMissedSource } from "./outzBoardPost";

test("Boardz handoffs retain their typed ID and drawer across numeric and shared links", () => {
  for (const [board, room] of Object.entries({
    housing:"houz", mizzed:"mizzed", gigz:"gigz", giftz:"boardz", sellz:"boardz", outz:"outzide",
  })) {
    for (const search of ["board=" + board + "&post=72", "post=" + board + "%3A72", "board=all&post=" + board + ":72"]) {
      const params = new URLSearchParams(search);
      assert.deepEqual(selectedBoardPost(params), {category:board, id:72});
      assert.equal(boardRoom(params), room);
      assert.equal(needsBoardPage(params), false);
    }
  }
  for (const post of ["-1", "gigz:3e4", "outz:0", "sellz:9007199254740993", "other:3", "gigz:3:4"]) {
    assert.equal(selectedBoardPost(new URLSearchParams({board:"gigz",post})), null);
  }
});

test("housing tools preserve the requested intent and scope when closing directly opened cards", () => {
  const url = boardBrowseHref("housing", "post=41&view=tools&type=FORMING&join=1");
  const params = new URL(url, "https://test.invalid").searchParams;
  assert.equal(boardRoom(params), "houz");
  assert.equal(needsBoardPage(params), false);
  assert.equal(params.get("join"), "1");
  const list = new URL(boardListHref(params, "housing"), "https://test.invalid");
  assert.equal(list.searchParams.get("intent"), "forming");
  assert.equal(list.searchParams.get("mine"), "1");
  assert.equal(list.searchParams.has("post"), false);
  assert.equal(list.searchParams.has("join"), false);
  assert.equal(needsBoardPage(list.searchParams), false);
  assert.equal(needsBoardPage(new URLSearchParams("board=housing&saved=1")), false);
});

test("contextual composers, archives and advanced filters keep the full tool in the drawer", () => {
  for (const input of ["board=mizzed&compose=1&event=38", "board=housing&tags=pets", "archive=1", "board=all&saved=1"]) {
    assert.equal(needsBoardPage(new URLSearchParams(input)), true);
  }
  for (const input of ["board=gigz", "board=mizzed&compose=1", "board=sellz", "board=giftz&intent=iso"]) {
    assert.equal(needsBoardPage(new URLSearchParams(input)), false);
  }
});

test("Outzide shared posts return to the world unless a list context was requested", () => {
  assert.equal(boardListHref(new URLSearchParams("board=outz&post=8"), "outz"), "/b?drawer=outzide");
  assert.equal(boardListHref(new URLSearchParams("post=outz:8"), "outz"), "/b?drawer=outzide");
  const list = boardListHref(new URLSearchParams("board=outz&post=8&saved=1"), "outz");
  assert.equal(list, "/boardz?board=outz&saved=1");
});

test("an Outzide connection points to the exact destination wall post", () => {
  const {href} = outzMissedSource("silver-falls", "Silver Falls", 991);
  const url = new URL(href, "https://test.invalid");
  assert.equal(url.pathname, "/outzide");
  assert.deepEqual(Object.fromEntries(url.searchParams), {item:"silver-falls", tab:"Mizzed", wallPost:"991"});
});

test("public 2.0 listing links stay in the owning world and preserve the qualified ID", () => {
  for (const [category,room] of [["housing","houz"],["mizzed","mizzed"],["gigz","gigz"],["giftz","glitz"],["sellz","glitz"],["outz","outzide"]] as const) {
    const url = new URL(listingHref(category, category + ":18"), "https://test.invalid");
    assert.equal(url.pathname,"/b");
    assert.equal(url.searchParams.get("drawer"),room);
    assert.deepEqual(selectedBoardPost(url.searchParams),selectedBoardPost(new URLSearchParams("board=" + category + "&post=18")));
    assert.ok(boardListHref(url.searchParams,category).startsWith("/b?drawer="+room));
  }
});
