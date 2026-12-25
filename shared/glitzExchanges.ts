export const exchangesPath = "/api/glitz/exchanges";
export type ExchangeBoard = "sellz" | "giftz";
export type Exchange = {
  board: ExchangeBoard;
  market: ExchangeBoard | "artitz";
  postId: number;
  interestId: number;
  title: string;
  priceCents: number | null;
  owner: boolean;
  peer: string;
  threadId: string;
  state: "contact" | "suggested" | "change" | "confirmed";
  revision: string | null;
  point: string | null;
  at: number | null;
};

// Artitz is the artwork view of Sellz inventory.
export const artworkPattern =
  /\b(arts?|artwork|paintings?|sculptures?|ceramics?|drawings?|illustrations?|prints?|photography|linocuts?|murals?|collage|watercolou?rs?|pottery|mixed media)\b/i;
