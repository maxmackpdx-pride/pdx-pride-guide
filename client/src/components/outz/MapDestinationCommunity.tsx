import {createContext, type ComponentType} from 'react';
import type { BuddyPreference } from "@shared/outzBuddy";

export type DestinationSection = "People" | "Rides" | "Mizzed" | "Carpool" | "Conditions" | "Wall" | "Your Trip" | "Buddy Finder" | "Beach community";
type Intent = { initial: DestinationSection; draft?: string };
export type OpenDestination = (id: string, section?: DestinationSection, wallPostId?: string) => void;
export type DestinationCardProps = Intent & { initialBuddyFilter?: BuddyPreference | null; wallPostId?:string; placeId: string; onClose: () => void };

// The site supplies its authenticated card. Portable profile objects can still
// mount the published map on their own, without importing the entire site.
export const DestinationCardRenderer = createContext<ComponentType<DestinationCardProps> | null>(null);
