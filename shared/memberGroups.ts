export type GroupWorld = "scenez" | "zaydark";
export type MemberGroupKind = "SCENE_GROUP" | "ZAYDARK_GROUP";
export const groupKind = (world: GroupWorld): MemberGroupKind =>
  world === "zaydark" ? "ZAYDARK_GROUP" : "SCENE_GROUP";
export const groupsPath = (world: GroupWorld) => "/api/member-groups/" + world;
export const smallGroupLimit = 15;

export type GroupSummary = {
  id: string;
  title: string;
  members: number;
  joined: boolean;
  founder: boolean;
};

export type MemberGroups = {
  groups: GroupSummary[];
  monthlyAvailable: boolean;
  yearlyRemaining: number;
};

export type GroupConversation = GroupSummary & {
  muted: boolean;
  messages: {
    id: number;
    body: string;
    displayName: string;
    isMine: boolean;
    createdAt: number;
  }[];
};
