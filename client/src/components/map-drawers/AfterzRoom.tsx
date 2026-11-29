import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { CardArtworkGlass } from "@/components/CardArtworkGlass";
import { Button } from "@/components/ds/Button";
import NightDrawer from "@/components/afterz/NightDrawer";
import { readableStatus } from "@/components/afterz/AfterzInvitations";
import type { AfterzListing } from "@/components/afterz/AfterzNightCard";
import ReminderButton from "@/components/afterz/ReminderButton";
import { afterzVibeLabel } from "@shared/afterzWindow";
import { MAP_DRAWER_ROOMS } from "./config";
import { MapDrawerShell } from "./MapDrawerShell";
import { DrawerBoard } from "./DrawerBoard";
import { useRoomBoardPosts } from "./hooks";

function InviteCard({
  night,
  open,
}: {
  night: AfterzListing;
  open: () => void;
}) {
  const deciding = night.role === "guest" || night.role === "passed";
  const action = deciding
    ? "I want to come"
    : night.role === "host"
      ? "Manage guests"
      : night.role === "accepted"
        ? "You’re in · Open room"
        : readableStatus[night.role];
  return (
    <article
      className="md-invite md-night-card pdx-glass-rebind"
      aria-label={night.title}
    >
      {night.poster && (
        <img
          className="md-night-art"
          src={night.poster}
          alt=""
          loading="lazy"
        />
      )}
      <CardArtworkGlass />
      <div className="md-night-content">
        <span className="md-invite__kicker">
          {night.vibe ? afterzVibeLabel(night.vibe) : "Private invitation"}
        </span>
        <h3 className="md-invite__title">{night.title}</h3>
        <span className="md-invite__host">
          Hosted by {night.hostName}
          {night.eventTitle && " · After " + night.eventTitle}
        </span>
        <div className="md-night-actions">
          <Button
            type="button"
            variant="solid"
            accent="yellow"
            style={{ "--c": "var(--md-accent)" }}
            onClick={open}
          >
            {action}
          </Button>
          {deciding && (
            <ReminderButton
              id={night.id}
              reminded={!!night.reminded}
              className="md-yes"
            />
          )}
        </div>
      </div>
    </article>
  );
}

export default function AfterzRoom() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const board = useRoomBoardPosts("afterz");
  const id = new URLSearchParams(useSearch()).get("gathering");
  function select(next: string | null) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("gathering", next);
    else url.searchParams.delete("gathering");
    navigate(url.pathname + url.search + url.hash, { replace: true });
  }
  return (
    <MapDrawerShell
      room={MAP_DRAWER_ROOMS.afterz}
      onCloseSub={() => select(null)}
      sub={
        id
          ? {
              id,
              title: "INVITATION",
              node: (
                <NightDrawer
                  key={id}
                  inSubpage
                  showWordmark={false}
                  roomId={id}
                  onRoomChange={select}
                />
              ),
            }
          : null
      }
      pages={[
        {
          id: "room",
          label: "AFTERZ",
          node: (
            <NightDrawer
              showWordmark={false}
              roomId={null}
              onRoomChange={select}
              renderInvitation={(night, open) => (
                <InviteCard key={night.id} night={night} open={open} />
              )}
            />
          ),
        },
        {
          id: "board",
          label: "BOARD",
          node: (
            <DrawerBoard
              posts={board.data}
              loading={!!user && board.isPending}
              error={board.isError}
              onOpen={(p) => select(p.id)}
              emptyText={
                user
                  ? "No invitations on your board."
                  : "Sign in to see your board."
              }
            />
          ),
        },
      ]}
    />
  );
}
