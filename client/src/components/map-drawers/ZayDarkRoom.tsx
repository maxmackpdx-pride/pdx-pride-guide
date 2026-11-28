/**
 * Five Map Drawers — ZAYDARK room.
 *
 * ZayDark law: NO board, NO page 0. One page. The buttons are ZAYDARK /
 * ACTION / CHECK IN / NEEDZ — THE LIST DECIDES and NEARBY NOW are removed
 * and must never come back. The city chat is text-only and always there.
 * The room is visible only once a profile exists (permissions tree).
 * Check-in visibility line: checked-in members in the room only, and it
 * clears at 6 AM.
 *
 * Gaps (flagged in the handoff, never faked): the demo's live city-chat
 * stream has no dedicated production endpoint — the chats list below is
 * the real /api/chats/mine. The put-me-on-the-map timer and the radius
 * control are demo-local in the demo; no production endpoint backs the
 * timer, so ACTION renders the honest state, not a fake countdown.
 */
import { useState } from "react";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell, type DrawerSubPage } from "./MapDrawerShell";
import { useMyChats, useDrawerDirectory } from "./hooks";
import { useAuth } from "@/context/AuthContext";

type Section = "zaydark" | "action" | "checkin" | "needz";

function CityChat() {
  const chats = useMyChats();
  if (chats.isPending) return <p className="md-status" role="status">Loading chats…</p>;
  if (chats.isError) return <p className="md-status" role="alert">Chats could not load.</p>;
  if (!chats.data?.length) return <p className="md-status">No chats yet. The city room fills as the night does.</p>;
  return (
    <div className="md-city-chat">
      {chats.data.map(chat => (
        <a key={chat.id} className="md-city-chat__row" href={`/chats/${chat.id}`}>
          <strong>{chat.title}</strong>
          {chat.lastMessagePreview && <span>{chat.lastMessagePreview}</span>}
        </a>
      ))}
    </div>
  );
}

function NeedzPage() {
  const directory = useDrawerDirectory();
  if (directory.isPending) return <p className="md-status" role="status">Loading resources…</p>;
  const rows = (directory.data ?? []).filter(b =>
    /resource|nonprofit|mutual|pantry|shelter|clinic|support|health/i.test(`${b.type} ${b.description ?? ""}`),
  );
  if (!rows.length) return <p className="md-status">No resources listed right now.</p>;
  return (
    <div className="md-stack">
      {rows.map(b => (
        <a key={b.id} className="md-needz-row" href={`/directory/${b.id}`}>
          <strong>{b.name}</strong>
          <span>{[b.neighborhood, b.address].filter(Boolean).join(" · ")}</span>
        </a>
      ))}
    </div>
  );
}

export default function ZayDarkRoom() {
  const room = MAP_DRAWER_ROOMS.zaydark;
  const { user } = useAuth();
  const [section, setSection] = useState<Section>("zaydark");
  const hasProfile = !!user && (!!(user as any).profile || !!(user as any).displayName);

  const sub: DrawerSubPage = section === "needz"
    ? { id: "needz", title: "NEEDZ", node: <NeedzPage /> }
    : section === "action"
      ? {
          id: "action",
          title: "ACTION",
          node: (
            <div className="md-action-page">
              <p>Put yourself on the map for the room — visible to checked-in members in this room only.</p>
              <p className="md-status">
                The on-the-map timer has no production endpoint yet; it is flagged in the handoff
                rather than faked here.
              </p>
            </div>
          ),
        }
      : section === "checkin"
        ? {
            id: "checkin",
            title: "CHECK IN",
            node: (
              <div className="md-action-page">
                <p>Checked-in members in the room only. The list clears at 6 AM.</p>
                <p className="md-status">
                  Check-ins ride the existing event check-in surfaces; a room-wide check-in
                  endpoint is a flagged gap in the handoff.
                </p>
              </div>
            ),
          }
        : null;

  return (
    <MapDrawerShell
      room={room}
      sub={sub}
      onCloseSub={() => setSection("zaydark")}
      pages={[
        {
          id: "room",
          label: "ZAYDARK",
          node: (
            <div className="md-room">
              {!hasProfile
                ? <p className="md-status">ZayDark opens once your profile exists. Finish your profile and the room is here.</p>
                : (
                  <>
                    <div className="md-zd-buttons" role="group" aria-label="ZayDark sections">
                      <button type="button" className="md-tile" aria-pressed={section === "zaydark"} onClick={() => setSection("zaydark")}>ZAYDARK</button>
                      <button type="button" className="md-tile" aria-pressed={section === "action"} onClick={() => setSection("action")}>ACTION</button>
                      <button type="button" className="md-tile" aria-pressed={section === "checkin"} onClick={() => setSection("checkin")}>CHECK IN</button>
                      <button type="button" className="md-tile" aria-pressed={section === "needz"} onClick={() => setSection("needz")}>NEEDZ</button>
                    </div>
                    <section aria-label="City chat">
                      <h3 className="md-section">CITY CHAT</h3>
                      <CityChat />
                    </section>
                  </>
                )}
            </div>
          ),
        },
      ]}
    />
  );
}
