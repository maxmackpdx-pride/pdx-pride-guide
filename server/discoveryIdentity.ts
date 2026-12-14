import type Database from "better-sqlite3";
import type { Express, RequestHandler, Response } from "express";
import { z } from "zod";
import {
  IDENTITY_OPTIONS, emptyIdentity, inAudience, visibleAnswers, type DiscoveryIdentity, type IdentityField,
} from "../shared/discoveryIdentity";

type Db = Database.Database;

function identityChoices(field: IdentityField) {
  return z.array(z.object({ value: z.enum(IDENTITY_OPTIONS[field]), show: z.boolean() }).strict())
    .max(field === "ages" ? 1 : IDENTITY_OPTIONS[field].length)
    .refine(items => new Set(items.map(item => item.value)).size === items.length);
}
function audienceChoices(field: IdentityField) {
  return z.array(z.enum(IDENTITY_OPTIONS[field])).max(IDENTITY_OPTIONS[field].length)
    .refine(items => new Set(items).size === items.length);
}
const schema = z.object({
  answers: z.object({
    genders: identityChoices("genders"), details: identityChoices("details"),
    sexualities: identityChoices("sexualities"), relationships: identityChoices("relationships"),
    ages: identityChoices("ages"),
  }).strict(),
  pronouns: z.object({ value: z.string().trim().max(40).regex(/^[^<>\r\n]*$/), show: z.boolean() }).strict(),
  audience: z.object({
    genders: audienceChoices("genders"), ages: audienceChoices("ages"), sexualities: audienceChoices("sexualities"),
  }).strict(),
  directory: z.enum(["everyone", "audience", "off"]),
  matchPrivately: z.boolean(), shareOnLive: z.boolean(),
}).strict();

const initialized = new WeakSet<Db>();
export function ensureIdentitySchema(db: Db) {
  if (initialized.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS discovery_identity (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    settings TEXT NOT NULL, revision INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ride_audience_opt_in (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
  )`);
  initialized.add(db);
}

// A driver opts in explicitly. Never derive this setting from private answers.
export function rideAudienceOptIn(db: Db, userId: number): boolean {
  ensureIdentitySchema(db);
  return !!db.prepare("SELECT 1 FROM ride_audience_opt_in WHERE user_id=?").get(userId);
}

export function setRideAudienceOptIn(db: Db, userId: number, enabled: boolean) {
  ensureIdentitySchema(db);
  db.prepare(enabled
    ? "INSERT OR IGNORE INTO ride_audience_opt_in (user_id) VALUES (?)"
    : "DELETE FROM ride_audience_opt_in WHERE user_id=?").run(userId);
}

function saved(db: Db, userId: number) {
  ensureIdentitySchema(db);
  const row = db.prepare("SELECT settings,revision FROM discovery_identity WHERE user_id=?")
    .get(userId) as {settings:string; revision:number} | undefined;
  // Never silently replace bad settings with an unrestricted audience.
  return { identity: row ? schema.parse(JSON.parse(row.settings)) : emptyIdentity(), revision: row?.revision ?? 0 };
}

export function readIdentity(db: Db, userId: number): DiscoveryIdentity {
  return saved(db, userId).identity;
}

function ownerView(db: Db, account: number) {
  const { identity, revision } = saved(db, account);
  const pronouns = db.prepare("SELECT pronouns FROM users WHERE id=?").pluck().get(account) as string|null;
  if (pronouns) identity.pronouns = { value: pronouns, show: true };
  return { account, identity, revision };
}

export function mayDiscover(db: Db, ownerId: number, viewerId: number) {
  if (ownerId === viewerId) return true;
  const owner = readIdentity(db, ownerId);
  return owner.directory === "everyone" ||
    (owner.directory === "audience" && inAudience(owner, readIdentity(db, viewerId)));
}

// During soft launch every active account appears under Followers and
// Following. These generated relationships are discovery, not an opt-in.
// Keep the real, explicit connections for the requested direction only.
export function softConnectionFilter(db: Db, viewerId: number, tab: "followers"|"following") {
  const viewer = readIdentity(db,viewerId);
  const explicit = db.prepare(tab === "following"
    ? "SELECT 1 FROM follows WHERE follower_user_id=? AND following_user_id=?"
    : "SELECT 1 FROM follows WHERE following_user_id=? AND follower_user_id=?");
  const restricted = db.prepare(`SELECT settings FROM discovery_identity
    WHERE user_id=? AND json_extract(settings,'$.directory') IS NOT 'everyone'`).pluck();
  return ({id}:{id:number}) => {
    const raw = restricted.get(id) as string|undefined;
    if (raw === undefined || explicit.get(viewerId,id)) return true;
    const owner = schema.parse(JSON.parse(raw));
    return owner.directory === "audience" && inAudience(owner,viewer);
  };
}

export function profileAnswers(db: Db, ownerId: number) {
  return visibleAnswers(readIdentity(db, ownerId));
}

export function liveAnswers(db: Db, ownerId: number, identity: DiscoveryIdentity) {
  if (!identity.shareOnLive) return [];
  const answers = visibleAnswers(identity);
  if (identity.pronouns.show) {
    const pronouns = db.prepare("SELECT pronouns FROM users WHERE id=?").pluck().get(ownerId) as string|null;
    if (pronouns) answers.unshift(pronouns);
  }
  return answers;
}

export function registerDiscoveryIdentity(app: Express, db: Db, auth: RequestHandler,
  moderate: (res:Response, board:string, fields:Record<string,string>)=>boolean) {
  ensureIdentitySchema(db);
  const path = "/api/users/me/discovery";
  const rides = "/api/users/me/ride-audience";
  app.use([path, rides], auth, (req,res,next) => {
    res.set("Cache-Control","private, no-store").vary("Cookie");
    if (req.method === "PUT" && (req.get("Origin") !== req.protocol + "://" + req.get("Host") ||
        req.get("Sec-Fetch-Site") === "cross-site" || !req.is("application/json") ||
        req.body?.account !== req.session.userId)) {
      return res.status(403).json({error:"Reopen settings on your own account."});
    }
    next();
  });
  app.get(rides, (req,res) => res.json({enabled:rideAudienceOptIn(db, req.session.userId!)}));
  app.put(rides, (req,res) => {
    if (typeof req.body.enabled !== "boolean") return res.status(400).json({error:"Choose a ride audience."});
    setRideAudienceOptIn(db, req.session.userId!, req.body.enabled);
    res.json({enabled:req.body.enabled});
  });
  app.get(path, (req,res) => res.json(ownerView(db,req.session.userId!)));
  app.put(path, (req,res) => {
    const id = req.session.userId!;
    const result = schema.safeParse(req.body.identity);
    if (!result.success || !Number.isSafeInteger(req.body.revision)) {
      return res.status(400).json({error:"Choose an available answer or skip it."});
    }
    const identity = result.data;
    if (identity.pronouns.show && moderate(res,"Member profile",{pronouns:identity.pronouns.value})) return;
    const changed = db.transaction(() => {
      if (saved(db,id).revision !== req.body.revision) return false;
      // Keep a single public pronoun value for the existing profile and Haüz.
      // A private answer never touches the public users record.
      db.prepare("UPDATE users SET pronouns=? WHERE id=?")
        .run(identity.pronouns.show && identity.pronouns.value || null,id);
      if (identity.pronouns.show) identity.pronouns.value = "";
      db.prepare(`INSERT INTO discovery_identity(user_id, settings, revision) VALUES(?,?,1)
        ON CONFLICT(user_id) DO UPDATE SET settings=excluded.settings,revision=revision+1`)
        .run(id,JSON.stringify(identity));
      return true;
    }).immediate();
    if (!changed) return res.status(409).json({error:"Your settings changed elsewhere. Reopen them to review."});
    res.json(ownerView(db,id));
  });
}
