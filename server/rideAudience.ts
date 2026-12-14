import type Database from "better-sqlite3";
import type {Express,RequestHandler} from "express";
import {rideAudienceOptIn} from "./discoveryIdentity";

type DB = Database.Database;
type Preference = "all" | "circle" | "shared";
const initialized = new WeakSet<DB>();
export function ensureRidePreferences(db: DB) {
  if (initialized.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS ride_preferences (
    rider INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    preference TEXT NOT NULL CHECK(preference IN ('circle','shared'))
  )`);
  initialized.add(db);
}
export function ridePreference(db: DB, user: number): Preference {
  ensureRidePreferences(db);
  return (db.prepare("SELECT preference FROM ride_preferences WHERE rider=?").get(user) as {preference:Preference}|undefined)?.preference ?? "all";
}

// Use four explicit edges. The onboarding default of following everyone is not
// evidence of a friendship. Do not expose a driver's contact list to a rider.
export function sharedRideFriends(db: DB, rider: number, driver: number, check?: number) {
  const row = db.prepare(`SELECT COUNT(*) AS n FROM (
    SELECT u.id FROM follows a JOIN users u ON u.id=a.following_user_id
    JOIN follows b ON b.follower_user_id=u.id AND b.following_user_id=@rider
    JOIN follows c ON c.follower_user_id=@driver AND c.following_user_id=u.id
    JOIN follows d ON d.follower_user_id=u.id AND d.following_user_id=@driver
    WHERE a.follower_user_id=@rider AND u.status='active' AND u.id NOT IN (@rider,@driver)
      AND (@link IS NULL OR u.id=@link)
      AND NOT EXISTS (SELECT 1 FROM member_blocks m WHERE
        (m.blocker_user_id=u.id AND m.blocked_user_id IN (@rider,@driver))
        OR (m.blocked_user_id=u.id AND m.blocker_user_id IN (@rider,@driver)))
      AND NOT EXISTS (SELECT 1 FROM follow_blocks f WHERE
        (f.blocker_user_id=u.id AND f.blocked_user_id IN (@rider,@driver))
        OR (f.blocked_user_id=u.id AND f.blocker_user_id IN (@rider,@driver)))
    GROUP BY u.id LIMIT 5)`).get({rider, driver, link:check ?? null}) as {n:number};
  return row.n;
}
export function rideMatch(db: DB, rider: number, driver: number) {
  if (rider === driver) return true;
  const preference = ridePreference(db,rider);
  if (preference === "all" || rideAudienceOptIn(db,driver)) return true;
  return preference === "shared" && sharedRideFriends(db,rider,driver)>4;
}
export function registerRidePreference(app:Express,db:DB,auth:RequestHandler) {
  ensureRidePreferences(db);
  app.get("/api/ridez/preference",auth,(req,res)=>{
    res.set("Cache-Control","private, no-store").json({preference:ridePreference(db,req.session.userId!)});
  });
  app.put("/api/ridez/preference",auth,(req,res)=>{
    const rider=req.session.userId!;
    const {preference,account}=req.body??{};
    if (account!==rider || !["all","circle","shared"].includes(preference)) return res.status(400).json({error:"Choose a ride preference."});
    if (preference==="all") db.prepare("DELETE FROM ride_preferences WHERE rider=?").run(rider);
    else db.prepare("INSERT INTO ride_preferences VALUES(?,?) ON CONFLICT(rider) DO UPDATE SET preference=excluded.preference").run(rider,preference);
    res.json({preference});
  });
}
