import { useContext, useState } from "react";
import { ArrowUpRight, Inbox, MessagesSquare, Radio, UserRound } from "lucide-react";
import { Link } from "wouter";
import { roomPath } from "@shared/discoveryRooms";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerState, MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import ZayDarkGate from "./ZayDarkGate";
import ZayLive from "./ZayLive";
import CityChat from "./CityChat";
import { useDrawerDirectory } from "./hooks";
import { useAuth } from "@/context/AuthContext";
import { useInboxSheet } from "@/context/InboxSheetContext";
import AuthModal from "@/components/AuthModal";
import "./zaydark-room.css";

function NeedzPage() {
  const directory = useDrawerDirectory();
  const rows = (directory.data ?? []).filter(b =>
    /resource|nonprofit|mutual|pantry|shelter|clinic|support|health/i.test(`${b.type} ${b.description ?? ""}`),
  );
  return (
    <div className="md-stack zd-live-room">
      <Link className="zd-button" href={roomPath("needz")} state={{ fromDrawer: true }}>All Needz resources <ArrowUpRight size={17} aria-hidden /></Link>
      {directory.isPending ? <p className="md-status" role="status">Loading resources…</p>
        : directory.isError ? (
          <button type="button" className="zd-button" onClick={() => void directory.refetch()}>
            Try the directory again
          </button>
        ) : rows.map(b => (
          <Link key={b.id} className="md-needz-row" href={`/directory/${b.id}`} state={{ fromDrawer: true }}>
            <strong>{b.name}</strong>
            <span>{[b.neighborhood, b.address].filter(Boolean).join(" · ")}</span>
          </Link>
        ))}
    </div>
  );
}

// Only the city stream lives on the map. Personal and group conversations
// reuse the existing Inbox sheet, which restores focus to the opening button.
export default function ZayDarkRoom() {
  const { user, loading } = useAuth();
  const { openSheet, open: inboxOpen } = useInboxSheet();
  const drawer = useContext(MapDrawerState);
  const [auth, setAuth] = useState<"login" | "register" | null>(null);
  const [needz, setNeedz] = useState(false);
  const name = user?.displayName?.trim();
  const sub: DrawerSubPage = needz && name
    ? { id: "needz", title: "NEEDZ", node: <NeedzPage /> }
    : null;
  return (
    <MapDrawerShell
      room={MAP_DRAWER_ROOMS.zaydark}
      sub={sub}
      onCloseSub={() => setNeedz(false)}
      pages={[{
        id: "room",
        label: "ZAYDARK",
        node: (
          <section className="md-room zd-live-room" aria-label="ZayDark">
            {loading ? <p role="status">Opening ZayDark…</p> : !user ? (
              <>
                <h2><Radio aria-hidden /> City Chat</h2>
                <p>Join City Chat or go live in Portland with your ZayDark alias. 18+ only.</p>
                <div className="zd-tools">
                  <button type="button" className="zd-button zd-primary" onClick={() => setAuth("register")}>Sign up</button>
                  <button type="button" className="zd-button" onClick={() => setAuth("login")}>Sign in</button>
                </div>
                {auth && <AuthModal defaultTab={auth} onClose={() => setAuth(null)} />}
              </>
            ) : !name ? (
              <>
                <h2><UserRound aria-hidden /> Choose a display name</h2>
                <p>Complete your public profile first. City Chat will only show your private alias.</p>
                <a className="zd-button zd-primary" href="/dashboard?edit=profile">Edit profile <ArrowUpRight size={18} aria-hidden /></a>
              </>
            ) : (
              <ZayDarkGate userId={user.id} key={user.id}>{alias=><>
                <div className="zd-tools" role="group" aria-label="ZayDark tools">
                  <button type="button" className="zd-button" onClick={e => openSheet({ view: "inbox", account: "personal" }, e.currentTarget)}>
                    <Inbox size={17} aria-hidden /> Inbox
                  </button>
                  <button type="button" className="zd-button" onClick={e => openSheet({ view: "chats", account: "personal" }, e.currentTarget)}>
                    <MessagesSquare size={17} aria-hidden /> Chats
                  </button>
                  <button type="button" className="zd-button" onClick={() => setNeedz(true)}>Needz</button>
                </div>
                {drawer?.open && !inboxOpen && !needz && <ZayLive key={user.id} account={user.id} name={alias} />}
                <CityChat key={user.id} userId={user.id} alias={alias} />
              </>}</ZayDarkGate>
            )}
          </section>
        ),
      }]}
    />
  );
}
