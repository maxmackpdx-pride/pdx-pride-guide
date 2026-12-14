import { useRef } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/context/AuthContext";
import { CardArtworkGlass } from "@/components/CardArtworkGlass";
import { Button } from "@/components/ds/Button";
import { DoorLabel, PlanChips, doorLabels } from "@/components/afterz/AfterzPlan";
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
  const door = night.role === "host" ? "host" : deciding ? "guest" : null;
  const action = door ? doorLabels[door] : night.role === "accepted" ? "Open room" : "View invitation";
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
        <h3 className="md-invite__title">
          <button
            className="md-night-open"
            type="button"
            onClick={open}
            aria-label={action + " · " + night.title}
          >
            {night.title}
          </button>
        </h3>
        <span className="md-invite__host">
          Hosted by {night.hostName}
          {night.eventTitle && " · After " + night.eventTitle}
        </span>
        <PlanChips plan={night.plan}/>
        <div className="md-night-actions">
          <Button
            type="button"
            className="az-card-action"
            onClick={open}
            variant="solid"
            accent="yellow"
            style={{ "--c": "var(--md-accent)" }}
          >
            {door ? <DoorLabel role={door}/> : action}
          </Button>
          {!deciding && night.role !== "host" && (
            <span className="md-invite__host">
              {night.role === "accepted" ? <DoorLabel role="accepted"/> : readableStatus[night.role]}
            </span>
          )}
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
  const trigger = useRef<HTMLElement | null>(null);
  function select(next: string | null) {
    if (next && document.activeElement instanceof HTMLElement)
      trigger.current = document.activeElement;
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("gathering", next);
    else url.searchParams.delete("gathering");
    navigate(url.pathname + url.search + url.hash, { replace: true });
    if (!next)
      requestAnimationFrame(() =>
        trigger.current?.focus({ preventScroll: true }),
      );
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
              invitationCard={InviteCard}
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
