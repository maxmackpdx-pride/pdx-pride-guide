import { prepareMapRelease } from "./prepare-map-release.mjs";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";
import path from "node:path";
import { build as esbuild } from "esbuild";
import { build as viteBuild } from "vite";
import { rm, readFile, readdir, writeFile, cp } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeDesignComponentSourceEvidence } from "./design-component-source-evidence";
import { writeOutzideTokens } from "./build-outzide-tokens.mjs";
import { assertNav } from "./nav-tripwire";
import { assertTokens } from "./token-guard.mjs";
import { syncMotifRecipes } from "./sync-motif-recipes";

// server deps to bundle to reduce openat(2) syscalls
// which helps cold start times
const allowlist = [
  "@google/generative-ai",
  "axios",
  "cors",
  "date-fns",
  "drizzle-orm",
  "drizzle-zod",
  "express",
  "express-rate-limit",
  "express-session",
  "jsonwebtoken",
  "memorystore",
  "multer",
  "nanoid",
  "nodemailer",
  "openai",
  "passport",
  "passport-local",
  "stripe",
  "uuid",
  "ws",
  "xlsx",
  "zod",
  "zod-validation-error",
];

async function buildAll() {
  execFileSync(process.execPath, ["--test", "script/map-release.test.mjs", "script/outzide-destination-routing.test.mjs", "script/home-flight-shared-scene.test.mjs", "script/mapz-outzide-tokens.test.mjs"], { stdio: "inherit" });
  execFileSync(process.execPath, ["--import", "tsx", "--test", "client/src/lib/mapRouteRetention.test.ts", "client/src/lib/oneShotMapLocation.test.ts", "script/map-startup-delivery.test.ts", "server/mapSocialContent.test.ts", "server/mapSocialRoutes.test.ts", "server/preMigrationBackup.test.ts"], { stdio: "inherit" });
  await rm("dist", { recursive: true, force: true });
  const evidence = await writeDesignComponentSourceEvidence();
  console.log(`sealed ${evidence.sources.length} canonical design source checksums`);

  console.log(`outzide tokens ${await writeOutzideTokens()}`);
  console.log(`nav tripwire ok (${assertNav()} destinations)`);
  console.log(`token guard ok (${assertTokens()} raw hexes, none new)`);
  console.log(`Foundation motifs ${await syncMotifRecipes()}`);

  console.log("building client...");
  await viteBuild();
  prepareMapRelease();
  execFileSync(process.execPath,["--import","tsx","script/build-profile-objects.mjs"],{stdio:"inherit"});
  await cp("dist/profile-objects/v1","dist/public/profile-objects/v1",{recursive:true});

  // Startup text is served directly by Express, so emit both negotiated encodings.
  const compress = async (directory:string):Promise<void> => {
    for(const entry of await readdir(directory,{withFileTypes:true})) {
      const file=path.join(directory,entry.name);
      if(entry.isDirectory()){await compress(file);continue;}
      if(!/\.(js|cjs|css|json|svg)$/.test(file))continue;
      const bytes=await readFile(file);
      await writeFile(file+'.br',brotliCompressSync(bytes,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}));
      await writeFile(file+'.gz',gzipSync(bytes));
    }
  };
  for(const directory of ['assets','map-assets','outzide-map','map-foundation','mapz-map','home-flight/vendor'])await compress(path.join('dist/public',directory));
  console.log("building server...");
  const pkg = JSON.parse(await readFile("package.json", "utf-8"));
  const allDeps = [
    ...Object.keys(pkg.dependencies || {}),
    ...Object.keys(pkg.devDependencies || {}),
  ];
  const externals = allDeps.filter((dep) => !allowlist.includes(dep));

  await esbuild({
    entryPoints: ["server/bootstrap.ts"],
    platform: "node",
    bundle: true,
    format: "cjs",
    outfile: "dist/index.cjs",
    define: {
      "process.env.NODE_ENV": '"production"',
      __RESOURCE_DIRECTORY_REVISION__: JSON.stringify(createHash("sha256").update(await readFile("client/src/lib/resourcesData.ts")).digest("hex")),
    },
    minify: true,
    external: externals,
    logLevel: "info",
  });
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});
