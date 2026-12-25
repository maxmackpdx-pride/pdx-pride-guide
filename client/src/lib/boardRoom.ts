import { parseBoardPostKey, type BoardCategory } from "./allBoards";

const rooms = { housing: "houz", gigz: "gigz", mizzed: "mizzed", giftz: "boardz", sellz: "boardz", outz: "outzide" } as const;
const selectedBoard = (params: URLSearchParams) => {
  const board = params.get("board");
  return board === "houz" || board === "hauz" ? "housing" : board;
};

// Placez and Scenez publish bare numeric IDs. A qualified post key (e.g.
// from a saved card) always wins, even if it came from a mixed board.
export function selectedBoardPost(params: URLSearchParams) {
  const raw = params.get("post");
  if (!raw) return null;
  return parseBoardPostKey(raw.includes(":") ? raw : selectedBoard(params) + ":" + raw);
}

export function boardRoom(params: URLSearchParams) {
  const board = selectedBoardPost(params)?.category ?? selectedBoard(params);
  return board && Object.hasOwn(rooms, board) ? rooms[board as BoardCategory] : "boardz";
}

// Keep the complete Boards tool inside the mobile shell for the cross-board
// archive, source-aware composers and filters the marketplace doesn't offer.
export function needsBoardPage(params: URLSearchParams) {
  if (selectedBoardPost(params)) return false;
  const board = selectedBoard(params);
  if (board && !Object.hasOwn(rooms, board) && board !== "artitz") return true;
  if (board === "outz" || params.get("archive") === "1") return true;
  if (!board && (params.has("saved") || params.has("mine") || params.has("intent"))) return true;
  // A Placez handoff now carries its source through the native Mizzed form.
  // Other contextual forms still use the full composer.
  if (params.get("compose") === "1" &&
      (!board || params.has("event") || params.has("beach") || (board !== "mizzed" && params.has("place")))) return true;
  return ["q", "category", "condition", "price", "remote", "source", "neighborhood", "sort", "tags"]
    .some(key => !!params.get(key));
}

export function listingHref(category: BoardCategory, key: string) {
  const room = rooms[category];
  const params = new URLSearchParams({ drawer: room === "boardz" ? "glitz" : room, board: category, post: key });
  return "/b?" + params;
}

export function boardListHref(params: URLSearchParams, category: BoardCategory) {
  const next = new URLSearchParams(params);
  for (const key of ["post", "listing", "art", "compose", "build", "join", "waitlist", "chat", "drawer", "builder"]) next.delete(key);
  next.set("board", category);
  // A shared Outzide post has no combined-board origin. Preserve explicit
  // list filters, but take a bare link back to its own room.
  if (category === "outz" && next.size === 1) return "/b?drawer=outzide";
  if (params.has("drawer") && category !== "outz" && !needsBoardPage(next)) {
    const room = rooms[category];
    return "/b?drawer=" + (room === "boardz" ? "glitz" : room) + "&" + next;
  }
  return "/boardz?" + next;
}
