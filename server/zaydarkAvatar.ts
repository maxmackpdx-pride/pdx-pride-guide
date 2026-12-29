import type { Express, Request } from "express";
import type Database from "better-sqlite3";
import { darkAlias } from "./zaydarkAlias";
import { defaultZayDarkAvatar, parseZayDarkAvatar, zayDarkAvatarAppearance,
  ZAYDARK_AVATAR_CONTRACT, type ZayDarkAvatarSettings } from "../shared/zaydarkAvatar";

type DB = Database.Database;
export const darkAvatarPath = "/api/maps/v1/zaydark/avatar";

export function registerZayDarkAvatar(app: Express, db: DB,
  eligible:(req:Request)=>Promise<boolean>, sameOrigin:(req:Request)=>boolean, now:()=>number) {
  db.exec(`CREATE TABLE IF NOT EXISTS zaydark_avatar_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL CHECK(mode IN ('anonymous','profile')),
    glyph INTEGER NOT NULL CHECK(glyph BETWEEN 1 AND 6),
    intent TEXT NOT NULL CHECK(intent IN ('travel','host'))
  )`);
  const find=db.prepare("SELECT mode,glyph,intent FROM zaydark_avatar_settings WHERE user_id=?");
  const save=db.prepare(`INSERT INTO zaydark_avatar_settings(user_id,mode,glyph,intent) VALUES(?,?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET mode=excluded.mode,glyph=excluded.glyph,intent=excluded.intent`);
  // Read only the boolean owned-party state. No party address, identity,
  // membership or ID is copied into the avatar response.
  const activeParty=db.prepare(`SELECT 1 FROM zd_parties WHERE host_id=? AND starts_at<=?
    AND MIN(COALESCE(ends_at,closes_at),closes_at)>? LIMIT 1`);
  const read=(id:number) => {
    const row=find.get(id);
    const settings: ZayDarkAvatarSettings = row
      ? parseZayDarkAvatar(row) || defaultZayDarkAvatar : defaultZayDarkAvatar;
    const t=now();
    const hostingParty=!!activeParty.get(id,t,t);
    return { contract:ZAYDARK_AVATAR_CONTRACT.version, settings, hostingParty,
      appearance:zayDarkAvatarAppearance(settings, hostingParty), configured:!!row };
  };
  app.use(darkAvatarPath, async (req,res,next)=>{
    res.set("Cache-Control","private, no-store").vary("Cookie");
    try {
      if (!(await eligible(req)) || !req.session.userId || !darkAlias(db,req.session.userId))
        return res.status(403).json({error:"Confirm adult access and complete your ZayDark alias."});
      next();
    } catch { res.status(503).json({error:"Avatar settings unavailable"}); }
  });
  app.get(darkAvatarPath,(req,res)=>{
    try { res.json(read(req.session.userId!)); }
    catch { res.status(503).json({error:"Avatar settings unavailable"}); }
  });
  app.put(darkAvatarPath,(req,res)=>{
    if (!sameOrigin(req) || !req.is("application/json") || req.body?.account!==req.session.userId)
      return res.status(403).json({error:"Reopen avatar settings on your own account."});
    if (!req.body || Object.keys(req.body).sort().join(",")!=="account,settings")
      return res.status(400).json({error:"Invalid avatar settings"});
    const settings=parseZayDarkAvatar(req.body.settings);
    if (!settings) return res.status(400).json({error:"Choose an avatar and host or travel preference."});
    try {
      save.run(req.session.userId!,settings.mode,settings.glyph,settings.intent);
      res.json(read(req.session.userId!));
    } catch { res.status(503).json({error:"Could not save avatar settings."}); }
  });
}
