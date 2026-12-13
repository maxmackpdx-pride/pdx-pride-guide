import { useState } from "react";
import { useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import AuthModal from "@/components/AuthModal";
import { BoardCardInline } from "@/components/board/BoardCardContinuity";
import BoardDetail from "@/components/board/BoardDetail";
import BoardDetailBoundary from "@/components/board/BoardDetailBoundary";
import { boardCategories, type BoardCategory } from "@/lib/allBoards";
import { boardListHref } from "@/lib/boardRoom";
import { closeDrawerDestination } from "@/lib/drawerRoutes";
import "@/components/cards/CardAPI.css";
import "@/components/cards/CategoryCardAPI.css";
import "@/pages/AllBoards.css";

// Use the same actionable post as shared links and owner tools. Render
// directly in this drawer, never in a card slot inside a suspended source.
export default function BoardDrawerPost({ params, category, id }: {
  params: URLSearchParams; category: BoardCategory; id: number;
}) {
  const [, navigate] = useLocation();
  const [auth, setAuth] = useState(false);
  const client = useQueryClient();
  const postKey = category + ":" + id;
  const back = boardListHref(params, category);
  function close() {
    const endpoint = boardCategories.find(c => c.id === category)!.endpoint;
    for (const path of [endpoint, endpoint + "/mine", "/api/boards/saved"]) {
      void client.invalidateQueries({ queryKey: [path] });
    }
    closeDrawerDestination(navigate, back);
  }
  return <div className="zay-card-direct-details" data-board-post={postKey}>
    <BoardCardInline.Provider value={true}>
      <div className="zay-card-expanded">
        <BoardDetailBoundary key={postKey} onClose={close}>
          <BoardDetail postKey={postKey} onClose={close} onRequireAuth={() => setAuth(true)}
            onSelect={key => navigate(back + "&post=" + encodeURIComponent(key), {state: {fromDrawer: true}})} />
        </BoardDetailBoundary>
      </div>
    </BoardCardInline.Provider>
    {auth && <AuthModal onClose={() => setAuth(false)} />}
  </div>;
}
