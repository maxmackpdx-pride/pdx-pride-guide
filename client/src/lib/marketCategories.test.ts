import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketCategoryOptions } from "../components/board/MarketCategoryOptions";
import { marketCategoryMatches, marketGroups } from "./marketCategories";

test("Giftz and Sellz render complete category choices without any inventory", () => {
  const required = [
    "Apparel", "Classifieds", "Electronics", "Entertainment", "Family", "Garden & Outdoor",
    "Hobbies", "Home Goods", "Home Improvement Supplies", "Pet Supplies", "Property Rentals",
    "Sporting Goods", "Toys & Games", "Vehicles", "Musical Instruments", "Office Supplies",
    "Circuit Party Wear", "Kink Gear", "Leather / Rubber / Fetish Wear", "Leather and gear",
    "Camping / Beach / River Gear", "Party Closet", "Pride Weekend Stuff", "Art", "Drag",
  ];
  for (const board of ["giftz", "sellz"] as const) {
    const html = renderToStaticMarkup(createElement("select", { defaultValue: "Art" },
      createElement(MarketCategoryOptions, { board })));
    const options = Array.from(html.matchAll(/<option[^>]*>([^<]+)<\/option>/g), m => m[1].replaceAll("&amp;", "&"));
    assert.equal(new Set(options).size, options.length);
    for (const item of required) assert.ok(options.includes(item), item);
    assert.equal(options.includes("Free Stuff"), board === "giftz");
    assert.match(html, /<option selected="">Art<\/option>/);
  }
});

test("Pet Play can be filtered by gear group, section, or exact item, separate from pet supplies", () => {
  const gear = "Kink, Fetish & Circuit Wear";
  const items = ["Hoods", "Tails", "Collars and leashes", "Mitts and paws"].map(name => "Pet Play · " + name);
  assert.deepEqual(marketGroups["Pet Play"], items);
  for (const item of items) {
    for (const filter of ["", gear, "Pet Play", item]) assert.ok(marketCategoryMatches(item, filter));
    assert.ok(!marketCategoryMatches(item, "Pet Supplies"));
  }
  assert.ok(!marketCategoryMatches(items[0], items[1]));
  assert.ok(!marketCategoryMatches("Pet Stuff", "Pet Play"));
  assert.ok(marketCategoryMatches("Pet Stuff", "Pet Supplies"));
  assert.ok(marketCategoryMatches("Circuit Party Wear", gear));
  assert.ok(marketCategoryMatches("Leather and gear", gear));
  assert.ok(!marketCategoryMatches("Leather and gear", "Pet Play"));
});

test("old categories stay reachable without duplicating standard options", () => {
  const html = renderToStaticMarkup(createElement(MarketCategoryOptions, {
    board: "giftz", inventory: ["Costumes and Theme Wear", "Free Stuff", "Old category"],
  }));
  assert.equal(html.match(/<option>Costumes and Theme Wear<\/option>/g)?.length, 1);
  assert.equal(html.match(/<option>Free Stuff<\/option>/g)?.length, 1);
  assert.ok(html.includes("<option>Old category</option>"));
  assert.ok(marketCategoryMatches("Old category", "Old category"));
  assert.ok(!marketCategoryMatches("Old category", "toString"));
});
