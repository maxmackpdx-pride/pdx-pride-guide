import {createHash} from 'node:crypto'
import type Database from 'better-sqlite3'
// Explicit offline review operation only. No boot hook or connection creation.
// Fail on unrecognized schema rather than adapting unknown relations.
const tables=['member_chat_groups','member_group_people','member_group_messages','member_group_reports']
type Item={name:string;sql:string;type:string;tbl_name:string}
export function migrateTripWorld(db:Database.Database,checkpoint?: (stage:string)=>void, backupSHA256?:string){
 if(!db.memory && (!backupSHA256 || checkpoint))throw Error('Offline backup required')
 if(db.pragma('ignore_check_constraints',{simple:true})!==0 || db.pragma('legacy_alter_table',{simple:true})!==0)throw Error('Unsafe SQLite settings')
 if(db.inTransaction||db.pragma('foreign_keys',{simple:true})!==1)throw Error('Require enforced foreign keys and standalone transaction')
 return db.transaction(()=>{
  if(backupSHA256 !== undefined && createHash('sha256').update(db.serialize()).digest('hex')!==backupSHA256)
    throw Error('Snapshot mismatch')
  const verify=()=>{
   if((db.pragma('foreign_key_check') as unknown[]).length||db.pragma('integrity_check',{simple:true})!=='ok')throw Error('Database integrity failure')
  }
  const objects=db.prepare('SELECT name,sql,type,tbl_name FROM sqlite_master WHERE sql IS NOT NULL').all() as Item[]
  const definitions=tables.map(name=>objects.find(x=>x.type==='table'&&x.name===name)?.sql??'')
  if(definitions.some(x=>!x))throw Error('Missing member group tables')
  const original=definitions[0]
  const norm=(s:string)=>s.replace(/'[^']*'|\s+/g,m=>m.startsWith("'")?m:'')
  // Pin the child definitions from the host, including its additive ALTERs.
  const children=[
    "CREATE TABLE member_group_people (\n      group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,\n      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n      last_read_id INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, joined_after_id INTEGER NOT NULL DEFAULT 0,\n      PRIMARY KEY(group_id,user_id)\n    )",
    "CREATE TABLE member_group_messages (\n      id INTEGER PRIMARY KEY AUTOINCREMENT, group_id TEXT NOT NULL REFERENCES member_chat_groups(id) ON DELETE CASCADE,\n      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, body TEXT NOT NULL,\n      created_at INTEGER NOT NULL, request_id TEXT NOT NULL, alias TEXT, UNIQUE(user_id,request_id)\n    )",
    "CREATE TABLE member_group_reports (\n      message_id INTEGER NOT NULL REFERENCES member_group_messages(id) ON DELETE CASCADE,\n      reporter INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n      PRIMARY KEY(message_id,reporter)\n    )"
]
  if(children.some((sql,i)=>norm(definitions[i+1])!==norm(sql)))throw Error('Unexpected member schema')
  if(db.prepare("SELECT 1 FROM sqlite_temp_master LIMIT 1").get() || (db.pragma('database_list') as {name:string}[]).some(r=>!['main','temp'].includes(r.name)))
    throw Error('Use a dedicated connection')
  const legacy="CREATE TABLE member_chat_groups(id TEXT PRIMARY KEY, world TEXT NOT NULL CHECK(world IN ('scenez','zaydark')), title TEXT NOT NULL COLLATE NOCASE, founder INTEGER REFERENCES users(id) ON DELETE SET NULL, history TEXT NOT NULL DEFAULT 'all' CHECK(history IN ('all','from_join')), UNIQUE(world,title))"
  const next=legacy.replace("'zaydark'","'zaydark','outz-trip'").replace(', UNIQUE(world,title)','')
  const index="CREATE UNIQUE INDEX member_group_public_titles ON member_chat_groups(world,title) WHERE world<>'outz-trip'"
  const exists=objects.find(x=>x.name==='member_group_public_titles')
  if(exists&&norm(exists.sql)!==norm(index))throw Error('Unexpected title constraint')
  if(norm(original)===norm(next)&&exists){verify();return 'unchanged'}
  if(norm(original)!==norm(legacy))throw Error('Unexpected group definition')
  verify()
  const extra=objects.filter(x=>!tables.includes(x.name)&&!(x.type==='index'&&tables.includes(x.tbl_name)))
  if(extra.some(x=>tables.some(t=>x.sql.toLowerCase().includes(t))))throw Error('Unreviewed group dependency')
  const indexes=objects.filter(x=>x.type==='index'&&tables.includes(x.tbl_name))
  const seq=db.prepare("SELECT rowid,seq FROM sqlite_sequence WHERE name='member_group_messages'").safeIntegers().get() as {rowid:bigint;seq:bigint}|undefined
  for(const table of tables)db.exec('CREATE TEMP TABLE backup_'+table+' AS SELECT rowid AS original_rowid,* FROM main.'+table)
  checkpoint?.('snapshot')
  for(const table of [...tables].reverse())db.exec('DROP TABLE '+table)
  checkpoint?.('dropped')
  definitions[0]=next
  for(const [i,table] of tables.entries()){
   db.exec(definitions[i])
   db.exec('INSERT INTO '+table+'(rowid,'+(db.pragma('table_info('+table+')') as {name:string}[]).map(x=>'"'+x.name.replaceAll('"','""')+'"').join(',')+') SELECT * FROM backup_'+table)
   const a='SELECT rowid,* FROM '+table,b='SELECT * FROM backup_'+table
   if(db.prepare('SELECT (SELECT count(*) FROM '+table+')<>(SELECT count(*) FROM backup_'+table+')').pluck().get())throw Error('Count mismatch')
   if(db.prepare(a+' EXCEPT '+b).get()||db.prepare(b+' EXCEPT '+a).get())throw Error('Row mismatch')
   db.exec('DROP TABLE temp.backup_'+table)
  }
  for(const i of indexes)db.exec(i.sql)
  if(!exists)db.exec(index)
  db.prepare("DELETE FROM sqlite_sequence WHERE name='member_group_messages'").run()
  if(seq)db.prepare("INSERT INTO sqlite_sequence(rowid,name,seq) VALUES(?,'member_group_messages',?)").run(seq.rowid,seq.seq)
  if((db.prepare("SELECT seq FROM sqlite_sequence WHERE name='member_group_messages'").safeIntegers().pluck().get())!==seq?.seq)throw Error('Sequence mismatch')
  checkpoint?.('restored')
  verify()
  return 'migrated'
 }).immediate()
}
