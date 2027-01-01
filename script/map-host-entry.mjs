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
    ['initialMode: t.initialMode ?? t.mode,', 'hostElement: e, worldStore: t.worldStore, hostRuntime: t.onRuntime, hostPin: t.onPinOpen, initialMode: t.initialMode ?? t.mode,'],
    ['{ initialMode: e, selectedId: t, loginHref: n, onNavigate: r }', '{ hostElement, worldStore, hostRuntime, hostPin, initialMode: e, selectedId: t, loginHref: n, onNavigate: r }'],
    ['let i = typeof window < "u" && new URLSearchParams(window.location.search).has("debug")', 'let worldLayer = (0, Z.useSyncExternalStore)(worldStore.subscribe, worldStore.getSnapshot);\n\tlet i = typeof window < "u" && new URLSearchParams(window.location.search).has("debug")'],
    // The world page owns its route. Its drawer, never a stray mode/item
    // query or an old popstate event, selects the hosted mode and layer.
    ['m = p.has("mode") ? $Q() : e ?? $Q(), h = p.get("item") ?? t ?? null, [g, _] = (0, Z.useState)(() => m)',
      'm = worldLayer.main?.mode ?? (p.has("mode") ? $Q() : e ?? $Q()), h = worldLayer.main ? null : p.get("item") ?? t ?? null, [mapMode, _] = (0, Z.useState)(() => m), g = worldLayer.main?.mode ?? mapMode'],
    ['let e = !0, t = async () => {\n\t\t\ttry {\n\t\t\t\tlet t = await $U();', 'if (worldStore.getSnapshot().main) return;\n\t\tlet e = !0, t = async () => {\n\t\t\ttry {\n\t\t\t\tlet t = await $U();'],
    // Camera bookmarks are for dedicated map routes. An invitation or a
    // drawer URL can never seed the public basemap with a private center.
    ['function vW({ mode: e, nightPoints:', 'function vW({ hostMain, mode: e, nightPoints:'],
    ['(vW, {\n\t\t\t\tmode: g,', '(vW, {\n\t\t\t\thostMain: !!worldLayer.main, mode: g,'],
    ['let t = e === "afterz" || e === "zaydark" || e === "outzide" ? null : cH(', 'let t = hostMain || e === "afterz" || e === "zaydark" || e === "outzide" ? null : cH('],
    ['let n = cH(new URLSearchParams(location.search));', 'let n = worldStore.getSnapshot().main ? null : cH(new URLSearchParams(location.search));'],
    ['if (n.set("mode", e), n.delete("item"),', 'if (!worldStore.getSnapshot().main && n.set("mode", e), n.delete("item"),'],
    // MapLibre can emit load before React commits the imperative ref on
    // a warm style. Bind the actual sender once, never a stale canvas.
    ['let Te = (0, Z.useCallback)(() => {\n\t\tlet e = y.current.getMap();',
      'let Te = (0, Z.useCallback)((event) => {\n\t\tlet e = event?.target ?? y.current?.getMap();\n\t\tif (!e || !e.getContainer().contains(e.getCanvas()) || hW.has(e)) return;'],
    // The covered rooms show a public basemap only. Cancel a Locate
    // request even if it resolves after the user switches to a veiled room.
    ['ht = CW({\n\t\tmode: g,', 'ht = CW({\n\t\tmode: worldLayer.main?.veiled ? worldLayer.main.room : g,'],
    ['mt = (0, Z.useRef)(null), ht = CW({', 'mt = (0, Z.useRef)(null), beforeLocate = (0, Z.useRef)(null), ht = CW({'],
    ['onCenter: (e) => {\n\t\t\tot.current ?', 'onCenter: (e) => {\n\t\t\tif (ot.current && worldStore.getSnapshot().main) beforeLocate.current ??= lH(ot.current);\n\t\t\tot.current ?'],
    ['let yt = (0, Z.useRef)(Mj()),', '(0, Z.useLayoutEffect)(() => { if (worldLayer.main?.veiled && beforeLocate.current) { ot.current?.jumpTo(beforeLocate.current); beforeLocate.current = null; } }, [worldLayer.main?.veiled]);\n\tlet yt = (0, Z.useRef)(Mj()),'],
    ['onRuntime: f\n\t\t\t}),', 'onRuntime: state => { f(state); hostRuntime?.(state); }\n\t\t\t}),'],
    ['ot.current = e, Q(e);', 'const resume = worldStore.resumeCamera(); if (e && resume) e.jumpTo(resume);\n\t\tot.current = e, Q(e);'],
    ['let t = uH(new URLSearchParams(location.search), lH(e));', 'if (worldStore.getSnapshot().main) return worldStore.rememberCamera(lH(e));\n\t\tlet t = uH(new URLSearchParams(location.search), lH(e));'],
    ['X = aj(g), Ee =', 'X = aj(g === "mapz" ? "boardz" : g), Ee ='],
    ['\t\tEt\n\t]), At =', '\t\tEt\n\t]), hostedItems = (0, Z.useMemo)(() => {\n\t\tif (worldLayer.main?.veiled) return [];\n\t\tif (g !== "mapz") return worldLayer.main ? kt.filter(worldStore.isBoardPin) : kt;\n\t\tif (worldLayer.room === "needz" || worldLayer.room === "ridez") return worldLayer.points;\n\t\tif (worldLayer.room === "placez") return kt.filter(worldStore.isVenue);\n\t\tif (worldLayer.room !== "eventz") return kt;\n\t\treturn kt.flatMap(entity => {\n\t\t\tconst events = entity.events.filter(event => !worldLayer.events || worldLayer.events.has(String(event.id)));\n\t\t\treturn events.length ? [{ ...entity, events }] : [];\n\t\t});\n\t}, [g, kt, worldLayer, worldStore]), At ='],
    ['items: kt,\n\t\t\t\tselected: g === "boardz" ? Ne || v : g === "mapz" ? Fe ?? v : v,\n\t\t\t\tonSelect: Rt,', 'items: hostedItems,\n\t\t\t\tselected: g === "mapz" && (worldLayer.room === "needz" || worldLayer.room === "ridez") ? worldLayer.selected : g === "boardz" ? Ne || v : g === "mapz" ? Fe ?? v : v,\n\t\t\t\tonSelect: g === "mapz" && (worldLayer.room === "needz" || worldLayer.room === "ridez") ? worldStore.openMarker : Rt,'],
    // Fit the active world's markers above its actual drawer, even if
    // the pinned engine's own (suppressed) toolbar is closed.
    ['return JW(innerWidth, innerHeight, n, t);',
      'if (worldStore.getSnapshot().main) { const rim = hostElement.parentElement?.querySelector(".mobile-home__band"); if (rim?.getClientRects().length) return JW(innerWidth, innerHeight, rim.getBoundingClientRect().top, 0); }\n\t\treturn JW(innerWidth, innerHeight, n, t);'],
    ['YW(ot.current, Tt, {', 'YW(ot.current, worldLayer.main ? hostedItems : Tt, {'],
    // Native cards can only obscure the drawer while a real pin is open.
    ['Ft = Fe ? c.find((e) => e.id === Fe) : void 0,', 'Ft = Fe ? (worldLayer.main ? hostedItems : c).find((e) => e.id === Fe) : void 0,'],
    ['g === "boardz" && Ne && u.find((e) => e.id === Ne) &&', 'g === "boardz" && Ne && (worldLayer.main ? hostedItems : u).find((e) => e.id === Ne) &&'],
    ['let e = () => {\n\t\t\tPe(null);', 'let e = () => {\n\t\t\tif (!hostElement.isConnected) return;\n\t\t\tPe(null);'],
    ['let e = $Q();\n\t\t\t_(e);', 'let e = worldStore.getSnapshot().main?.mode ?? $Q();\n\t\t\t_(e);'],
    ['(0, Z.useEffect)(() => {\n\t\tlet e = () => {\n\t\t\tif (!hostElement.isConnected) return;',
      '(0, Z.useLayoutEffect)(() => { if (worldLayer.main) hostPin?.(g === "boardz" ? !!Ne && hostedItems.some(item => item.id === Ne) : !!Ft); }, [worldLayer.main, g, Ne, hostedItems, Ft]);\n\t(0, Z.useEffect)(() => {\n\t\tlet e = () => {\n\t\t\tif (!hostElement.isConnected) return;'],
    ['if (!e.defaultPrevented && e.key === "Escape") {\n\t\t\t\tif (Ae)', 'if (hostElement.isConnected && !e.defaultPrevented && e.key === "Escape") {\n\t\t\t\tif (Ae)'],
    ['history.pushState({}, "", location.pathname', 'hostElement.isConnected && history.pushState(history.state, "", location.pathname'],
    ['history.replaceState({}, "", location.pathname', 'hostElement.isConnected && history.replaceState(history.state, "", location.pathname'],
    ['history.replaceState({}, "", xW(', 'history.replaceState(history.state, "", xW('],
    ['window.history.replaceState(null, "",', 'window.history.replaceState(window.history.state, "",'],
    // Expand only an activation forwarded by this host preview. Ordinary selections keep the pinned flow.
    ["\"data-event-id\": s.id,\n\t\t\"data-selected\": a,", "\"data-event-id\": s.id,\n\t\t\"data-event-start\": s.startAt,\n\t\t\"data-selected\": a,"],
    ["x = () => o(e.id, s.id), S = (e) => {", "x = (click) => {\n\t\tconst at = click?.currentTarget?.dataset.expandOccurrence;\n\t\tif (at == null) return o(e.id, s.id);\n\t\tif (at === s.startAt) o(e.id, { id: s.id, hostStart: at });\n\t}, S = (e) => {"],
    ["Ft = Fe ? (worldLayer.main ? hostedItems : c).find((e) => e.id === Fe) : void 0,", "Ft = Fe ? (worldLayer.main ? hostedItems : c).find((e) => e.id === Fe && (!Le?.hostStart || e.events.some(event => event.id === Le.id && event.startAt === Le.hostStart))) : void 0,"],
    // Key by occurrence so repeat listings at one venue cannot reuse another date or card state.
    ["entity: Ft,\n\t\t\t\teventId: Le,", "entity: Ft,\n\t\t\t\teventId: Le?.hostStart ? Le.id : Le,\n\t\t\t\thostStart: Le?.hostStart,"],
    ["controller: ht\n\t\t\t}, Fe),", "controller: ht\n\t\t\t}, Le?.hostStart ? JSON.stringify([Fe, Le.id, Le.hostStart]) : Fe),"],
    ["[l, u] = (0, Z.useState)(!1), d = Rn(n, r ? \"event\" : \"place\")", "[l, u] = (0, Z.useState)(!!e.hostStart), d = Rn(n, r ? \"event\" : \"place\")"],
    ["x = r ? n.events.find((e) => e.id === r) : yn(n)", "x = r ? n.events.find((event) => event.id === r && (!e.hostStart || event.startAt === e.hostStart)) : yn(n)"],
    ["(MG, {\n\t\tentity: n,\n\t\tevent: S,", "(MG, {\n\t\tentity: n,\n\t\tevent: e.hostStart ? { ...S, hostHologram: true } : S,"],
    // The detail API returns the first listing of a series. Keep the selected occurrence and its art.
    ["let l = (0, Z.useMemo)(() => _n(e, t), [e, t]), u = Number(t.id), [d, f] = (0, Z.useState)(null),", "const occurrenceDetail = (record) => {\n\t\tif (!t.hostHologram) return record;\n\t\tconst row = record.event;\n\t\treturn String(row?.id) === String(t.id) && It(row?.dateStart) === Date.parse(t.startAt)\n\t\t\t? record : { event: l };\n\t};\n\tlet l = (0, Z.useMemo)(() => _n(e, t), [e, t]), u = Number(t.id), [d, f] = (0, Z.useState)(null),"],
    ["yG(t.data).event ? f(yG(t.data)) : m(!0)", "yG(t.data).event ? f(occurrenceDetail(yG(t.data))) : m(!0)"],
    ["return d?.event ? {\n\t\t\t...n,\n\t\t\t...yG(d.event)\n\t\t} : n;", "if (t.hostHologram) {\n\t\t\tconst detail = d?.event ? yG(d.event) : {};\n\t\t\treturn { ...n, ...detail, id: n.id, title: n.title, venueName: n.venueName, dateStart: t.startAt,\n\t\t\t\tdateEnd: n.dateEnd, posterImageUrl: n.posterImageUrl, accentColor: e.accent };\n\t\t}\n\t\treturn d?.event ? {\n\t\t\t...n,\n\t\t\t...yG(d.event)\n\t\t} : n;"],
    ["className: \"evz-x evz-x--map\",\n\t\tstyle:", "className: \"evz-x evz-x--map\",\n\t\t\"data-event-id\": t.hostHologram ? t.id : undefined,\n\t\t\"data-event-date\": t.hostHologram ? iG(t.startAt) : undefined,\n\t\tstyle:"],
  ];
  for (const [from,to] of edits) {
    const index = result.indexOf(from);
    if (index < 0 || index !== result.lastIndexOf(from)) throw Error('Unexpected map history contract: '+from.slice(0,64));
    result = result.slice(0,index) + to + result.slice(index + from.length);
  }
  return result;
}
