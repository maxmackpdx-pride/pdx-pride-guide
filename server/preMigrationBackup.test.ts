import { test } from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, appendFileSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bootAfterBackup, ensurePreMigrationBackup, productionBackupRequired, requiredBackupSpace, runProductionPreMigrationBackup } from "./preMigrationBackup";

const release = "a".repeat(40);
const railway = { NODE_ENV: "production", RAILWAY_ENVIRONMENT_ID: "8ab787f3-f5ee-4713-9845-bd17dd30ad08", RAILWAY_SERVICE_ID: "c87eff12-aee2-4af2-8fd9-7f42b67c3ba3" };
const backupPath = (root: string, name=release) => path.join(root, ".zaylist-release-backups", name);
const markerFile = (root:string, name=release) => path.join(backupPath(root,name),"verified.json");
const marker = (root:string, name=release) => JSON.parse(readFileSync(markerFile(root,name),"utf8"));
function fixture(t: import("node:test").TestContext) {
  const root = mkdtempSync(path.join(tmpdir(), "zaylist-rollback-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "data.db");
  const db = new Database(file);
  // Actual pre-V9 City Chat table shape. No production data or real identity.
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE users(id INTEGER PRIMARY KEY);
    INSERT INTO users VALUES(1);
    CREATE TABLE zaydark_city_messages (id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      body TEXT NOT NULL, created_at INTEGER NOT NULL, request_key TEXT NOT NULL, UNIQUE(user_id,request_key));
    INSERT INTO zaydark_city_messages VALUES(1,1,'QA-legacy-row',1,'qa-legacy');`);
  t.after(() => db.close());
  return {root, file, db};
}

test("production gate excludes local preview and other Railway service/environment, and never accepts synthetic boot via env", async () => {
  assert.equal(productionBackupRequired(railway), true);
  assert.equal(productionBackupRequired({ ...railway, LOCAL_PREVIEW: "1" }), false);
  assert.equal(productionBackupRequired({ ...railway, NODE_ENV: "development" }), false);
  assert.equal(productionBackupRequired({ ...railway, RAILWAY_ENVIRONMENT_ID: "other" }), false);
  assert.equal(productionBackupRequired({ ...railway, RAILWAY_SERVICE_ID: "other" }), false);
  assert.equal(productionBackupRequired({ NODE_ENV: "production" }), false);
  assert.equal(productionBackupRequired({ NODE_ENV: "production", RAILWAY_SERVICE_ID: railway.RAILWAY_SERVICE_ID }), true);
  assert.equal(requiredBackupSpace(2,4096),64n*1024n*1024n + 16_384n);
  assert.throws(()=>requiredBackupSpace(0,4096), /size/);
  await runProductionPreMigrationBackup({ ...railway, LOCAL_PREVIEW:"1", DATABASE_PATH:"/missing" });
  await assert.rejects(runProductionPreMigrationBackup({ ...railway }), /DATABASE_PATH/);
  await assert.rejects(runProductionPreMigrationBackup({ ...railway, DATABASE_PATH:"/data/example.db", GIT_COMMIT:release }), /release SHA/);
});

test("online WAL backup seals old schema before V9 migration; same-release restart preserves original verified snapshot", async t => {
  const {root, file, db} = fixture(t);
  let started = false;
  const verified = await bootAfterBackup(async () => {
    const dir = backupPath(root);
    assert.ok(existsSync(path.join(dir,"verified.json")));
    assert.ok(existsSync(path.join(dir,"launch.json")));
    started = true;
    // Stand-in for the exact V9 guarded ALTER statements at import time.
    for (const spec of ["alias TEXT","parent_id INTEGER","publish_at INTEGER","expires_at INTEGER","cancelled_at INTEGER"])
      db.exec("ALTER TABLE zaydark_city_messages ADD COLUMN " + spec);
    db.prepare("INSERT INTO zaydark_city_messages(id,user_id,body,created_at,request_key,alias,publish_at) VALUES(2,1,?,2,'qa-v9','@qa',99)").run("QA-private-scheduled");
    return true;
  }, () => ensurePreMigrationBackup(file, release, root));
  assert.ok(verified && started);
  const dir = backupPath(root);
  const snap = path.join(dir,marker(root).snapshot);
  const mark = markerFile(root);
  const attemptDir = path.dirname(snap);
  assert.deepEqual(readdirSync(attemptDir).sort(), ["certified.json","snapshot.sqlite"]);
  assert.equal(statSync(dir).mode & 0o777, 0o700);
  assert.equal(statSync(attemptDir).mode & 0o777, 0o700);
  assert.equal(statSync(snap).mode & 0o777, 0o600);
  assert.equal(statSync(mark).mode & 0o777, 0o600);
  const before = readFileSync(mark,"utf8");
  const old = new Database(snap,{readonly:true,fileMustExist:true});
  try {
    assert.equal(old.pragma("quick_check",{simple:true}), "ok");
    assert.deepEqual(old.prepare("SELECT body FROM zaydark_city_messages").pluck().all(), ["QA-legacy-row"]);
    assert.ok(!(old.pragma("table_info(zaydark_city_messages)") as {name:string}[]).some(x=>x.name==="alias"));
  } finally { old.close(); }
  const status = await ensurePreMigrationBackup(file, release, root);
  assert.deepEqual(status,{status:"verified",release,verifiedAt:JSON.parse(before).verifiedAt});
  assert.equal(readFileSync(mark,"utf8"),before);
  assert.equal(db.prepare("SELECT count(*) FROM zaydark_city_messages").pluck().get(),2);
  const next = "b".repeat(40);
  await ensurePreMigrationBackup(file,next,root);
  assert.equal(readFileSync(mark,"utf8"),before);
  assert.ok(existsSync(markerFile(root,next)));
});

test("crash before certification retries in a unique private attempt and preserves partial bytes",async t=>{
  const {root,file}=fixture(t);
  const releaseDir=backupPath(root);
  const partial=path.join(releaseDir,"attempt-"+randomUUID());
  mkdirSync(path.join(root,".zaylist-release-backups"),{mode:0o700});
  mkdirSync(releaseDir,{mode:0o700});
  mkdirSync(partial,{mode:0o700});
  const unfinished=path.join(partial,".snapshot.pending");
  writeFileSync(unfinished,"QA interrupted copy",{mode:0o600});
  const result=await ensurePreMigrationBackup(file,release,root);
  assert.equal(result.status,"verified");
  assert.notEqual(path.dirname(path.join(releaseDir,marker(root).snapshot)),partial);
  assert.equal(readFileSync(unfinished,"utf8"),"QA interrupted copy");
  assert.equal(readdirSync(releaseDir).filter(x=>x.startsWith("attempt-")).length,2);
});

test("crash after certification promotes same immutable snapshot, including interrupted atomic marker link",async t=>{
  const {root,file,db}=fixture(t);
  await ensurePreMigrationBackup(file,release,root);
  const releaseDir=backupPath(root), mark=markerFile(root), launch=path.join(releaseDir,"launch.json");
  const original=readFileSync(mark,"utf8");
  const snap=path.join(releaseDir,marker(root).snapshot);
  // Simulate interruption BEFORE launch; no application writes happened.
  unlinkSync(launch); unlinkSync(mark);
  const result=await ensurePreMigrationBackup(file,release,root);
  assert.equal(readFileSync(mark,"utf8"),original);
  assert.equal(result.verifiedAt,JSON.parse(original).verifiedAt);
  assert.equal(readdirSync(releaseDir).filter(x=>x.startsWith("attempt-")).length,1);
  assert.ok(existsSync(snap));
  // Crash between link/unlink of an atomically published marker; same inode
  // can safely finish publication, without re-copying a possibly mutated DB.
  const pending=path.join(releaseDir,".verified.json.pending-"+randomUUID());
  linkSync(mark,pending);
  assert.equal(statSync(mark).nlink,2);
  db.exec("INSERT INTO zaydark_city_messages VALUES(2,1,'QA after startup',2,'qa-after')");
  await ensurePreMigrationBackup(file,release,root);
  assert.equal(statSync(mark).nlink,1);
  assert.equal(existsSync(pending),false);
  assert.equal(readFileSync(mark,"utf8"),original);
});

test("untrusted or missing verified marker after launch blocks startup and never overwrites", async t => {
  const {root,file} = fixture(t);
  let loaded = false;
  const load = async()=>{loaded=true;};
  await ensurePreMigrationBackup(file,release,root);
  const snap = path.join(backupPath(root),marker(root).snapshot);
  const mark = markerFile(root);
  const originalMarker = readFileSync(mark,"utf8");
  chmodSync(mark,0o644);
  await assert.rejects(bootAfterBackup(load,()=>ensurePreMigrationBackup(file,release,root)),/private/);
  assert.equal(loaded,false);
  chmodSync(mark,0o600);
  appendFileSync(snap,Buffer.from("qa corruption"));
  const damaged = statSync(snap).size;
  await assert.rejects(bootAfterBackup(load,()=>ensurePreMigrationBackup(file,release,root)),/verified/);
  assert.equal(loaded,false);
  assert.equal(statSync(snap).size,damaged);
  assert.equal(readFileSync(mark,"utf8"),originalMarker);
  unlinkSync(mark);
  await assert.rejects(bootAfterBackup(load,()=>ensurePreMigrationBackup(file,release,root)),/Launch marker exists/);
  assert.equal(loaded,false);
  assert.equal(existsSync(mark),false);
});

test("concurrent startup processes share one verified attempt under volume SQLite lock", async t=>{
  const {root,file}=fixture(t);
  const code = `import {ensurePreMigrationBackup} from "./server/preMigrationBackup.ts";
    console.log(JSON.stringify(await ensurePreMigrationBackup(process.argv[1],process.argv[2],process.argv[3])));`;
  function child() {
    return new Promise<string>((resolve,reject)=>{
      const proc = spawn(process.execPath,["--import","tsx","--input-type=module","-e",code,file,release,root],{stdio:["ignore","pipe","pipe"]});
      let out="",err="";
      proc.stdout.on("data",b=>out+=b);proc.stderr.on("data",b=>err+=b);
      proc.on("error",reject);proc.on("exit",exit=>exit===0?resolve(out):reject(Error(err)));
    });
  }
  const [first,second]=await Promise.all([child(),child()]);
  assert.deepEqual(JSON.parse(first),JSON.parse(second));
  const dir=backupPath(root);
  assert.equal(readdirSync(dir).filter(x=>x.startsWith("attempt-")).length,1);
  assert.ok(existsSync(markerFile(root)));
});

test("production backup refuses nonpersisted aliases and missing or malformed release identity", async t => {
  const {root,file} = fixture(t);
  const link = path.join(root,"alias.db");
  symlinkSync(file,link);
  await assert.rejects(ensurePreMigrationBackup(link,release,root),/real regular/);
  await assert.rejects(ensurePreMigrationBackup(file,"not-a-sha",root),/release SHA/);
  await assert.rejects(ensurePreMigrationBackup("data.db",release,root),/Absolute/);
  assert.ok(!existsSync(backupPath(root)));
  // Dangling links must not be followed by SQLite when opening the lock.
  const top=path.join(root,".zaylist-release-backups");
  mkdirSync(top,{mode:0o700});
  const target=path.join(root,"must-not-be-created.sqlite");
  symlinkSync(target,path.join(top,".startup-lock.sqlite"));
  await assert.rejects(ensurePreMigrationBackup(file,release,root),/private regular/);
  assert.equal(existsSync(target),false);
});
