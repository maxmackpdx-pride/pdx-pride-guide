export type GroupWorld = "outz-trip" | "scenez" | "zaydark";
export type MemberGroupKind = "OUTZ_TRIP" | "SCENE_GROUP" | "ZAYDARK_GROUP";
export const groupKind = (world: GroupWorld): MemberGroupKind =>
  world === "outz-trip" ? "OUTZ_TRIP" : world === "zaydark" ? "ZAYDARK_GROUP" : "SCENE_GROUP";
export const groupsPath = (world: GroupWorld) => "/api/member-groups/" + world;
export const smallGroupLimit = 15;
export type GroupHistory = "from_join" | "all";
export function historyLabel(value: GroupHistory) {
  return value === "all"
    ? "New members can read earlier conversations."
    : "New members can read messages from the time they join.";
}

export type GroupSummary = {
  history: GroupHistory;
  id: string;
  title: string;
  members: number;
  joined: boolean;
  founder: boolean;
};

export type MemberGroups = {
  alias?: string;
  groups: GroupSummary[];
  monthlyAvailable: boolean;
  yearlyRemaining: number;
};

export type GroupConversation = GroupSummary & {
  alias?: string;
  muted: boolean;
  messages: {
    id: number;
    body: string;
    displayName: string;
    isMine: boolean;
    createdAt: number;
  }[];
};
