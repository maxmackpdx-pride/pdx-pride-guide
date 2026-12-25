import type { ReactNode } from "react";
import { NeedzFood } from "@/components/discovery/NeedzFood";

export default function DiscoverFood({ onBack, urgent }: { onBack?: () => void; urgent?: ReactNode }) {
  "use memo";
  return <NeedzFood onBack={onBack} urgent={urgent} inDrawer />;
}
