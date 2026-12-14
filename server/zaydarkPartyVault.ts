import { randomUUID } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import type Database from "better-sqlite3";
import {
  darkMediaBytes, darkMediaLimit, darkMediaMinutes, darkPartyPath,
} from "@shared/zaydarkParties";

const path = darkPartyPath + "/:id/vault";
const allowed = `p.party_id=@party AND p.expires_at>@now AND u.status='active' AND COALESCE(u.shadow_banned,0)=0
  AND NOT EXISTS (SELECT 1 FROM member_blocks
    WHERE (blocker_user_id=@viewer AND blocked_user_id=p.user_id)
       OR (blocked_user_id=@viewer AND blocker_user_id=p.user_id))`;

// The private party table is the only store. No public upload URLs, disk
// thumbnails or EXIF location metadata. Expiry is enforced on every read.
export function registerPartyVault(
  app: Express, db: Database.Database, find: RequestHandler, inside: RequestHandler,
  eligible: (req: Request) => Promise<boolean>, now: () => number,
) {
  app.get(path, find, inside, (req,res) => {
    const viewer = req.session.userId!;
    const photos = db.prepare(`SELECT p.id AS key,p.expires_at AS expiresAt,p.user_id=@viewer AS mine
      FROM zd_party_photos p JOIN users u ON u.id=p.user_id
      WHERE ${allowed} ORDER BY p.rowid DESC`).all({party:req.params.id,viewer,now:now()}) as {mine:number}[];
    res.json(photos.map(p=>({...p,mine:!!p.mine})));
  });
  app.get(path+"/:photo", find, inside, (req,res) => {
    const image = db.prepare(`SELECT p.image FROM zd_party_photos p JOIN users u ON u.id=p.user_id
      WHERE p.id=@photo AND ${allowed}`).pluck()
      .get({party:req.params.id,photo:req.params.photo,viewer:req.session.userId,now:now()});
    if (!image) return res.sendStatus(404);
    res.set("Cross-Origin-Resource-Policy","same-origin").type("image/jpeg").send(image);
  });
  app.post(path+"/:photo/remove",find,inside,(req,res) => {
    const removed=db.prepare("DELETE FROM zd_party_photos WHERE id=? AND party_id=? AND user_id=?")
      .run(req.params.photo,req.params.id,req.session.userId).changes;
    if (!removed) return res.sendStatus(404);
    res.json({removed:true});
  });
  app.post(path,find,inside,async(req,res,next) => {
    const {image,minutes}=req.body ?? {};
    if (!darkMediaMinutes.includes(minutes) || typeof image!=="string" || image.length>darkMediaBytes*4/3
      || !image.startsWith("/9j/") || !/^[A-Za-z0-9+/]+=*$/.test(image)) {
      return res.status(400).json({error:"Use a small JPEG and choose when it expires."});
    }
    try {
      const {default: sharp} = await import("sharp");
      // JPEG only. Decode and re-encode rather than serving supplied bytes.
      const jpeg=sharp(Buffer.from(image,"base64"),{limitInputPixels:1_000_000,failOn:"warning"});
      if ((await jpeg.metadata()).format!=="jpeg") throw Error("JPEG required");
      res.locals.image=await jpeg.rotate().resize(768,768,{fit:"inside",withoutEnlargement:true}).jpeg({quality:80}).toBuffer();
    } catch {
      return res.status(400).json({error:"That photo couldn’t be opened. Try a different one."});
    }
    if (!(await eligible(req))) return res.sendStatus(403);
    next();
  }, find, inside, (req,res)=>{
    // Recheck membership and capacity after the asynchronous decode.
    const timestamp=now();
    const expiresAt=Math.min(timestamp+req.body.minutes*60_000,res.locals.party.endsAt);
    if (expiresAt<=timestamp) return res.status(409).json({error:"The party has ended."});
    const inserted=db.prepare(`INSERT INTO zd_party_photos(id,party_id,user_id,expires_at,image)
      SELECT @id,@party,@user,@expiresAt,@image
      WHERE (SELECT COUNT(*) FROM zd_party_photos WHERE party_id=@party AND expires_at>@timestamp)<@limit
      AND EXISTS(SELECT 1 FROM users WHERE id=@user AND status='active' AND COALESCE(shadow_banned,0)=0)`)
      .run({id:randomUUID(),party:req.params.id,user:req.session.userId,expiresAt,image:res.locals.image,timestamp,limit:darkMediaLimit}).changes;
    if (!inserted) return res.status(409).json({error:"The vault is full. Try again when a photo expires."});
    res.json({expiresAt});
  });
}
