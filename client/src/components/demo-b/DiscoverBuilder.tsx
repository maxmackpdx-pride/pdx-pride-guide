import { lazy, Suspense, useState } from "react";
import { confirmSheet } from "@/components/ConfirmSheet";
import { useAuth } from "@/context/AuthContext";
import AuthModal from "@/components/AuthModal";
import { useBuilderClose } from "./builders";
import "./DiscoverBuilder.css";

const ResourceForm = lazy(() => import("@/components/PortfolioContactModal"));
const SceneEditor = lazy(() => import("./DiscoverSceneBuilder"));
const TripEditor = lazy(() => import("./DiscoverTripBuilder"));

type Props = { builder: "scenez" | "outzide" | "needz"; onClose: () => void };

function Suggestion({ onClose }: Pick<Props, "onClose">) {
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState("idle");
  useBuilderClose(() => {
    if (status === "sending") return;
    if (status === "sent" || !dirty) { onClose(); return; }
    void confirmSheet({ kicker: "NEEDZ · SUGGESTION", title: "Discard your suggestion?", confirmLabel: "Discard", cancelLabel: "Keep editing", destructive: true }).then(ok => { if (ok) onClose(); });
  });
  return <div onChangeCapture={() => setDirty(true)} aria-busy={status === "sending"}>
    <ResourceForm resourceSheet={setStatus} onClose={onClose} />
  </div>;
}

export default function DiscoverBuilder({ builder, onClose }: Props) {
  "use memo";
  const { user, loading } = useAuth();
  const [auth, setAuth] = useState(false);
  const wait = <p role="status">Opening form…</p>;
  return <div className="bdraft">
    <Suspense fallback={wait}>
      {builder === "needz" ? <Suggestion onClose={onClose} /> : loading ? wait : !user ? <>
        <p>{builder === "outzide" ? "Sign in to plan a visit, choose who can see you and join the destination chat."
          : "Sign in to start a group or update a community you manage."}</p>
        <button className="bdraft-save" type="button" onClick={() => setAuth(true)}>Sign in</button>
        {auth && <AuthModal onClose={() => setAuth(false)} />}
      </> : builder === "scenez" ? <SceneEditor key={user.id} onClose={onClose} /> :
        <TripEditor key={user.id} onClose={onClose} />}
    </Suspense>
  </div>;
}
