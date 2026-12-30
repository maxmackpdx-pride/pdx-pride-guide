import { forwardRef, type ReactNode } from "react";
import { Divider } from "@/components/ds/Divider";
import { navGlassPointer } from "@/components/ui/nav-glass";

/**
 * Board 34: the site header's shell. It owns the glass, the bottom seam and the
 * map-surface flag; Nav fills it with the row. The desktop row and the phone top
 * bar are this one shell (components/nav.css switches the layout); the dock
 * is MobileDockShell.
 */
export const NavShell = forwardRef<HTMLElement, { mapSurface?: boolean; loading?: boolean; children: ReactNode }>(
  function NavShell({ mapSurface, loading, children }, ref) {
    return (
      <header
        ref={ref}
        className="site-header site-header--real-seam site-header--compact site-header--caption-split z-glass site-header--glass"
        data-nav-surface="solid"
        data-seam="bottom"
        data-map-surface={mapSurface || undefined}
        onPointerMove={navGlassPointer}
        onPointerLeave={navGlassPointer}
      >
        {/* Approved glass-nav hover (2026-09-08): a pointer-local 3.5% sheen
            drawn from --pointer-x/--pointer-y, not a flat fill on the button. */}
        <span className="z-glass__pointer" aria-hidden="true" />
        {children}
        <Divider seam thin loading={loading} className="site-header-rainbow-seam" />
      </header>
    );
  },
);
