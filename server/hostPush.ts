import type Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import type { Express, RequestHandler, Response } from "express";
import type { Event } from "@shared/schema";
import type { IStorage } from "./storage";
import { pushAllowance, pushCopyIssue, type PushAudience, type PushTier } from "@shared/hostPushPolicy";
import { buildDeclarativePayload, sendPushToSubscription } from "./push/send";
import { isPushConfigured } from "./push/vapid";
import { hasPublicEventFlags } from "@shared/publicEventVisibility";
import { placePath } from "@shared/placeSlug";
import { claimPlatformBroadcast } from "./push/platformBroadcast";
import { isPlacezType } from "@shared/directoryTheme";
import { sameOrigin } from "./mapSocialRoutes";

type Campaign = { id: number; sender: number; audience: PushAudience; event_id: number | null; venue_id: number | null; title: string; body: string; created: number };
type User = NonNullable<ReturnType<IStorage["getUserById"]>>;

export function registerHostPush(app: Express, db: Database.Database, storage: IStorage, auth: RequestHandler,
  existingPermission: (user: User) => boolean, moderate: (res: Response, board: string, fields: Record<string,string>) => boolean,
  transport = { configured: isPushConfigured, send: sendPushToSubscription },
  mayAddressEvent = (event:Event,user:User) => storage.isUserEventHost(event.id,user.id)) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS host_push_memberships (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, tier TEXT NOT NULL CHECK(tier IN ('standard','paid')),
      granted_by INTEGER NOT NULL REFERENCES users(id), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS host_push_campaigns (
      id INTEGER PRIMARY KEY, sender INTEGER NOT NULL REFERENCES users(id), audience TEXT NOT NULL,
      event_id INTEGER REFERENCES events(id), title TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL,
      request_key TEXT NOT NULL, UNIQUE(sender,request_key)
    );
    CREATE INDEX IF NOT EXISTS idx_host_push_quota ON host_push_campaigns(sender,audience,created);
    CREATE TABLE IF NOT EXISTS host_push_deliveries (
      campaign INTEGER NOT NULL REFERENCES host_push_campaigns(id) ON DELETE CASCADE, device INTEGER NOT NULL,
      recipient INTEGER, status TEXT NOT NULL DEFAULT 'queued', lease INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(campaign,device)
    );
    CREATE INDEX IF NOT EXISTS idx_host_push_pending ON host_push_deliveries(status,lease);
    CREATE TABLE IF NOT EXISTS host_venue_previews (
      sender INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, venue INTEGER NOT NULL,
      request_key TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(sender,venue)
    );
  `);
  db.transaction(() => {
    if (!(db.pragma("table_info(host_push_campaigns)") as {name:string}[]).some(column => column.name === "venue_id"))
      db.exec("ALTER TABLE host_push_campaigns ADD COLUMN venue_id INTEGER");
    if ((db.pragma("table_info(host_push_deliveries)") as {name:string}[]).some(column => column.name === "recipient")) return;
    db.exec("ALTER TABLE host_push_deliveries ADD COLUMN recipient INTEGER");
    // Old leases did not distinguish a rejected handoff from a lost reply.
    db.exec("UPDATE host_push_deliveries SET status='unconfirmed' WHERE status='queued' AND attempts>0");
    db.exec(`UPDATE host_push_deliveries SET recipient=(
      SELECT p.user_id FROM push_subscriptions p JOIN host_push_campaigns c ON c.id=host_push_deliveries.campaign
      WHERE p.id=host_push_deliveries.device AND p.active=1
        AND julianday(p.last_used_at)<=julianday(c.created/1000.0,'unixepoch')
    ) WHERE status='queued'`);
    db.exec("UPDATE host_push_deliveries SET status='skipped' WHERE status='queued' AND recipient IS NULL");
  }).immediate();
  function recipientAllows(sender: number, recipient: number, audience: PushAudience) {
    const user = storage.getUserById(recipient);
    return (recipient !== sender || audience === "everyone") && user?.status === "active" && !user.calmMode &&
      !storage.isMemberInteractionBlocked(sender,recipient) && storage.getNotificationPrefs(recipient)[audience === "everyone" ? "account" : "my_events"];
  }
  function tierFor(user: User): PushTier | null {
    if (storage.isPrimarySiteOwner(user)) return "owner";
    const grant = db.prepare("SELECT tier FROM host_push_memberships WHERE user_id=?").get(user.id) as {tier: "standard" | "paid"} | undefined;
    return grant?.tier || (existingPermission(user) ? "standard" : null);
  }
  function remaining(userId: number, tier: PushTier, audience: PushAudience) {
    const {limit,windowDays} = pushAllowance(tier,audience);
    if (!Number.isFinite(limit)) return null;
    if (!limit) return 0;
    const used = db.prepare("SELECT COUNT(*) AS n FROM host_push_campaigns WHERE sender=? AND audience=? AND created>?")
      .get(userId,audience,Date.now()-windowDays*86400000) as {n:number};
    return Math.max(0,limit-used.n);
  }
  function subscribers(userId: number, audience: PushAudience, eventId: number | null) {
    let targets: Set<number> | null = null;
    if (audience === "followers") targets = new Set(storage.getFollowerUserIds(userId));
    if (audience === "rsvps") {
      const rows = eventId ? db.prepare(`SELECT DISTINCT user_id AS id FROM attendances WHERE event_id=? AND is_active=1
        AND (expires_at IS NULL OR julianday(expires_at)>julianday('now')) AND user_id IS NOT NULL`).all(eventId) as {id:number}[] : [];
      targets = new Set(rows.map(r => r.id));
    }
    const allowed = new Map<number,boolean>();
    const eligible = storage.getAllActivePushSubscriptions().filter(sub => {
      if (targets && !targets.has(sub.userId) || sub.userId === userId && audience !== "everyone") return false;
      if (!allowed.has(sub.userId)) allowed.set(sub.userId,
        recipientAllows(userId,sub.userId,audience));
      return allowed.get(sub.userId);
    });
    if (audience !== "rsvps") return eligible;
    const one = new Map<number, typeof eligible[number]>();
    for (const sub of eligible) if ((one.get(sub.userId)?.id ?? -1) < sub.id) one.set(sub.userId,sub);
    return [...one.values()];
  }
  function eventAllowed(id: number, user: User) {
    const event = storage.getEvent(id);
    return !!event && event.status === "LIVE" && hasPublicEventFlags(event) && mayAddressEvent(event,user);
  }
  function ownedVenue(venueId: number, sender: number) {
    if (!Number.isSafeInteger(venueId) || venueId <= 0) return;
    const venue = storage.getBusiness(venueId);
    if (venue?.active && venue.status === "OPEN" && venue.ownerId === sender &&
        isPlacezType(venue.type) && venue.type!=="campground") return venue;
  }
  function venueFollower(venue: number, recipient: number) {
    return storage.isFollowingBusiness(recipient, venue) && !storage.isPromoterBlockedFromBusiness(venue, recipient);
  }
  // One push per eligible account. Event RSVPs, personal follows and room grants
  // are never inputs to the venue audience.
  function venueDevices(sender: number, venue: number) {
    // Resolve only device IDs at preview. The worker checks consent again and
    // reads an endpoint only when handing off that account's one notification.
    const devices = db.prepare(`SELECT id,userId FROM (
      SELECT p.id,p.user_id AS userId,ROW_NUMBER() OVER (
        PARTITION BY p.user_id ORDER BY p.last_used_at DESC,p.id DESC
      ) AS recent
      FROM business_follows f JOIN push_subscriptions p ON p.user_id=f.follower_user_id
      WHERE f.business_id=? AND p.active=1 AND p.user_id<>?
    ) WHERE recent=1`).all(venue,sender) as {id:number;userId:number}[];
    return devices.filter(d=>!storage.isPromoterBlockedFromBusiness(venue,d.userId) &&
      recipientAllows(sender,d.userId,"followers"));
  }
  const actor: RequestHandler = (req,res,next) => {
    res.set("Cache-Control","private, no-store");
    const user = storage.getUserById(req.session.userId!);
    if (!user || user.status !== "active") return res.sendStatus(403);
    res.locals.actor = user;
    res.locals.tier = tierFor(user);
    next();
  };
  const scope = "/api/hub/push";
  app.get(scope,auth,actor,(req,res) => {
    const user = res.locals.actor as User, tier = res.locals.tier as PushTier | null;
    if (!tier) return res.json({allowed:false});
    const eventId = Number(req.query.eventId) || null;
    if (eventId && !eventAllowed(eventId,user)) return res.sendStatus(403);
    const audiences: PushAudience[] = tier === "owner" ? ["followers","rsvps","everyone"] : ["followers","rsvps"];
    res.json({
      allowed:true, tier, configured:transport.configured(),
      audiences: audiences.map(key => ({ key, remaining:remaining(user.id,tier,key), ...pushAllowance(tier,key),
        reachable: new Set(subscribers(user.id,key,eventId).map(sub => sub.userId)).size })),
    });
  });
  function receipt(id: number) {
    const totals = db.prepare(`SELECT COUNT(*) AS devices, COALESCE(SUM(status='sent'),0) AS sent,
      COALESCE(SUM(status='queued'),0) AS queued, COALESCE(SUM(status='failed'),0) AS failed,
      COALESCE(SUM(status='skipped'),0) AS skipped, COALESCE(SUM(status='sending'),0) AS sending,
      COALESCE(SUM(status='unconfirmed'),0) AS unconfirmed FROM host_push_deliveries WHERE campaign=?`).get(id) as Record<string,number>;
    return {id,...totals};
  }
  // Keep preview keys independent even when event IDs and venue IDs coincide.
  db.exec(`CREATE TABLE IF NOT EXISTS host_event_previews (
    sender INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, event_id INTEGER NOT NULL,
    request_key TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(sender,event_id)
  )`);
  const updates=["venues","events"].flatMap(kind=>["preview","send"].map(step=>scope+"/"+kind+"/:id/"+step));
  app.post(updates,auth,actor,(req,res) => {
    if (!sameOrigin(req) || !req.is("application/json")) return res.sendStatus(403);
    const sender = res.locals.actor as User, tier = res.locals.tier as PushTier | null;
    const match = /^\/api\/hub\/push\/(venues|events)\/([1-9]\d*)\/(preview|send)$/.exec(req.path);
    if (!match) return res.sendStatus(404);
    const id = Number(match[2]), event = match[1]==="events";
    if(!tier || !Number.isSafeInteger(id) || id<=0) return res.sendStatus(403);
    const name=event ? (eventAllowed(id,sender) ? storage.getEvent(id)?.title : undefined) : ownedVenue(id,sender.id)?.name;
    if (!name) return res.status(403).json({error:"This audience is unavailable."});
    const table=event ? "host_event_previews" : "host_venue_previews", column=event ? "event_id" : "venue";
    const audience=event ? "rsvps" : "followers";
    const preview = match[3]==="preview";
    const {body,requestKey} = req.body ?? {};
    if (typeof body!=="string" || !body.trim() || body.length>110 ||
        Object.keys(req.body).some(k=>k!=="body" && (preview || k!=="requestKey")) ||
        (!preview && (typeof requestKey!=="string" || !/^[a-f0-9-]{36}$/.test(requestKey))))
      return res.status(400).json({error:"Use an update of 1 to 110 characters."});
    const title = name.trim().slice(0,40), text = body.trim().replace(/\s+/g," ");
    const issue = pushCopyIssue(title,text);
    if (issue) return res.status(400).json({error:issue});
    const digest = createHash("sha256").update(JSON.stringify([name,text])).digest("hex");
    const result = db.transaction(()=>{
      if (!preview) {
        const prior = db.prepare("SELECT * FROM host_push_campaigns WHERE sender=? AND request_key=?")
          .get(sender.id,requestKey) as Campaign | undefined;
        if (prior) return prior.audience===audience && prior.event_id===(event?id:null) &&
          prior.venue_id===(event?null:id) && prior.title===title && prior.body===text
          ? res.json(receipt(prior.id)) : res.sendStatus(409);
        if (!db.prepare(`SELECT 1 FROM ${table} WHERE sender=? AND ${column}=? AND request_key=? AND digest=?`)
          .get(sender.id,id,requestKey,digest))
          return res.status(409).json({error:"Preview the current update before sending."});
      }
      if (!transport.configured()) return res.status(503).json({error:"Device push is unavailable."});
      if (remaining(sender.id,tier,audience)===0)
        return res.status(429).json({error:"You’ve used your sends for this audience for now."});
      const devices = event ? subscribers(sender.id,"rsvps",id) : venueDevices(sender.id,id);
      if (!devices.length) return res.status(409).json({error:"Nobody in this audience can receive the update right now."});
      if (preview) {
        const key = randomUUID();
        db.prepare(`INSERT OR REPLACE INTO ${table}(sender,${column},request_key,digest) VALUES(?,?,?,?)`)
          .run(sender.id,id,key,digest);
        return res.json({title,body:text,requestKey:key,reachable:devices.length});
      }
      if (moderate(res,event?"Event update":"Venue update",{title,body:text})) return;
      const campaign = enqueue(sender.id,audience,event?id:null,event?null:id,title,text,requestKey,devices);
      db.prepare(`DELETE FROM ${table} WHERE sender=? AND ${column}=?`).run(sender.id,id);
      return campaign;
    }).immediate();
    if (typeof result==="number") accepted(res,result);
  });
  function enqueue(sender: number, audience: PushAudience, event: number|null, venue: number|null,
    title: string, body: string, requestKey: string, devices: {id:number;userId:number}[]) {
    const info = db.prepare(`INSERT INTO host_push_campaigns(sender,audience,event_id,venue_id,title,body,created,request_key)
      VALUES(?,?,?,?,?,?,?,?)`).run(sender,audience,event,venue,title,body,Date.now(),requestKey);
    const add = db.prepare("INSERT INTO host_push_deliveries(campaign,device,recipient) VALUES(?,?,?)");
    for (const device of devices) add.run(info.lastInsertRowid,device.id,device.userId);
    return Number(info.lastInsertRowid);
  }
  function accepted(res: Response,id: number) {
    res.status(202).json(receipt(id));
    void drain().catch(() => console.warn("[host-push] queued delivery will retry"));
  }
  app.post(scope,auth,actor,(req,res) => {
    const user = res.locals.actor as User, tier = res.locals.tier as PushTier | null;
    const {audience,title,body,requestKey} = req.body ?? {};
    const eventId = Number(req.body?.eventId) || null;
    if (!tier || audience === "everyone" && tier !== "owner") return res.sendStatus(403);
    if (req.body?.venueId!==undefined) return res.status(400).json({error:"Preview the venue update from My venues."});
    if (!["followers","rsvps","everyone"].includes(audience) || typeof title !== "string" || !title.trim() || title.length>40 ||
      typeof body !== "string" || !body.trim() || body.length>110 || typeof requestKey !== "string" || !/^[a-z\d-]{20,80}$/i.test(requestKey)) return res.status(400).json({error:"Choose an audience, title and message within the limits"});
    const copyIssue = pushCopyIssue(title, body);
    if (copyIssue) return res.status(400).json({error:copyIssue});
    if ((audience === "rsvps" && !eventId) || eventId && !eventAllowed(eventId,user)) return res.status(403).json({error:"Choose one of your hosted events"});
    const replay = (previous: Campaign) => {
      if (previous.venue_id != null || previous.audience !== audience || previous.title !== title.trim() || previous.body !== body.trim() || previous.event_id !== eventId) return res.sendStatus(409);
      return res.json(receipt(previous.id));
    };
    const previousRequest = () => db.prepare("SELECT * FROM host_push_campaigns WHERE sender=? AND request_key=?").get(user.id,requestKey) as Campaign | undefined;
    const previous = previousRequest();
    if (previous) return replay(previous);
    if (!transport.configured()) return res.status(503).json({error:"Device push is unavailable"});
    if (moderate(res,"Host push",{title,body})) return;
    const devices = subscribers(user.id,audience,eventId);
    if (!devices.length) return res.status(409).json({error:"No subscribed devices in this audience"});
    const result = db.transaction(() => {
      const prior = previousRequest();
      if (prior) return {prior};
      if (remaining(user.id,tier,audience) === 0) return null;
      if (audience==="everyone") {
        const clock = claimPlatformBroadcast(db,process.env.PLATFORM_BROADCAST_COOLDOWN_SECONDS);
        if (!clock.ok) return {clock};
      }
      return {id:enqueue(user.id,audience,eventId,null,title.trim(),body.trim(),requestKey,devices)};
    }).immediate();
    if (result == null) return res.status(429).json({error:"You used all sends for this audience in the current window"});
    if (result.prior) return replay(result.prior);
    if (result.clock) {
      if (result.clock.reason==="unconfigured") return res.status(503).json({error:"Check the platform broadcast cooldown."});
      res.set("Retry-After",String(result.clock.retryIn));
      return res.status(429).json({error:"Please wait before sending another announcement.",retryAfterSeconds:result.clock.retryIn});
    }
    accepted(res,result.id!);
  });
  app.get(scope+"/:id/receipt",auth,actor,(req,res) => {
    const id = Number(req.params.id);
    if (!db.prepare("SELECT 1 FROM host_push_campaigns WHERE id=? AND sender=?").get(id,res.locals.actor.id)) return res.sendStatus(404);
    res.json(receipt(id));
  });
  app.put(scope+"/access",auth,actor,(req,res) => {
    if (res.locals.tier !== "owner") return res.sendStatus(403);
    const {username,tier} = req.body || {};
    if (typeof username !== "string" || !["off","standard","paid"].includes(tier)) return res.sendStatus(400);
    const user = storage.getUserByUsername(username.trim());
    if (!user || user.status !== "active") return res.status(404).json({error:"Active account not found"});
    if (storage.isPrimarySiteOwner(user)) return res.status(409).json({error:"The primary owner has permanent access"});
    if (tier === "off") db.prepare("DELETE FROM host_push_memberships WHERE user_id=?").run(user.id);
    else db.prepare(`INSERT INTO host_push_memberships(user_id,tier,granted_by) VALUES(?,?,?) ON CONFLICT(user_id)
      DO UPDATE SET tier=excluded.tier,granted_by=excluded.granted_by,updated_at=CURRENT_TIMESTAMP`).run(user.id,tier,res.locals.actor.id);
    res.json({username:user.username,tier:tierFor(user)});
  });
  async function drain() {
    // A process can stop after the provider accepts a push and before the
    // database acknowledges it. Never replay an indeterminate handoff.
    db.prepare("UPDATE host_push_deliveries SET status='unconfirmed' WHERE status='sending' AND lease<=?").run(Date.now());
    if (!transport.configured()) return;
    const campaigns = db.prepare(`SELECT DISTINCT c.* FROM host_push_campaigns c JOIN host_push_deliveries d ON d.campaign=c.id
      WHERE d.status='queued' AND d.lease<=? ORDER BY c.id LIMIT 10`).all(Date.now()) as Campaign[];
    for (const c of campaigns) {
      const batch = db.prepare("SELECT device,recipient FROM host_push_deliveries WHERE campaign=? AND status='queued' AND lease<=? ORDER BY device LIMIT 100")
        .all(c.id,Date.now()) as {device:number;recipient:number|null}[];
      const navigate = c.venue_id ? placePath(c.venue_id,c.title) : c.event_id ? `/events/${c.event_id}` : "/events";
      const payload = buildDeclarativePayload({title:c.title,body:c.body,navigate,tag:`host-push-${c.id}`});
      for (const {device,recipient} of batch) {
        const sender = storage.getUserById(c.sender);
        const tier = sender?.status === "active" ? tierFor(sender) : null;
        const allowed = tier && (c.audience !== "everyone" || tier === "owner") && (!c.event_id || eventAllowed(c.event_id,sender!));
        const user = recipient;
        const target = user != null && allowed && recipientAllows(c.sender,user,c.audience) && (
          c.audience === "everyone" ||
          (c.audience === "followers" && (c.venue_id!=null
            ? ownedVenue(c.venue_id,c.sender) && venueFollower(c.venue_id,user)
            : db.prepare("SELECT 1 FROM follows WHERE following_user_id=? AND follower_user_id=?").get(c.sender,user))) ||
          (c.audience === "rsvps" && db.prepare(`SELECT 1 FROM attendances WHERE event_id=? AND user_id=? AND is_active=1
            AND (expires_at IS NULL OR julianday(expires_at)>julianday('now'))`).get(c.event_id,user))
        ) ? storage.getActivePushSubscriptions(user).find(sub => sub.id===device) : undefined;
        if (!target) {
          db.prepare("UPDATE host_push_deliveries SET status='skipped' WHERE campaign=? AND device=? AND status='queued'").run(c.id,device);
          continue;
        }
        const now = Date.now();
        const attempt = db.prepare(`UPDATE host_push_deliveries SET status='sending',lease=?,attempts=attempts+1
          WHERE campaign=? AND device=? AND status='queued' AND lease<=? RETURNING attempts`).pluck().get(now+120000,c.id,device,now) as number | undefined;
        if (!attempt) continue;
        let status = "unconfirmed";
        let gone = false;
        try {
          const result = await transport.send(target,payload);
          if (result.ok) status = "sent";
          else {
            gone = result.gone;
            if (result.statusCode===429 && attempt<4) status="queued";
            else if (gone || result.statusCode && result.statusCode>=400 && result.statusCode<500) status="failed";
          }
        } catch { /* The provider may have accepted the request before the connection failed. */ }
        db.prepare(`UPDATE host_push_deliveries SET status=?,lease=? WHERE campaign=? AND device=? AND attempts=?
          AND status IN ('sending','unconfirmed')`).run(status,Date.now()+60000*attempt,c.id,device,attempt);
        if (status === "sent") storage.touchPushSubscription(device);
        else if (gone && storage.getActivePushSubscriptions(user!).some(sub => sub.id === device && sub.auth === target.auth)) storage.deactivatePushSubscription(device);
      }
    }
  }
  return {drain, tierFor};
}
