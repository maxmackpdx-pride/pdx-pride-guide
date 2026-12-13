import {createHash} from 'node:crypto';
import ts from 'typescript';

// The signed-off v1.0.40 mount API has no option for host-owned navigation.
// Keep map.js intact for standalone consumers. For the app, change only the
// top-level React slots and history integration owned by the shell. Never patch the DOM after
// mount: the portalled dock and its event handlers must never be created.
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
    result = result.slice(0, child.getStart(file)) + 'null' + result.slice(child.end);
  }
  if (pending.size) throw Error('Missing map slots: ' + [...pending.keys()].join(', '));
  // The standalone root clears history.state on every moveend, locate
  // and marker tap. Preserve the parent visit key and prevent a suspended
  // map from handling Esc, navigation and camera events for another drawer.
  const edits = [
    ['initialMode: t.initialMode ?? t.mode,', 'hostElement: e, initialMode: t.initialMode ?? t.mode,'],
    ['{ initialMode: e, selectedId: t, loginHref: n, onNavigate: r }', '{ hostElement, initialMode: e, selectedId: t, loginHref: n, onNavigate: r }'],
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
