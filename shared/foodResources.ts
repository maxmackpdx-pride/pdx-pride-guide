export const FOOD_TYPES = ['groceries', 'meals', 'produce', 'snap'] as const;
export type FoodType = typeof FOOD_TYPES[number];
export const NEEDZ_ZIP_ERROR = 'Enter a five-digit ZIP code in Oregon or Vancouver, WA.';

/** Regional search only. Keep the Vancouver directory's Southwest Washington
 * service area. Food Finder determines actual coverage for each ZIP. */
export function needzZipArea(zip: string): 'OR' | 'VAN' | null {
  if (!/^\d{5}$/.test(zip)) return null;
  if (zip.startsWith('97')) return 'OR';
  return zip.startsWith('986') ? 'VAN' : null;
}
export interface FoodResource {
  id: string; name: string; address: string; distance: string | null;
  categories: string[]; hours: string[]; notes: string; serviceArea: string;
  phone: string | null; website: string | null; sourceUrl: string;
  onlineUrl: string | null; onlineLabel: string | null;
}
export interface FoodResults {
  resources: FoodResource[]; zip: string; type: FoodType; page: number;
  totalPages: number; total: number; fetchedAt: string; stale: boolean;
  sourceUrl: string;
}
