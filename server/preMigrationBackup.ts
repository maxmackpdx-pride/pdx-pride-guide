import Database from "better-sqlite3";
import { createHash, randomUUID } from "node:crypto";
import {
  chmodSync, closeSync, createReadStream, fsyncSync, linkSync, lstatSync,
  mkdirSync, openSync, readFileSync, readdirSync, realpathSync, statSync, statfsSync, unlinkSync, writeFileSync,
} from "node:fs";
import path from "node:path";

const PRODUCTION_ENVIRONMENT = "8ab787f3-f5ee-4713-9845-bd17dd30ad08";
const PRODUCTION_SERVICE = "c87eff12-aee2-4af2-8fd9-7f42b67c3ba3";
const BACKUP_ROOT = ".zaylist-release-backups";
const SNAPSHOT = "snapshot.sqlite";
const MARKER = "verified.json";
const CERTIFICATE = "certified.json";
const LAUNCH = "launch.json";
const ATTEMPT = /^attempt-[a-f0-9-]{36}$/;
const HEADROOM = 64n * 1024n * 1024n;

/** Reserve room for snapshot plus concurrent WAL/database growth. */
export function requiredBackupSpace(pages: number, size: number) {
  if (!Number.isSafeInteger(pages) || pages <= 0 || !Number.isSafeInteger(size) || size <= 0)
    refuse("Could not determine persisted database size");
  return BigInt(pages) * BigInt(size) * 2n + HEADROOM;
}

type Marker = {
  version: 2;
  release: string;
  source: string;
  snapshot: string;
  bytes: number;
  sha256: string;
  verifiedAt: string;
};
export type PreMigrationBackupStatus = { status: "verified"; release: string; verifiedAt: string };
let status: PreMigrationBackupStatus | undefined;
export function getPreMigrationBackupStatus(): PreMigrationBackupStatus | undefined {
  return status;
}

/** Never gate local previews, dev, test or another Railway environment/service. */
export function productionBackupRequired(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== "production" || env.LOCAL_PREVIEW === "1") return false;
  if (env.RAILWAY_SERVICE_ID && env.RAILWAY_SERVICE_ID !== PRODUCTION_SERVICE) return false;
  return env.RAILWAY_ENVIRONMENT_ID === PRODUCTION_ENVIRONMENT ||
    (!env.RAILWAY_ENVIRONMENT_ID && (env.RAILWAY_ENVIRONMENT_NAME === "production" ||
      (!env.RAILWAY_ENVIRONMENT_NAME && env.RAILWAY_SERVICE_ID === PRODUCTION_SERVICE)));
}

export class PreMigrationBackupRefused extends Error {}
function refuse(message: string): never { throw new PreMigrationBackupRefused(message); }
function present(file: string) {
  try { lstatSync(file); return true; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return false; throw error; }
}

function privateDir(file: string, device: number) {
  const stat = lstatSync(file);
  if (!stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o777) !== 0o700 || stat.dev !== device)
    refuse("Backup directory is not private on the persisted volume");
}
function privateFile(file: string) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || (stat.mode & 0o777) !== 0o600 || stat.nlink !== 1)
    refuse("Backup artifact is not a private regular file");
  return stat;
}
function sync(file: string) {
  const fd = openSync(file, "r");
  try { fsyncSync(fd); } finally { closeSync(fd); }
}
function privateDirectory(directory: string, device: number) {
  try { mkdirSync(directory, { mode: 0o700 }); sync(path.dirname(directory)); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  privateDir(directory, device);
}
function seal(pending: string, target: string) {
  // link() is atomic and refuses an existing destination. After a crash
  // between link/unlink the pair is still the same immutable inode.
  sync(pending);
  linkSync(pending, target);
  unlinkSync(pending);
  sync(path.dirname(target));
}
function sealJson(target: string, value: unknown) {
  const pending = path.join(path.dirname(target), "." + path.basename(target) + ".pending-" + randomUUID());
  writeFileSync(pending, JSON.stringify(value) + "\n", { flag: "wx", mode: 0o600 });
  privateFile(pending);
  seal(pending,target);
}
async function digest(file: string) {
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest("hex");
}
function integrity(file: string) {
  const db = new Database(file, { readonly: true, fileMustExist: true, timeout: 10_000 });
  try {
    if (db.pragma("quick_check", { simple: true }) !== "ok") refuse("Backup integrity check failed");
  } finally { db.close(); }
}
/** Normalize the private copy only so the sealed file needs no WAL sidecars. */
function standaloneSnapshot(file: string) {
  const copy = new Database(file, { fileMustExist: true, timeout: 10_000 });
  try {
    if (String(copy.pragma("journal_mode = DELETE", { simple: true })).toLowerCase() !== "delete")
      refuse("Could not seal standalone backup");
  } finally { copy.close(); }
  for (const ending of ["-wal", "-shm", "-journal"]) {
    if (present(file + ending)) refuse("Backup still requires a SQLite sidecar");
  }
  integrity(file);
}
function inside(root: string, source: string) {
  const relative = path.relative(root, source);
  if (!relative || relative.startsWith(".." + path.sep) || relative === ".." || path.isAbsolute(relative))
    refuse("Persisted database must be a file inside its volume");
  return relative;
}
function successful(marker: Marker): PreMigrationBackupStatus {
  return { status: "verified", release: marker.release, verifiedAt: marker.verifiedAt };
}
function readJson(file: string): any {
  // If the process died after the no-overwrite link but before unlinking its
  // uniquely named temp hard link, finish only that exact atomic publication.
  // The matching inode proves the complete fsynced file was already sealed.
  const target = lstatSync(file);
  if (target.isFile() && (target.mode & 0o777) === 0o600 && target.nlink === 2) {
    const prefix = "." + path.basename(file) + ".pending-";
    const matches = readdirSync(path.dirname(file)).filter(name => {
      if (!name.startsWith(prefix) || !/^[a-f0-9-]{36}$/.test(name.slice(prefix.length))) return false;
      const pending = lstatSync(path.join(path.dirname(file),name));
      return pending.isFile() && !pending.isSymbolicLink() && pending.dev === target.dev &&
        pending.ino === target.ino && pending.nlink === 2 && (pending.mode & 0o777) === 0o600;
    });
    if (matches.length !== 1) refuse("Backup marker has an unrecognized hard link");
    unlinkSync(path.join(path.dirname(file),matches[0]));
    sync(path.dirname(file));
  }
  privateFile(file);
  try { return JSON.parse(readFileSync(file, "utf8")); }
  catch { refuse("Release backup marker could not be parsed"); }
}
async function verifyMarker(marker: Marker, releaseDir: string, release: string, relative: string, device: number) {
  if (!marker || marker.version !== 2 || marker.release !== release || marker.source !== relative ||
      typeof marker.snapshot !== "string" || !/^[a-f0-9]{64}$/.test(marker.sha256) ||
      !Number.isFinite(Date.parse(marker.verifiedAt))) refuse("Release backup marker could not be verified");
  const [attempt, name, extra] = marker.snapshot.split("/");
  if (!ATTEMPT.test(attempt) || name !== SNAPSHOT || extra !== undefined)
    refuse("Release backup snapshot path could not be verified");
  const dir = path.join(releaseDir, attempt);
  privateDir(dir, device);
  const snapshot = path.join(dir, SNAPSHOT);
  const stat = privateFile(snapshot);
  for (const ending of ["-wal", "-shm", "-journal"]) {
    if (present(snapshot + ending)) refuse("Verified backup unexpectedly needs sidecars");
  }
  if (marker.bytes !== stat.size || await digest(snapshot) !== marker.sha256)
    refuse("Release backup marker could not be verified");
  integrity(snapshot);
  return marker;
}
function markLaunch(releaseDir: string, marker: Marker) {
  const launch = path.join(releaseDir, LAUNCH);
  if (present(launch)) {
    const data = readJson(launch);
    if (data?.version !== 1 || data.release !== marker.release || data.verifiedAt !== marker.verifiedAt)
      refuse("Release launch marker could not be verified");
  } else sealJson(launch, { version:1, release:marker.release, verifiedAt:marker.verifiedAt });
}
async function createAttempt(releaseDir: string, source: string, root: string, device: number, release: string, relative: string) {
  const db = new Database(source, { readonly: true, fileMustExist: true, timeout: 10_000 });
  try {
    const pages = Number(db.pragma("page_count", { simple: true }));
    const size = Number(db.pragma("page_size", { simple: true }));
    const free = statfsSync(root, { bigint: true });
    if (free.bavail * free.bsize < requiredBackupSpace(pages, size))
      refuse("Insufficient verified free space for pre-migration backup");
    // Never overwrite an earlier attempt. Crash remnants stay private and count
    // against the free-space check; operator can inspect, never auto-delete.
    const attempt = "attempt-" + randomUUID();
    const dir = path.join(releaseDir,attempt);
    mkdirSync(dir,{mode:0o700});
    privateDir(dir,device);
    sync(releaseDir);
    const pending = path.join(dir,".snapshot.pending");
    await db.backup(pending);
    chmodSync(pending,0o600);
    privateFile(pending);
    standaloneSnapshot(pending);
    const marker: Marker = {version:2,release,source:relative,snapshot:attempt+"/"+SNAPSHOT,
      bytes:statSync(pending).size,sha256:await digest(pending),verifiedAt:new Date().toISOString()};
    seal(pending,path.join(dir,SNAPSHOT));
    // A certified attempt can be promoted after interruption. An uncertified
    // partial snapshot is never considered a completed backup.
    sealJson(path.join(dir,CERTIFICATE),marker);
    return marker;
  } finally { db.close(); }
}

/**
 * Production caller fixes volumeRoot to /data. The explicit root option is
 * solely for synthetic local tests; startup never selects it from environment.
 * No row data, record contents or hashes of individual records are exposed.
 */
export async function ensurePreMigrationBackup(sourcePath: string, release: string, volumeRoot: string) {
  if (!/^[a-f0-9]{40}$/.test(release)) refuse("Full release SHA required for backup");
  if (!path.isAbsolute(sourcePath) || !path.isAbsolute(volumeRoot))
    refuse("Absolute persisted database and volume required");
  const root = realpathSync(volumeRoot);
  const source = realpathSync(sourcePath);
  const relative = inside(root, source);
  const device = statSync(root).dev;
  if (path.resolve(sourcePath) !== source || !statSync(source).isFile())
    refuse("Persisted database must be a real regular file");
  if (device !== statSync(source).dev) refuse("Persisted database and backup must share the volume");
  if (relative.split(path.sep).includes(BACKUP_ROOT)) refuse("Cannot back up a backup artifact");

  const priorUmask = process.umask(0o077);
  let lock: Database.Database | undefined;
  try {
    const directory = path.join(root,BACKUP_ROOT);
    privateDirectory(directory,device);
    const lockPath = path.join(directory,".startup-lock.sqlite");
    if (present(lockPath)) privateFile(lockPath);
    // The separate SQLite lock DB has no user tables or records. Its OS write
    // lock is released on process death and serializes same-volume attempts,
    // including when Railway restarts overlap.
    lock = new Database(lockPath,{timeout:10_000});
    privateFile(lockPath);
    lock.exec("BEGIN IMMEDIATE");
    const releaseDir = path.join(directory,release);
    privateDirectory(releaseDir,device);
    const markerPath = path.join(releaseDir,MARKER);
    const launchPath = path.join(releaseDir,LAUNCH);
    if (present(markerPath)) {
      const marker = await verifyMarker(readJson(markerPath),releaseDir,release,relative,device);
      // A verified marker from a prior start is reused, never re-created.
      markLaunch(releaseDir,marker);
      return successful(marker);
    }
    // The durable launch marker is written before app import. If it exists but
    // the verified marker has gone missing, a V9 write may already have happened.
    if (present(launchPath)) refuse("Launch marker exists without verified backup; operator recovery required");
    const candidates: Marker[] = [];
    for (const entry of readdirSync(releaseDir)) {
      if (!ATTEMPT.test(entry)) {
        if (/^\.(verified|launch)\.json\.pending-[a-f0-9-]{36}$/.test(entry)) continue;
        refuse("Unrecognized release backup artifact; operator recovery required");
      }
      const dir = path.join(releaseDir,entry);
      privateDir(dir,device);
      const certificate = path.join(dir,CERTIFICATE);
      if (present(certificate)) {
        const marker = readJson(certificate) as Marker;
        if (marker?.snapshot !== entry+"/"+SNAPSHOT) refuse("Backup attempt certificate does not match its path");
        candidates.push(await verifyMarker(marker,releaseDir,release,relative,device));
      }
    }
    if (candidates.length > 1) refuse("Multiple certified release attempts require operator recovery");
    // No verified/launch marker and no certified attempt: by the durable launch
    // protocol this release has not imported the app. Retry in a new unique
    // attempt under the volume lock, preserving any interrupted partial copy.
    const marker = candidates[0] ?? await createAttempt(releaseDir,source,root,device,release,relative);
    sealJson(markerPath,marker);
    markLaunch(releaseDir,marker);
    return successful(marker);
  } finally {
    if (lock) {
      try { if (lock.inTransaction) lock.exec("ROLLBACK"); } finally { lock.close(); }
    }
    process.umask(priorUmask);
  }
}

export async function runProductionPreMigrationBackup(env = process.env) {
  if (!productionBackupRequired(env)) return;
  const database = env.DATABASE_PATH;
  // Require Railway's exact deployed commit identity; never make a marker
  // from a potentially stale process variable or commit message.
  const release = (env.RAILWAY_GIT_COMMIT_SHA || "").toLowerCase();
  if (!database) refuse("Production persisted DATABASE_PATH required");
  status = await ensurePreMigrationBackup(database, release, "/data");
  console.info("[release-backup] verified", status.release, status.verifiedAt);
}

/** A rejected backup cannot execute the app-import callback. */
export async function bootAfterBackup<T>(start: () => Promise<T>, prepare: () => Promise<unknown> = runProductionPreMigrationBackup) {
  await prepare();
  return start();
}
