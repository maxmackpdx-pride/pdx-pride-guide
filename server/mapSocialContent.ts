/** Launch-content storage only. This does not implement live invitations,
 * geolocation, push delivery, private albums or cross-device group chat. */
import type { Express, Request } from 'express';
import { findLocationArea } from '../shared/locationDisclosure';
import { projectLocation } from './locationProjection';
import { ZAYDARK_AVATAR_CONTRACT } from '../shared/zaydarkAvatar';

type Mode = 'afterz' | 'zaydark';
type Sqlite = { exec(sql: string): unknown; prepare(sql: string): { run(...args: any[]): unknown; get(...args: any[]): unknown } };
export type ContentEnvelope = {
  contract: 'zaylist-map-social/v1'; mode: Mode; revision: number;
  contentKind: 'fictional-demo' | 'live' | 'mixed'; demoLabel?: string; notDirections: true;
  adultGateRequired?: true; content: Record<string, any>;
};

const geographicKey = /^(lat(?:itude)?|lon(?:gitude)?|lng|x|y|coordinates?|geometry|bbox|location|position)$/i;
const forbiddenKey = /address|private.*note|owner.*note|accesscode|doorcode|unitnumber/i;
export function assertSafeSeed(value: any): asserts value is ContentEnvelope {
  if (!value || value.contract !== 'zaylist-map-social/v1' || !['afterz','zaydark'].includes(value.mode)
    || !['fictional-demo','live','mixed'].includes(value.contentKind) || value.notDirections !== true
    || !Number.isInteger(value.revision) || value.revision < 1
    || (value.contentKind !== 'live' && !/FICTIONAL DEMO/.test(value.demoLabel || '')) || !value.content)
    throw new Error('Invalid or unlabeled social demo content');
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    for (const [key, item] of Object.entries(node)) {
      if (forbiddenKey.test(key)) throw new Error('Address/private-note field forbidden in launch demos');
      if ((key === 'startAt' || key === 'endAt') && typeof item === 'string' && node.synthetic === true)
        throw new Error('Use fictional demo-night schedules, not frozen prototype dates');
      if (key === 'age' && (typeof item !== 'number' || item < 18)) throw new Error('Adult-only demo required');
      if (node.synthetic === true && !/FICTIONAL DEMO/.test(node.demoLabel || '')) throw new Error('Fixture label required on every demo record');
      walk(item);
    }
  };
  walk(value.content);
  if (value.mode === 'zaydark' && (value.adultGateRequired !== true || value.content.adultGateRequired !== true))
    throw new Error('ZayDark adult gate required');
  const people = value.mode === 'afterz' ? value.content.hosts : value.content.profiles;
  const items = value.mode === 'afterz' ? value.content.gatherings : value.content.profiles;
  if (!Array.isArray(people) || !Array.isArray(items)) throw new Error('Missing content collection');
  if (people.some(p => typeof p.synthetic !== 'boolean' || p.adultConfirmed !== true || !(p.age >= 18))
    || items.some(p => typeof p.synthetic !== 'boolean' || (value.contentKind === 'fictional-demo' && p.synthetic !== true))) throw new Error('Unlabeled or nonadult fixture');
}

function withoutGeography(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutGeography);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !geographicKey.test(key))
    .map(([key, child]) => [key, withoutGeography(child)]));
}

function projectSocialContent(payload: ContentEnvelope, demoSeed: ContentEnvelope | undefined): ContentEnvelope {
  const source = payload.content;
  let safe = withoutGeography(source) as ContentEnvelope['content'];
  if (payload.mode === 'afterz') {
    const demoGatherings = demoSeed?.content.gatherings ?? [];
    // This endpoint is public and its social records are only fictional fixtures.
    // Real hosts, membership and messages belong to the invitation API, never
    // this launch-content projection (including when the stored row is mixed).
    safe.gatherings = safe.gatherings.flatMap((gathering: any) => {
      const demo = gathering.synthetic && demoGatherings.find((entry: any) => entry.id === gathering.id);
      if (!demo) return [];
      // Editable content remains supported for an explicitly fictional-only
      // row. Mixed/live rows can carry private text even on an old fixture ID.
      if (payload.contentKind !== 'fictional-demo') return [demo];
      const edited = Object.fromEntries(Object.keys(demo)
        .filter(key => key in gathering).map(key => [key, gathering[key]]));
      return [{ ...demo, ...edited, hostId: demo.hostId, chatId: demo.chatId, location: demo.location, houseFootprint: demo.houseFootprint }];
    });
    const hostIds = new Set(safe.gatherings.map((g: any) => g.hostId));
    const chatIds = new Set(safe.gatherings.map((g: any) => g.chatId));
    // Use the trusted fictional source rather than stored fields or nested
    // messages: an existing fixture could otherwise carry private live data.
    safe = {
      availability: demoSeed?.content.availability,
      scene: demoSeed?.content.scene,
      gatherings: safe.gatherings,
      hosts: (demoSeed?.content.hosts ?? []).filter((host: any) => hostIds.has(host.id)),
      chats: (demoSeed?.content.chats ?? []).filter((chat: any) => chatIds.has(chat.id)),
    };
  } else {
    const demoProfiles = demoSeed?.content.profiles ?? [];
    const demoPoints = demoSeed?.content.mapDemos ?? [];
    const projected = new Map<string, ReturnType<typeof projectLocation>>();
    safe.profiles = safe.profiles.flatMap((profile: any) => {
      const ghost = [profile.presence, profile.visibility].some(
        mode => typeof mode === 'string' && mode.toLowerCase() === 'ghost',
      );
      // Keep the labeled synthetic block fixtures for the existing demo UI.
      if (!profile.synthetic && (ghost || profile.blockedByViewer || profile.presence !== 'visible-opt-in')) return [];
      const demo = profile.synthetic && demoProfiles.find((entry: any) => entry.id === profile.id);
      if (demo) return [{ ...profile, areaLabel: demo.areaLabel, location: demo.location }];
      const location = projectLocation({ kind: 'area-only', areaId: profile.areaId ?? findLocationArea(profile.areaLabel)?.id });
      projected.set(profile.id, location);
      return [{ ...profile, areaLabel: location.label ?? null, areaId: location.areaId ?? null, location }];
    });
    const available = new Set(safe.profiles.map((profile: any) => profile.id));
    safe.mapDemos = demoPoints.filter((point: any) => available.has(point.id) && !projected.has(point.id));
    // Use the current photo waypoint contract for a catalog area point. Sprite
    // metadata comes from the approved asset and carries no location data.
    for (const point of source.mapDemos ?? []) {
      const location = projected.get(point.id);
      const sprite = demoPoints.find((demo: any) => JSON.stringify(demo.photo) === JSON.stringify(point.photo));
      if (location?.kind === 'area-only' && sprite) {
        safe.mapDemos.push({ id: point.id, area: location.label, coordinate: [location.longitude, location.latitude], photo: sprite.photo });
      }
    }
    safe.photoUrl = demoSeed?.content.photoUrl;
    // Presentation contract only: the current map feed is not an opt-in
    // live avatar publisher. Never import per-account settings or a real
    // profile photo into this collection from the private preferences API.
    safe.avatarContract = ZAYDARK_AVATAR_CONTRACT;
  }
  return {
    contract: payload.contract, mode: payload.mode, revision: payload.revision,
    contentKind: payload.contentKind,
    demoLabel: payload.mode === 'afterz' ? demoSeed?.demoLabel : payload.demoLabel, notDirections: true,
    adultGateRequired: payload.adultGateRequired, content: safe,
  };
}

export function createMapSocialContentStore(db: Sqlite, seeds: ContentEnvelope[]) {
  seeds.forEach(assertSafeSeed);
  db.exec(`CREATE TABLE IF NOT EXISTS map_social_content (
    mode TEXT PRIMARY KEY CHECK(mode IN ('afterz','zaydark')),
    revision INTEGER NOT NULL, payload TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  const seed = db.prepare('INSERT OR IGNORE INTO map_social_content (mode, revision, payload) VALUES (?, ?, ?)');
  for (const entry of seeds) seed.run(entry.mode, entry.revision, JSON.stringify(entry));
  return {
    read(mode: Mode): ContentEnvelope | null {
      const row = db.prepare('SELECT payload FROM map_social_content WHERE mode = ?').get(mode) as {payload:string} | undefined;
      if (!row) return null;
      const payload = JSON.parse(row.payload);
      assertSafeSeed(payload); // validate both seeded and later live content; never strip demo labels
      if(payload.mode!==mode)throw new Error('Stored content mode mismatch');
      return projectSocialContent(payload, seeds.find(seed => seed.mode === mode));
    },
  };
}

export function registerMapSocialContentRoutes(app: Express, options: {
  store: ReturnType<typeof createMapSocialContentStore>;
  /** Must use the site's actual server session gate, never a query/header/client boolean. */
  hasAdultAccess(req: Request): boolean;
}) {
  app.get('/api/maps/v1/social/:mode', (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Cookie');
    const mode = req.params.mode;
    if (mode !== 'afterz' && mode !== 'zaydark') return res.status(404).json({error:'Unknown social mode'});
    if (mode === 'zaydark' && !options.hasAdultAccess(req))
      return res.status(403).json({error:'adult-gate-required', adultGateRequired:true});
    try {
      const content = options.store.read(mode);
      if (!content) return res.status(404).json({error:'Content unavailable'});
      return res.json(content);
    } catch {
      return res.status(503).json({error:'Content unavailable'});
    }
  });
}
