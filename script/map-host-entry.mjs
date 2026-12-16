import {createHash} from 'node:crypto';
import ts from 'typescript';

// The signed-off v1.0.40 mount API has no option for host-owned navigation.
// Keep map.js intact for standalone consumers. For the app, change only the
// top-level React slots, shared world layers and history integration owned by
// the shell. The desktop bookmark retains its existing native controls.
const slots = [
  ['header', /\bonSearch:.*\bonJoin:/s],
  ['dock', /\blocation:.*\bonNavigate:/s],
  ['mode switcher', /\bchoices:.*\bonChange:/s],
  ['drawer handle', /className: .drawer-toggle /],
  ['drawer hint', /id: "discovery-drag-hint"/],
  ['drawer', /id: "discovery-drawer"/],
  ['welcome chooser', /\bchoices:.*\bonChoose:.*\bonSkip:/s],
];

export function mapHostEntry(source) {
  if (createHash('sha256').update(source).digest('hex') !== 'deea7378c547192c7fe59548ac424a02a4f75a30e4a0ae2063d213b8e272107c') {
    throw Error('Review the new pinned map host contract before adapting its navigation.');
  }
  const file = ts.createSourceFile('map.js', source, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
  let children;
  function visit(node) {
    if (ts.isObjectLiteralExpression(node) && node.properties.some(prop =>
      ts.isPropertyAssignment(prop) && prop.name.getText(file) === 'className' &&
      prop.initializer.getText(file).startsWith('`app mode-${'))) {
      const child = node.properties.find(prop => ts.isPropertyAssignment(prop) && prop.name.getText(file) === 'children');
      if (children || !child || !ts.isArrayLiteralExpression(child.initializer)) throw Error('Unexpected map root');
      children = child.initializer.elements;
      return;
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  const pending = new Map(slots);
  let result = source;
  for (const child of [...children].reverse()) {
    const text = child.getText(file);
    const slot = slots.find(([, pattern]) => pattern.test(text));
    if (!slot) continue;
    if (!pending.delete(slot[0])) throw Error('Duplicate map slot: ' + slot[0]);
    result = result.slice(0, child.getStart(file)) + '(worldLayer.desktopChrome ? (' + text + ') : null)' + result.slice(child.end);
  }
  if (pending.size) throw Error('Missing map slots: ' + [...pending.keys()].join(', '));
  // The standalone root clears history.state on every moveend, locate
  // and marker tap. Preserve the parent visit key and prevent a suspended
  // map from handling Esc, navigation and camera events for another drawer.
  const edits = [
    ['id: "boardz",\n\t\ttitle: "Boardz",\n\t\ttag: "MADE OF COMMUNITY",', 'id: "boardz",\n\t\ttitle: "My Hoüz",\n\t\ttag: "HOUSING & HOUSEHOLDS",'],
    ['return e.mode === "outzide" ? `outzide-${t === "dayuse" ? "day-use" : t === "coastcamp" ? "camp" : t}` : `placez-${t}`;', 'return e.mode === "outzide" ? `outzide-${t === "dayuse" ? "day-use" : t === "coastcamp" ? "camp" : t}` : t === "healthcare" ? "needz-health" : `placez-${t}`;'],
    ['xt(t).map(bt).filter((e) => Tt(e.lat, e.lng) && typeof e.expiresAt', 'xt(t).map(bt).filter((e) => ["public-exact","area-only"].includes(e.disclosure) && Tt(e.lat, e.lng) && typeof e.expiresAt'],
    ['locationLabel: a ? "Placed by poster"', 'locationLabel: a ? (a.disclosure === "area-only" ? "Area only" : "Public venue") + (typeof a.label === "string" && a.label ? " · " + a.label : "")'],
    ['let r = await t(e, {\n\t\t\tcredentials: "same-origin",\n\t\t\tsignal: n,', 'let r = await t(e, {\n\t\t\tcredentials: "same-origin",\n\t\t\t...(e === Ut.boardPlacements ? { cache: "no-store" } : {}),\n\t\t\tsignal: n,'],
    ['for (let [e, t] of i) t.status === "ready" && (r[e] = t);', 'for (let [e, t] of i) {\n\t\t\t\t\tif (t.status === "ready") r[e] = t;\n\t\t\t\t\telse if (e === "placements") delete r[e];\n\t\t\t\t}'],
    ['initialMode: t.initialMode ?? t.mode,', 'hostElement: e, worldStore: t.worldStore, initialMode: t.initialMode ?? t.mode,'],
    ['{ initialMode: e, selectedId: t, loginHref: n, onNavigate: r }', '{ hostElement, worldStore, initialMode: e, selectedId: t, loginHref: n, onNavigate: r }'],
    ['let i = typeof window < "u" && new URLSearchParams(window.location.search).has("debug")', 'let worldLayer = (0, Z.useSyncExternalStore)(worldStore.subscribe, worldStore.getSnapshot);\n\tlet i = typeof window < "u" && new URLSearchParams(window.location.search).has("debug")'],
    ['X = aj(g), Ee =', 'X = aj(g === "mapz" ? "boardz" : g), Ee ='],
    ['\t\tEt\n\t]), At =', '\t\tEt\n\t]), hostedItems = (0, Z.useMemo)(() => {\n\t\tif (g !== "mapz") return kt;\n\t\tif (worldLayer.room === "needz" || worldLayer.room === "ridez") return worldLayer.points;\n\t\tif (worldLayer.room === "placez") return kt.filter(worldStore.isVenue);\n\t\tif (worldLayer.room !== "eventz") return kt;\n\t\treturn kt.flatMap(entity => {\n\t\t\tconst events = entity.events.filter(event => !worldLayer.events || worldLayer.events.has(String(event.id)));\n\t\t\treturn events.length ? [{ ...entity, events }] : [];\n\t\t});\n\t}, [g, kt, worldLayer, worldStore]), At ='],
    ['items: kt,\n\t\t\t\tselected: g === "boardz" ? Ne || v : g === "mapz" ? Fe ?? v : v,\n\t\t\t\tonSelect: Rt,', 'items: hostedItems,\n\t\t\t\tselected: g === "mapz" && (worldLayer.room === "needz" || worldLayer.room === "ridez") ? worldLayer.selected : g === "boardz" ? Ne || v : g === "mapz" ? Fe ?? v : v,\n\t\t\t\tonSelect: g === "mapz" && (worldLayer.room === "needz" || worldLayer.room === "ridez") ? worldStore.openMarker : Rt,'],
    ['let e = () => {\n\t\t\tPe(null);', 'let e = () => {\n\t\t\tif (!hostElement.isConnected) return;\n\t\t\tPe(null);'],
    ['if (!e.defaultPrevented && e.key === "Escape") {\n\t\t\t\tif (Ae)', 'if (hostElement.isConnected && !e.defaultPrevented && e.key === "Escape") {\n\t\t\t\tif (Ae)'],
    ['history.pushState({}, "", location.pathname', 'hostElement.isConnected && history.pushState(history.state, "", location.pathname'],
    ['history.replaceState({}, "", location.pathname', 'hostElement.isConnected && history.replaceState(history.state, "", location.pathname'],
    ['history.replaceState({}, "", xW(', 'history.replaceState(history.state, "", xW('],
    ['window.history.replaceState(null, "",', 'window.history.replaceState(window.history.state, "",'],
  ];
  for (const [from,to] of edits) {
    const index = result.indexOf(from);
    if (index < 0 || index !== result.lastIndexOf(from)) throw Error('Unexpected map history contract');
    result = result.slice(0,index) + to + result.slice(index + from.length);
  }
  return result;
}
