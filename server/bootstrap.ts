import "dotenv/config";
import { bootAfterBackup, PreMigrationBackupRefused } from "./preMigrationBackup";

async function boot() {
  // The app and route/storage modules have import-time migrations. Keep ALL of
  // them behind this dynamic import so no write can precede the verified backup.
  await bootAfterBackup(() => import("./index"));
}
boot().catch((error: unknown) => {
  // SQLite errors may contain internal paths. No database record data or paths
  // are printed, and no listener starts on a refused/incomplete backup.
  console.error("[startup] refused:", error instanceof PreMigrationBackupRefused ? error.message : "verify the private persisted release backup and startup configuration");
  process.exit(1);
});
