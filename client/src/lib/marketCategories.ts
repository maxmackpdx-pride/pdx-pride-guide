// Category strings are stored on listings and in shared links. Keep the original
// Giftz and Sellz values selectable, including their different names for gear.
export type MarketBoard = "giftz" | "sellz";

const gear = "Kink, Fetish & Circuit Wear";
const petPlay = "Pet Play";
const petItems = ["Hoods", "Tails", "Collars and leashes", "Mitts and paws"].map(item => `${petPlay} · ${item}`);

// Each parent can be posted to directly or used as a filter for the whole group.
export const marketGroups: Record<string, string[]> = {
  Apparel: ["Clothing", "Shoes", "Jewelry & Accessories", "Bags & Luggage", "Beauty / Grooming"],
  "Party Closet": ["Drag", "Costumes and Theme Wear", "Event Supplies", "Pride Weekend Stuff"],
  [gear]: ["Kink Gear", "Leather / Rubber / Fetish Wear", "Leather and gear", "Circuit Party Wear"],
  [petPlay]: petItems,
  Vehicles: ["Cars & Trucks", "Motorcycles", "RVs & Campers", "Boats", "Trailers", "Auto Parts & Accessories"],
  "Property Rentals": [],
  "Property for Sale": [],
  Classifieds: [],
  Electronics: ["Cell Phones & Accessories", "Computers", "Cameras", "Audio", "TVs"],
  Entertainment: ["Books and Media", "Movies & Music", "Video Games & Consoles", "Tickets", "Tickets or Passes"],
  Family: ["Baby & Kids", "Health & Beauty"],
  "Garden & Outdoor": ["Outdoor", "Garden", "Patio Furniture"],
  Hobbies: ["Art", "Art and Craft Supplies", "Antiques", "Collectibles", "Musical Instruments"],
  "Home Goods": ["Home", "Furniture", "Appliances", "Kitchen", "Decorations", "Bedding & Bath"],
  "Home Improvement Supplies": ["Tools", "Building Materials"],
  "Office Supplies": [],
  "Pet Supplies": ["Pet Stuff"],
  "Sporting Goods": ["Bicycles", "Exercise Equipment", "Camping / Beach / River Gear"],
  "Toys & Games": [],
  Miscellaneous: ["Other"],
};

export function marketCategoryMatches(category: string | undefined, filter: string): boolean {
  if (!filter || filter === category) return true;
  if (!category) return false;
  if (filter === gear && (category === petPlay || petItems.includes(category))) return true;
  return Object.hasOwn(marketGroups, filter) && marketGroups[filter].includes(category);
}

const standard = new Set(Object.entries(marketGroups).flatMap(([parent, items]) => [parent, ...items]));
export function additionalMarketCategories(board: MarketBoard, inventory: string[]): string[] {
  return inventory.filter(category => !standard.has(category) && !(board === "giftz" && category === "Free Stuff"));
}
