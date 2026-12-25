import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { useModalA11y } from "@/hooks/useModalA11y";
import { apiRequest } from "@/lib/queryClient";
import type { MissedConnectionPost } from "@/components/MissedConnectionsPanel";
import { connectionsForListing, fanSlots } from "./flyerBoardBehavior";
import "./FlyerConnections.css";

export function useFlyerConnections(archived: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["/api/missed-connections", "flyer-wall", user?.id ?? null],
    enabled: archived,
    staleTime: 30000,
    gcTime: 0,
    queryFn: async () => {
      const posts = await Promise.all(
        ["", "?status=expired"].map(
          async (query) =>
            (await apiRequest("GET", "/api/missed-connections" + query)).json() as Promise<
              MissedConnectionPost[]
            >,
        ),
      );
      return [...new Map(posts.flat().map((p) => [p.id, p])).values()];
    },
  });
}

export default function FlyerConnections({
  event,
  posts,
}: {
  event: { id: number; title: string; venueName: string };
  posts: MissedConnectionPost[];
}) {
  const list = connectionsForListing(posts, event.id, event.venueName);
  const [selected, select] = useState<number | null>(null);
  const index = list.findIndex((p) => p.id === selected);
  const close = () => select(null);
  const ref = useModalA11y({ open: index >= 0, onClose: close });
  if (!list.length) return null;
  const move = (step: number) => select(list[(index + step + list.length) % list.length].id);
  return (
    <>
      <button
        type="button"
        className="dbfw-notes"
        aria-label={"Fan out mizzed connections for " + event.title}
        onClick={() => select(list[0].id)}
      >
        Mizzed · {list.length}
      </button>
      {index >= 0 &&
        createPortal(
          <div
            className="archive-notes"
            role="dialog"
            ref={ref}
            tabIndex={-1}
            aria-label={"Mizzed connections for " + event.venueName}
            aria-modal="true"
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.stopPropagation();
                e.preventDefault();
                move(e.key === "ArrowRight" ? 1 : -1);
              }
            }}
          >
            <div className="archive-stack">
              <button type="button" aria-label="Close mizzed connections" onClick={close}>
                Close
              </button>
              <h2>{event.venueName}</h2>
              <div className="archive-cards" aria-live="polite">
                {fanSlots(list.length, index).map(({ index: i, offset }) => {
                  const post = list[i];
                  const expired =
                    post.status === "EXPIRED" || (!!post.closesAt && Date.parse(post.closesAt) <= Date.now());
                  return (
                    <article
                      className="fancard"
                      key={post.id}
                      inert={offset !== 0}
                      aria-hidden={offset !== 0}
                      style={{
                        transform: "translateX(" + offset * 8 + "px) rotate(" + offset * 3 + "deg)",
                        zIndex: 3 - Math.abs(offset),
                      }}
                    >
                      {post.isDemo && <small>Sample</small>}
                      <h3>{post.title}</h3>
                      <p>{post.body}</p>
                      {expired ? (
                        <small>Replies closed</small>
                      ) : (
                        <Link
                          href={"/b?drawer=mizzed&board=mizzed&post=" + post.id}
                          state={{ fromDrawer: true }}
                          onClick={close}
                        >
                          Open in Mizzed
                        </Link>
                      )}
                    </article>
                  );
                })}
              </div>
              <div className="archive-pager">
                {list.length > 1 && (
                  <button type="button" onClick={() => move(-1)}>
                    Previous
                  </button>
                )}
                <span>
                  {index + 1} / {list.length}
                </span>
                {list.length > 1 && (
                  <button type="button" onClick={() => move(1)}>
                    Next
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
