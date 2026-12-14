import { lazy, Suspense } from "react";
import { useAuth } from "@/context/AuthContext";
import WorldDrawerHead from "@/components/world/WorldDrawerHead";
import "./NightWorld.css";

const screens = {
  afterz: lazy(() => import("./NightAfterz")),
  ridez: lazy(() => import("./NightRidez")),
  zaydark: lazy(() => import("./NightDark")),
};
const labels = { afterz: "Afterz", ridez: "Ridez", zaydark: "ZayDark" };
export default function NightWorld({ world, collapsed = false }: { world: keyof typeof screens; collapsed?: boolean }) {
  "use memo";
  const { user, loading } = useAuth();
  const Screen = screens[world];
  const waiting = <p role="status">Opening {labels[world]}…</p>;
  return (
    <section className="b-night" data-night={world} aria-label={labels[world]}>
      <WorldDrawerHead asset={world} name={labels[world]} />
      {/* A header-only snap must end Live, just like leaving the drawer. */}
      {!(collapsed && world === "zaydark") && <Suspense fallback={waiting}>
        {loading ? waiting : <Screen key={world + ":" + (user?.id ?? "guest")} />}
      </Suspense>}
    </section>
  );
}
