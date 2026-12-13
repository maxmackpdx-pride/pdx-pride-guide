import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const assetsDir = "dist/public/assets";
const assets = readdirSync(assetsDir);
// Route-level splitting moves page signatures into named lazy chunks. Scan the
// complete JavaScript build so positive and negative guards describe the whole
// deploy bundle instead of whichever file happens to be the main entry.
const jsFiles = assets.filter((f) => f.endsWith(".js"));
const cssFile = assets.find((f) => f.startsWith("index-") && f.endsWith(".css"));

if (jsFiles.length === 0 || !cssFile) {
  console.error("Missing built index assets in dist/public/assets");
  process.exit(1);
}

const jsFile = jsFiles.join(", ");
const js = jsFiles.map((f) => readFileSync(join(assetsDir, f), "utf8")).join("\n");
const css = readFileSync(join(assetsDir, cssFile), "utf8");
const sourceCss = readFileSync("client/src/index.css", "utf8");
const manifest = JSON.parse(readFileSync("dist/public/.vite/manifest.json", "utf8"));
const entry = Object.values(manifest).find(chunk => chunk.isEntry && chunk.src === "index.html");
const wallSource = "src/pages/DemoBFlyerWall.tsx";
const wall = manifest[wallSource];
const wallJs = wall ? readFileSync(join("dist/public", wall.file), "utf8") : "";
const wallCss = (wall?.css || []).map(file => readFileSync(join("dist/public", file), "utf8")).join("\n");

// A cached map document must keep every relative import and logo in its version directory.
const flightBase = JSON.parse(readFileSync("dist/public/home-flight-manifest.json", "utf8")).base;
function flightFilesMatch(directory, relative = "") {
  return readdirSync(directory, { withFileTypes: true }).every(entry => {
    const source = join(directory, entry.name), child = join(relative, entry.name);
    if (entry.isDirectory()) return flightFilesMatch(source, child);
    const built = join("dist/public", flightBase, child);
    return existsSync(built) && readFileSync(source).equals(readFileSync(built));
  });
}

const checks = {
  versionedHomeFlight: /^\/assets\/home-flight-[a-f0-9]{16}$/.test(flightBase) && (js.includes(flightBase) || js.includes("/home-globe/holograms.webp")) && flightFilesMatch("client/public/home-flight"),
  homepageGlobe: ["holograms.webp", "portland-city-beam-density.png"].every(name => {
    const route = `/home-globe/${name}`, built = join("dist/public", route);
    return js.includes(route) && existsSync(built) && readFileSync(`client/public${route}`).equals(readFileSync(built));
  }),
  flyerBoard: Boolean(entry?.dynamicImports?.includes(wallSource) && !entry.dynamicImports.includes("src/pages/Events.tsx") &&
    wallJs.includes("dbfw-grid") && wallJs.includes("dbfw-art") && wallJs.includes("dbfw-slot") &&
    wallCss.includes(".dbfw-grid") && wallCss.includes(".dbfw-art") && !wallJs.includes("PLAN AHEAD")),
  noEventBoardCard: !js.includes("EventBoardCard"),
  noLegacyPageHeroCss: !sourceCss.includes(".page-hero") && !sourceCss.includes(".zine-hero"),
  noRainbowButtonHover: !sourceCss.includes("linear-gradient(90deg, #E40303"),
  noLegacyHeroOverlays: !js.includes("hero-video-overlays") && !js.includes("home-hero-glitch"),
  noPageHeroKickers: !js.includes("PRIDE WEEKEND 2026") && !js.includes("ABOUT THIS GUIDE"),
};

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
console.log(JSON.stringify({ jsFile, cssFile, checks, ok: failed.length === 0 }, null, 2));

if (failed.length) {
  console.error("Deploy bundle checks failed:", failed.join(", "));
  process.exit(1);
}
