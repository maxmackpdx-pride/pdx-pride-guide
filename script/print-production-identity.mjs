#!/usr/bin/env node
/**
 * Print what is actually live on zaylist.com and what is not.
 *
 * Demo B / zaylist-2 is a sandbox source. Production is this repo
 * (pdx-pride-guide) on Railway. 2.0 work reaches live only when copied
 * into this tree and shipped on master — never by "connecting" to Demo B.
 * Demo B maps are fake; wire production map-foundation / Mapz after copy-in.
 *
 * Usage: node script/print-production-identity.mjs
 *        npm run identity:live
 */

const LIVE_HEALTH = "https://www.zaylist.com/api/health";
const PRODUCTION = {
  brand: "Zaylist",
  liveUrl: "https://www.zaylist.com",
  github: "maxmackpdx-pride/pdx-pride-guide",
  branch: "master",
  checkout: "/Users/tuckercasey/Projects/Zaylist/pdx-pride-guide",
  railwayProject: "pdx-pride-guide",
  railwayService: "pdx-pride-guide",
  railwayProjectId: "13064cbe-e2d7-41cd-a028-fa957d0c9167",
  railwayServiceId: "c87eff12-aee2-4af2-8fd9-7f42b67c3ba3",
  railwayEnvironmentId: "8ab787f3-f5ee-4713-9845-bd17dd30ad08",
};

const NOT_PRODUCTION = {
  repo: "maxmackpdx-pride/zaylist-2",
  checkout: "/Users/tuckercasey/Projects/Zaylist/zaylist-2",
  role: "read-only sandbox / Demo B source",
  transfer:
    "COPY approved Demo B work into pdx-pride-guide. Do not connect production to zaylist-2.",
  staticPreview: "https://maxmackpdx-pride.github.io/zaylist-2/",
};

function line(label, value) {
  console.log(`${label.padEnd(22)} ${value}`);
}

async function main() {
  console.log("=== Zaylist production identity ===");
  line("Brand", PRODUCTION.brand);
  line("Live URL", PRODUCTION.liveUrl);
  line("GitHub", `${PRODUCTION.github} @ ${PRODUCTION.branch}`);
  line("Checkout", PRODUCTION.checkout);
  line("Railway", `${PRODUCTION.railwayProject} / ${PRODUCTION.railwayService}`);
  console.log("");
  console.log("=== Not production (do not call this live) ===");
  line("Sandbox repo", NOT_PRODUCTION.repo);
  line("Checkout", NOT_PRODUCTION.checkout);
  line("Role", NOT_PRODUCTION.role);
  line("Transfer rule", NOT_PRODUCTION.transfer);
  line("Static preview", NOT_PRODUCTION.staticPreview);
  console.log("");
  console.log("=== Live /api/health ===");

  let health;
  try {
    const res = await fetch(LIVE_HEALTH, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    health = await res.json();
  } catch (err) {
    console.error(`FAILED to reach ${LIVE_HEALTH}: ${err.message || err}`);
    process.exitCode = 1;
    return;
  }

  line("ok", String(health.ok));
  line("gitSha", health.gitSha || "(missing)");
  line("railwayEnvironment", health.railwayEnvironment || "(missing)");
  line("deploymentId", health.deploymentId || "(missing)");
  line("ts", health.ts || "(missing)");
  console.log("");
  console.log(
    "If UI looks mixed: Pride Guide still has old-site surfaces with partial 2.0 copies overlaid.",
  );
  console.log(
    "That is NOT 'Demo B live'. Say: partial copy into pdx-pride-guide.",
  );
  console.log(
    "Maps: Demo B sandbox maps are fake. Production must keep map-foundation / Mapz from this repo.",
  );
  console.log(
    "Port path: copy Demo B UI in, wire production map engine, ship this master only.",
  );
}

main();
