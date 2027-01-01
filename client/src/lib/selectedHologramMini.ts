/** Host bridge for the pinned Maps v1.0.40 ClaudeHologram DOM only. */
import './selectedHologramMini.css';

type Preview={source:HTMLElement;holo:HTMLElement;venueId:string;eventId:string;title:string;venue:string;time:string;photo:string;accent:string};
type Active={preview:Preview;card:HTMLDivElement;button:HTMLButtonElement};
const selector='.holo[data-venue][data-event-id]';
const targetControl='.box3d[role="button"],.farLogo[role="button"]';
function content(root:HTMLElement,target:EventTarget|null):Preview|null {
 if(!(target instanceof Element))return null;
 const source=target.closest<HTMLElement>(targetControl),holo=source?.closest<HTMLElement>(selector);
 if(!source||!holo||!root.contains(holo))return null;
 const venueId=holo.dataset.venue,eventId=holo.dataset.eventId;
 if(!venueId||!eventId)return null;
 // Actual supplied flyer already loaded by the existing engine (never a logo,
 // generated stand-in or new provider). Unknown/missing art retains full-card path.
 const poster=holo.querySelector<HTMLImageElement>('.face.front img.gbase');
 if(!poster?.complete||!poster.naturalWidth)return null;
 const photo=poster.currentSrc||poster.src;
 const title=holo.querySelector('.furn .fname')?.textContent?.trim()||'';
 const venue=holo.querySelector('.furn .fvenue')?.textContent?.trim()||'';
 const time=holo.querySelector('.furn .ftime')?.textContent?.trim()||'';
 if(!photo||!title||!venue||!time)return null;
 const wp=Array.from(root.querySelectorAll<HTMLElement>('.wp[data-entity-id]')).find(el=>el.dataset.entityId===venueId);
 // Both originate from entity.accent in the immutable release (not flyer accent).
 const accent=(wp?getComputedStyle(wp).getPropertyValue('--wpc'):'').trim()||getComputedStyle(holo).getPropertyValue('--hc').trim();
 if(!accent||!CSS.supports('color',accent))return null;
 return {source,holo,venueId,eventId,title,venue,time,photo,accent};
}
function text(tag:string,cls:string,value:string){
 const el=document.createElement(tag);el.className=cls;el.textContent=value;return el;
}
/** Install once on the host mount. Returns a complete teardown. */
export function installSelectedHologramMini(root:HTMLElement):()=>void {
 let active:Active|null=null,replaying=false,disposed=false;
 let pointer:{id:number;x:number;y:number;moved:boolean;hologram:boolean}|null=null;
 const same=(a:Preview,b:Preview)=>a.holo===b.holo&&a.venueId===b.venueId&&a.eventId===b.eventId;
 const stillCurrent=(p:Preview)=>root.contains(p.source)&&root.contains(p.holo)&&p.holo.dataset.venue===p.venueId&&p.holo.dataset.eventId===p.eventId;
 function close(restore=false){
  const a=active;if(!a)return;
  active=null;a.card.remove();
  if(restore&&stillCurrent(a.preview))a.preview.source.focus({preventScroll:true});
 }
 function position(a:Active):boolean{
  const b=root.getBoundingClientRect(),s=a.preview.source.getBoundingClientRect(),pad=8;
  const w=Math.min(228,Math.max(0,b.width-pad*2));if(w<160)return false;
  a.card.style.width=w+'px';
  const h=a.card.offsetHeight||144;
  const preferred=Math.max(pad,Math.min(b.width-w-pad,(s.left+s.right)/2-b.left-w/2));
  const obstacles=Array.from(document.querySelectorAll<HTMLElement>('.map-room-drawer,.mobile-home__sheet,#discovery-drawer,.drawer-toggle,.z-mobile-dock')).filter(el=>{
   const style=getComputedStyle(el);return style.display!=='none'&&style.visibility!=='hidden'&&!el.hidden;
  }).map(el=>el.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0&&r.bottom>b.top&&r.top<b.bottom);
  for(const x of new Set([preferred,pad,b.width-w-pad])){
   const bottom=obstacles.filter(r=>r.right>b.left+x&&r.left<b.left+x+w).reduce((v,r)=>Math.min(v,r.top-b.top-pad),b.height-pad);
   if(bottom-pad<h)continue;
   let y=s.bottom-b.top+8;if(y+h>bottom)y=s.top-b.top-h-8;
   y=Math.max(pad,Math.min(bottom-h,y));
   a.card.style.left=x+'px';a.card.style.top=y+'px';return true;
  }
  return false; // drawer fills the usable viewport: retain existing native detail
 }
 function open(p:Preview){
  close();
  const card=document.createElement('div');card.className='z-mini-hologram';card.setAttribute('role','group');card.setAttribute('aria-label','Selected hologram preview');card.style.setProperty('--holo-origin',p.accent);
  const button=document.createElement('button');button.type='button';button.className='z-mini-hologram-open';button.setAttribute('aria-label',p.title+' at '+p.venue+', '+p.time+'. Open full details');
  const art=document.createElement('img');art.className='z-mini-hologram-art';art.alt='';art.src=p.photo;art.draggable=false;art.setAttribute('aria-hidden','true');art.addEventListener('error',()=>{if(active?.card===card)close(true);},{once:true});
  const body=document.createElement('span');body.className='z-mini-hologram-copy';
  body.append(text('strong','z-mini-hologram-title',p.title),text('span','z-mini-hologram-meta',p.time+' · '+p.venue));
  button.append(art,body);
  const x=document.createElement('button');x.type='button';x.className='z-mini-hologram-close';x.textContent='×';x.setAttribute('aria-label','Close hologram preview');
  x.addEventListener('click',e=>{e.stopPropagation();close(true);});
  button.addEventListener('click',e=>{
   e.preventDefault();e.stopPropagation();
   const a=active;if(!a||a.card!==card)return;
   if(!stillCurrent(p)){close();return;}
   close();replaying=true;
   try{p.source.click();}finally{replaying=false;}
  });
  card.append(button,x);root.appendChild(card);
  active={preview:p,card,button};if(!position(active)){close();return false;}button.focus({preventScroll:true});return true;
 }
 function activate(event:MouseEvent|KeyboardEvent){
  if(disposed||replaying||event.defaultPrevented)return;
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  const p=content(root,event.target);
  if(!p)return;
  if(active&&same(p,active.preview)){close();return;} // original handler opens exact full card
  if(open(p)){event.preventDefault();event.stopImmediatePropagation();}
 }
 const click=(e:MouseEvent)=>{
  if(replaying)return;
  const dragged=pointer?.hologram&&pointer.moved&&e.detail!==0;
  pointer=null;
  if(dragged&&e.target instanceof Element&&e.target.closest(targetControl)){e.preventDefault();e.stopImmediatePropagation();return;}
  if(e.button===0)activate(e);
 };
 const key=(e:KeyboardEvent)=>{
  if(e.key==='Escape'&&active){e.preventDefault();e.stopImmediatePropagation();close(true);return;}
  if(!e.repeat&&(e.key==='Enter'||e.key===' ')&&e.target instanceof Node&&root.contains(e.target))activate(e);
 };
 const down=(e:PointerEvent)=>{
  const t=e.target instanceof Element?e.target:null;
  const holo=t?.closest(targetControl);
  pointer={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false,hologram:!!holo&&root.contains(holo)};
  if(active&&!(t&&active.card.contains(t))&&!(holo&&active.preview.holo.contains(holo)))close();
 };
 const move=(e:PointerEvent)=>{
  if(pointer&&pointer.id===e.pointerId&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>8){pointer.moved=true;close();}
 };
 const cancel=(e:PointerEvent)=>{if(pointer?.id===e.pointerId){pointer.moved=true;close();}};
 const dismiss=()=>close();
 const check=()=>{if(active&&(!stillCurrent(active.preview)||root.hasAttribute('data-map-covered')))close();};
 const observer=new MutationObserver(check);observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:['data-event-id','data-venue','data-map-covered']});
 root.addEventListener('click',click,true);
 window.addEventListener('keydown',key,true);
 window.addEventListener('pointerdown',down,true);
 window.addEventListener('pointermove',move,true);
 window.addEventListener('pointercancel',cancel,true);
 window.addEventListener('scroll',dismiss,true);
 window.addEventListener('wheel',dismiss,true);
 window.addEventListener('resize',dismiss);
 window.addEventListener('popstate',dismiss);
 document.addEventListener('visibilitychange',dismiss);
 return ()=>{
  disposed=true;close();observer.disconnect();
  root.removeEventListener('click',click,true);
  window.removeEventListener('keydown',key,true);
  window.removeEventListener('pointerdown',down,true);
  window.removeEventListener('pointermove',move,true);
  window.removeEventListener('pointercancel',cancel,true);
  window.removeEventListener('scroll',dismiss,true);
  window.removeEventListener('wheel',dismiss,true);
  window.removeEventListener('resize',dismiss);
  window.removeEventListener('popstate',dismiss);
  document.removeEventListener('visibilitychange',dismiss);
 };
}
