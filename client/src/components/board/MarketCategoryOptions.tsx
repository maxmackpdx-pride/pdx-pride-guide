import * as React from "react";
import { additionalMarketCategories, marketGroups, type MarketBoard } from "@/lib/marketCategories";

// Native selects allow one optgroup level. Keep Pet Play directly under the gear
// section and include the section name in the saved value for search and sharing.
export function MarketCategoryOptions({ board, inventory = [] }: {
  board: MarketBoard;
  inventory?: string[];
}) {
  return <>
    {Object.entries(marketGroups).map(([parent, items]) => items.length
      ? <optgroup key={parent} label={parent === "Pet Play" ? "Kink & Fetish / Pet Play" : parent}>
          <option>{parent}</option>
          {items.map(item => <option key={item}>{item}</option>)}
        </optgroup>
      : <option key={parent}>{parent}</option>)}
    {/* Sellz requires a positive price. Free listings belong in Giftz. */}
    {board === "giftz" && <option>Free Stuff</option>}
    {additionalMarketCategories(board, inventory).map(item => <option key={item}>{item}</option>)}
  </>;
}
