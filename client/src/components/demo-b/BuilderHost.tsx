import { lazy, Suspense, useCallback, useLayoutEffect, useRef, type CSSProperties } from "react";
import { X } from "lucide-react";
import { BuilderCloseContext, type BuilderName } from "./builders";
import "./BuilderHost.css";

const EventForm = lazy(() => import("./EventBuilder"));
const PlaceForm = lazy(() => import("./PlaceBuilder"));
const Profile = lazy(() => import("./ProfileBuilder"));
const Discovery = lazy(() => import("./DiscoverBuilder"));
const Market = lazy(() => import("./MarketBuilder"));

const forms = {
  eventz: ["Post an event", "--room-eventz"],
  placez: ["Add a place", "--room-placez"],
  profile: ["My profile", "--neon-cyan"],
  artitz: ["List your art", "--neon-magenta"],
  giftz: ["Post in Giftz", "--room-giftz"],
  sellz: ["List an item", "--room-sellz"],
  gigz: ["Post in Gigz", "--room-gigz-ink"],
  mizzed: ["Post a Mizzed", "--room-mizzed"],
  housing: ["Post in My Hoüz", "--room-hauz"],
  scenez: ["Community", "--neon-cyan"],
  outzide: ["Plan an outing", "--room-outz"],
  needz: ["Suggest a resource", "--green-acid"],
} as const satisfies Record<BuilderName, readonly [string, string]>;

type Props = {builder: BuilderName; onClose: () => void};
function BuilderContent({builder, onClose}: Props) {
  switch (builder) {
    case "eventz": return <EventForm onClose={onClose} />;
    case "placez": return <PlaceForm onClose={onClose} />;
    case "profile": return <Profile onClose={onClose} />;
    case "scenez": case "outzide": case "needz":
      return <Discovery builder={builder} onClose={onClose} />;
    default:
      return <Market builder={builder} onClose={onClose} />;
  }
}

// A full sheet in the same app. Modal pickers and account prompts continue
// to use their existing portals, focus scopes and dismissal handlers.
export default function BuilderHost({builder, onClose}: Props) {
  const [title, token] = forms[builder];
  const heading = useRef<HTMLHeadingElement>(null);
  const request = useRef<(() => void) | null>(null);
  const register = useCallback((handler: () => void) => {
    request.current = handler;
    return () => { if (request.current === handler) request.current = null; };
  }, []);
  const close = () => (request.current ?? onClose)();
  useLayoutEffect(() => { heading.current?.focus({preventScroll:true}); }, [builder]);
  return <section className="b-builder" aria-labelledby="b-form-title" data-builder={builder}
    style={{"--builder-accent": "var(" + token + ")" } as CSSProperties}
    onKeyDown={event => {
      if (event.key !== "Escape" || event.defaultPrevented ||
          !event.currentTarget.contains(event.target as Node) ||
          (event.target as HTMLElement).closest('[role="dialog"],[role="listbox"],[role="combobox"],dialog,select')) return;
      event.stopPropagation();
      close();
    }}>
    <header className="b-builder__head">
      <h1 id="b-form-title" tabIndex={-1} ref={heading}>{title}</h1>
      <button type="button" onClick={close} aria-label="Close builder"><X size={21} aria-hidden /></button>
    </header>
    <div className="b-builder__body" data-no-pull-to-refresh>
      <BuilderCloseContext.Provider value={register}>
        <Suspense fallback={<p className="b-builder__wait" role="status">Opening {title}…</p>}>
          <BuilderContent builder={builder} onClose={onClose} />
        </Suspense>
      </BuilderCloseContext.Provider>
    </div>
  </section>;
}
