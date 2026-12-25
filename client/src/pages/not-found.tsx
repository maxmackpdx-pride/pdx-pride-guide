import { useLocation } from "wouter";
import PageRecovery from "@/components/PageRecovery";
import { usePageSeo } from "@/hooks/usePageSeo";

const ROOMS = [
  { paths: ["events", "schedule", "submit"], section: "Eventz", href: "/events", label: "Browse Eventz", description: "This event address is no longer available. Find upcoming parties, shows, and gatherings on Eventz." },
  { paths: ["outz", "outzide"], section: "Outzide", href: "/outzide", label: "Explore Outzide", description: "This outdoor destination isn't at this address. Explore the Northwest map to find your next spot." },
  { paths: ["z"], section: "Z/ List", href: "/z", label: "Find a community", description: "This community address isn't available. Find your people in Z/ List." },
  { paths: ["my-houz", "houz", "the-hauz", "hausing", "housing"], section: "My Hoüz", href: "/boardz?board=housing", label: "Browse housing", description: "This housing address isn't available. Browse current rooms, roommates, and households on My Hoüz." },
  { paths: ["u", "dashboard", "inbox", "settings"], section: "Your Zaylist", href: "/b?drawer=hub", label: "Return to Hub", description: "This account or profile address isn't available. Your Hub is the place to return to your Zaylist." },
  { paths: ["map", "directory", "gifting", "sellz", "pride-work", "spotted"], section: "PlaceZ", href: "/placez/map", label: "Explore PlaceZ", description: "This address isn't on the map. Explore places, posts, and people around Portland on PlaceZ." },
];

export default function NotFound() {
  const [location] = useLocation();
  const segment = location.split("?")[0].split("/")[1];
  const room = ROOMS.find(room => room.paths.includes(segment));
  usePageSeo("Page not found | Zaylist", "Find your way back to Zaylist's events, maps, and communities.");
  return <PageRecovery section={room?.section || "Zaylist · 404"} title="Link unavailable"
    description={room?.description || "We couldn’t find that page. Check the link or open Help to find what you need."}
    href={room?.href || "/hub/help"} label={room?.label || "Open Help"} />;
}
