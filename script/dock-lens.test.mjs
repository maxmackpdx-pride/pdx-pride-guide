import test from 'node:test';
import assert from 'node:assert/strict';
// dockLens.ts (unused lens maths) was removed as dead weight on 2026-12-30; the live dock material check stays.
import { supportsDockRefraction } from '../client/src/lib/dockMaterial.ts';

test('Safari, iOS Chrome and iPad desktop UA choose the translucent fallback', () => {
  const nav=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const css=Object.getOwnPropertyDescriptor(globalThis,'CSS');
  try {
    Object.defineProperty(globalThis,'CSS',{configurable:true,value:{supports:()=>true}});
    for(const [ua,platform,touches,expected] of [
      ['Mozilla/5.0 Macintosh Version/26.0 Safari/605.1.15','MacIntel',0,false],
      ['Mozilla/5.0 iPhone Version/26.0 Mobile Safari/604.1','iPhone',5,false],
      ['Mozilla/5.0 iPhone CriOS/140.0 Mobile Safari/604.1','iPhone',5,false],
      ['Mozilla/5.0 Chrome/140.0 Safari/537.36','MacIntel',5,false],
      ['Mozilla/5.0 Chrome/140.0 Safari/537.36','MacIntel',0,true],
    ]) {
      Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:ua,platform,maxTouchPoints:touches}});
      assert.equal(supportsDockRefraction(),expected,ua);
    }
  } finally {
    if(nav) Object.defineProperty(globalThis,'navigator',nav); else delete globalThis.navigator;
    if(css) Object.defineProperty(globalThis,'CSS',css); else delete globalThis.CSS;
  }
});
