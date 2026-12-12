import { WorldSlider2, type WorldDockProps } from "./WorldSlider2";
import "./MobileWorldDock.css";

// The Hub lives in the pull-up sheet. The other twelve worlds keep their
// production links and the same ordering, gestures and keyboard shortcuts.
export function MobileWorldDock(props: WorldDockProps) {
  return (
    <nav className="mobile-world-dock" aria-label="Worlds">
      <WorldSlider2 {...props} />
    </nav>
  );
}

export default MobileWorldDock;
