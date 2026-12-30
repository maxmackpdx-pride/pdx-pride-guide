// Live ZayGel artwork. React owns gestures, the spring, visibility
// and the draw clock. All per-wheel animation state stays within this factory.
export function createDiscoveryGel(reduced) {
const glitzGold='#d4af37',roseGold='#e5b5a5',railWeight=1.18
const GEL = (function(){
  var clamp01 = function(v){ return v<0?0:v>1?1:v; };
  var smooth = function(a,b,x){ var t = clamp01((x-a)/(b-a)); return t*t*(3-2*t); };
  var WHEEL_HEX  = ['#ffffff','#ffffff','#ffdd00','#ff7b00','#ff0000','#ff1fa0','#ff7b00','#00ffff','#2bff00','#d4ff00',glitzGold,'#0066ff','#00ffff'];
  // Preserve the original artwork indices without offering Mizzed on the wheel.
  // Wheel position -> artwork index. Owner direction (29 Dec 2026): Scenez
  // (artwork 11) takes the sixth slot Mizzed (artwork 5) left; Eventz stays last.
  var ORDER = [0,1,2,3,4,11,6,7,8,9,10,12];
  var NW = WHEEL_HEX.length - 1;
  function hexRgb(hex){ var n = parseInt(hex.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
  function wrapProg(p){ var w = p%NW; return w<0 ? w+NW : w; }
  function wrapIdx(i){ return ORDER[Math.floor(wrapProg(i))]; }
  /* gel.ts rgbAt: circular lerp between adjacent wheel colours, wrapping. */
  function rgbAt(p){
    var wp = wrapProg(p), i = Math.floor(wp);
    if (i > NW-1) i = NW-1;
    var f = clamp01(wp - i);
    var ca = hexRgb(WHEEL_HEX[wrapIdx(i)]), cb = hexRgb(WHEEL_HEX[wrapIdx(i+1)]);
    return [ca[0]+(cb[0]-ca[0])*f, ca[1]+(cb[1]-ca[1])*f, ca[2]+(cb[2]-ca[2])*f];
  }
  function rgba(c,a){ return 'rgba('+Math.round(c[0])+','+Math.round(c[1])+','+Math.round(c[2])+','+a+')'; }
  function colorAt(p,a){ return rgba(rgbAt(p),a); }
  function wheelFrac(a){ return 0.475*a - 0.025*a*a; }
  function wheelX(d,W){ var s = d<0?-1:1, a = Math.abs(d); return W/2 + s*(W/2)*wheelFrac(a); }
  /* gel.ts gigzFlip, verbatim clock: 6500ms, four turns, easeOutQuad
     warped so each face centre is the slowest point of the spin. */
  function gigzFlip(now, landAt){
    if (reduced || !landAt || landAt < 0) return { c:1, face:0, vis:0, ang:0, on:false };
    var ft = (now - landAt)/6500;
    if (ft < 0 || ft >= 1) return { c:1, face:8, vis:0, ang:Math.PI*8, on:false };
    var fe = 1 - Math.pow(1-ft, 2);
    var fw = fe - 0.55*Math.sin(16*Math.PI*fe)/(16*Math.PI);
    var ang = fw*Math.PI*8;
    var face = Math.round(ang/Math.PI); if (face<0) face=0; if (face>8) face=8;
    var c = Math.cos(ang);
    return { c:c, face:face, vis:smooth(0.22,0.62,Math.abs(c)), ang:ang, on:true };
  }
  /* GelWheel integration: semi-implicit Euler, dt clamped
     (dt>0.05 -> 0.05, dt<=0 -> 0.016). */
  function clampDt(ms){ var dt = ms/1000; if (dt>0.05) dt = 0.05; if (dt<=0) dt = 0.016; return dt; }
  function rate(cur, target, rIn, rOut, dt){
    var r = target > cur ? rIn : rOut;
    return cur + (target - cur)*(1 - Math.exp(-r*dt));
  }
  function fitCanvas(cv, h){
    var r = cv.getBoundingClientRect();
    var dpr = Math.min(2, window.devicePixelRatio||1);
    var W = r.width, H = h || r.height;
    var pw = Math.max(1, Math.round(W*dpr)), ph = Math.max(1, Math.round(H*dpr));
    if (cv.width !== pw || cv.height !== ph){ cv.width = pw; cv.height = ph; }
    var ctx = cv.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    return { ctx:ctx, W:W, H:H };
  }
  return { smooth,clamp01,WHEEL_HEX,wrapIdx,colorAt,rate,rgba,rgbAt,hexRgb,wheelX,clampDt,gigzFlip,fitCanvas };
})();
const {smooth:S,clamp01:C,wrapIdx:wrap,WHEEL_HEX:colors,colorAt,rate}=GEL
const {min,max,abs,round,cos,sin,exp,PI}=Math,tau=2*PI
const musicNote=new Path2D('M9 17V6L20 3V15M9 17A3.5 3 0 1 1 2 17A3.5 3 0 1 1 9 17M20 15A3.5 3 0 1 1 13 15A3.5 3 0 1 1 20 15')
const padOutline='M12 10.24C13.45 10.24 14.07 11.46 14.82 12.75C15.66 14.19 16.7 14.44 17.78 15.3C19.41 16.59 19.98 18.55 18.88 20.12C17.5 22.14 14.9 21.84 13.18 21.53Q12 21.32 10.82 21.53C9.1 21.84 6.5 22.14 5.12 20.12C4.02 18.55 4.59 16.59 6.22 15.3C7.3 14.44 8.34 14.19 9.18 12.75C9.93 11.46 10.55 10.24 12 10.24Z'
const toes=[
 // x, y, half-width, half-height, splay in degrees, contact time
 [3.76,10.40,2.16,3.55,-29,.13],
 [8.80,5.68,2.24,3.55,-10,.21],
 [15.20,5.68,2.24,3.55,10,.24],
 [20.24,10.40,2.16,3.55,29,.16]
]

let w={x:0,v:0},lag={x:0},goal=0,k=12,start=0,last=0,active=false,amount=0,press=0,tail=0,carry=0,stamp=-1
let pop,metalTime=0,holding=false,releaseAt=-Infinity
const capsule='M0 -18H39A18 18 0 0 1 39 18H-39A18 18 0 0 1 -39 -18Z',house='M0 -53L49 -13V39Q49 45 43 45H-43Q-49 45 -49 39V-13Z',pin='M0 -52C66 -52 57 11 0 58C-57 11 -66 -52 0 -52Z',heart='M0 -26C28 -67 93 -18 0 50C-93 -18 -28 -67 0 -26Z',circle='M0 -46A46 46 0 1 1 0 46A46 46 0 1 1 0 -46'
function sample(d){let p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);let L=p.getTotalLength();return Array.from({length:180},(_,i)=>p.getPointAtLength(L*i/180))}
const placePin='M0 -56C22.1 -56 40 -38.1 40 -16C40 9 17 29 0 55C-17 29 -40 9 -40 -16C-40 -38.1 -22.1 -56 0 -56Z'
// Keep the neutral capsule at slot 12 as the starting shape for every world.
// Eventz lands on the notched ticket from its wordmark, with a tear-off stub.
const ticket=sample('M0 -33H8A6 6 0 0 0 20 -33H49Q56 -33 56 -26V-10A10 10 0 0 0 56 10V26Q56 33 49 33H20A6 6 0 0 0 8 33H-49Q-56 33 -56 26V10A10 10 0 0 0 -56 -10V-26Q-56 -33 -49 -33Z')
const perforation=new Path2D('M14 -18v5M14 -3v6M14 13v5')
const shapes=[house,placePin,circle,circle,capsule,circle,pin,capsule,capsule,capsule,capsule,heart,capsule].map(sample)
const pawUnit=4.55
const pad=sample(padOutline).map(p=>({x:(p.x-12)*pawUnit,y:(p.y-12)*pawUnit}))
// The heart and the landed paw share one size curve and the Needz cadence.
const loopRate=1.94
const cadence=.69,heartPeaks=[.62,.62+cadence]
const pawStart=heartPeaks[1]+.235,landing=pawStart+.805
const pawPeaks=[landing+.72,landing+.72+cadence]
const pulseTimes=[...heartPeaks,...pawPeaks]
function sceneArrival(t,m){
 return reduced?m:S(0,.77,m)*S(.13,.45,t)
}
const fluid=Array.from({length:8},()=>({q:0,v:0}))
// A single scalloped wavefront follows all four toes and the heel.
const pawTilt=-.285
const heartRing=new Path2D(heart)
const pawRing=new Path2D('M0 -33 C5 -53 29 -54 29 -24 Q29 -20 32 -23 C52 -36 62 -4 42 10 Q35 14 38 20 C48 44 27 52 9 48 Q0 46 -9 48 C-27 52 -48 44 -38 20 Q-35 14 -42 10 C-62 -4 -52 -36 -32 -23 Q-29 -20 -29 -24 C-29 -54 -5 -53 0 -33Z')
function sceneRings(t,m){
 if(reduced||!active||t>pawPeaks[1]+.92)return
 for(const peak of pulseTimes){
   const paw=peak>=pawPeaks[0]
   for(let i=0;i<2;i++){
     const u=(t-peak-.145*i)/.72
     if(u<=0||u>=1)continue
     const expand=1-(1-u)**2
     const zoom=1.23+expand*(paw?1.02:1.18)
     const alpha=m*(i?.36:.56)*S(0,.105,u)*(1-S(.13,.98,u))
     c.save()
     if(paw)c.rotate(pawTilt)
     c.scale(zoom,zoom)
     paint(paw?pawRing:heartRing,'#ff6258',(2.55-1.45*u)/zoom,alpha)
     c.restore()
   }
 }
}
function pressureAt(t){
 let feed=0,travel=0,echo=0,beat=0
 if(!reduced)for(const peak of pulseTimes){
   const age=t-peak
   if(age<-.39||age>.56)continue
   const push=S(-.39,-.14,age)*(1-S(-.085,.095,age))
   feed+=push
   travel+=push*(1-S(-.36,-.08,age))
   echo+=damped(age+.045,23,7)
   // Quick expansion, deeper contraction, then a soft return to size.
   beat+=S(-.17,0,age)-1.31*S(0,.22,age)+.31*S(.22,.43,age)
 }
 return {feed,travel,echo,beat}
}
function sceneFlow(time,m,span,dt){
 const gain=S(0,.78,m)
 const pump=pressureAt(time)
 const gather=reduced?0:S(0,.32,time)*(1-S(.32,.68,time))
 const impact=S(landing-.16,landing,time)*(1-S(landing,landing+.12,time))
 // A slow pressure change passes through the same springs after landing.
 const rest=reduced?0:S(pawPeaks[1]+.12,pawPeaks[1]+.59,time)
 const phase=(time-pawPeaks[1])*loopRate
 const breath=.205*sin(phase)+.045*sin(2*phase-.8)
 pump.rest=rest;pump.phase=phase
 const drive=reduced?0:press*1.07+.64*gather+.085*pump.beat+.15*pump.feed+.95*impact+rest*breath
 if(time===0||reduced)for(const cell of fluid)cell.q=cell.v=0
 const steps=Math.ceil(dt*240),step=dt/steps
 for(let n=0;n<steps;n++){
   for(let i=0;i<fluid.length;i++){
     const cell=fluid[i],target=i?fluid[i-1].q*.85:drive
     const rate=i===0?22:16
     cell.v+=step*(rate*rate*(target-cell.q)-rate*(i?1.24:.76)*cell.v)
   }
   for(const cell of fluid)cell.q+=step*cell.v
 }
 const squeeze=fluid[0].q,lag=fluid[1].q
 const pose=scenePose(time,m,squeeze,lag,pump)
 const {rims}=pawGeometry(time,pose)
 const fronts=[]
 if(!reduced&&active)for(const peak of pulseTimes){
   const age=time-peak
   if(age>=-.39&&age<.86)fronts.push(age)
 }
 return {gain,gather,pose,pump,rims,squeeze,lag,fronts,reach:min(151,span*.24)}
}
function sceneSurface(flow,x,y,h,t,span){
 const {gain,gather,reach,squeeze,lag}=flow
 const d=abs(x),seat=gain*(1-S(88,reach,d))
 const u=C((d-42)/max(95,span*.38))*6.99
 const i=Math.floor(u),q=fluid[i].q+(fluid[i+1].q-fluid[i].q)*S(0,1,u-i)
 const {feed,travel,echo,rest,phase}=flow.pump
 const gap=d-flow.rims[+(x>0)]
 // A low swell flows inward from both sides, arriving just before the pad stretches.
 const roll=phase+gap*.058
 const seam=gap-11-rest*2.3*sin(phase-.45)
 const neck=exp(-((seam/10)**2))
 const bulge=exp(-(((seam-23-53*travel-6*echo)/17)**2))
 const pinch=C(.46+.38*feed+.1*squeeze+.13*echo)*flow.pose.reveal
 const target=(5.6+gather*2)*(1-pinch*neck)+3.4*exp(-((gap/5)**2))*flow.pose.reveal
 const idle=rest*(1.15+1.95*sin(roll-.72))*exp(-(((gap-48)/32)**2))
 const pressure=(1.1+5.25*feed-2.45*echo+2.2*lag)*bulge+idle
 h+=seat*(target-h)+gain*(pressure+2.55*q*S(67,112,d))
 // Draw material in from the neighboring stops, then reverse the
 // pressure at the heartbeat using the same wave profile as Needz.
 const dist=max(0,gap)/max(1,span*.5-flow.rims[+(x>0)])
 let outgoing=0
 for(const age of flow.fronts){
   if(age<0){
     const z=(dist-.46*S(.075,.39,-age))/.081
     h+=gain*3.6*exp(-z*z)*S(-.39,-.28,age)*(1-S(-.16,-.075,age))
   }else outgoing+=ripple(age*1.27,dist)
 }
 const wave=gain*outgoing*S(12,49,gap)*(1-S(.65,1,dist))
 return [y*(1-seat)+3.3*wave,max(.35,h*(1+.47*wave))]
}
function sceneGlass(flow,edge){
 const {gain}=flow,width=60
 if(gain<.001)return
 // Shade from the actual contour, with one broad refraction at the base.
 c.save();c.globalAlpha*=gain
 // Follow Hub's moving waist and fade back to the native wheel gradient.
 const [left,right]=flow.rims,reach=64+18*flow.pump.feed
 const lens=c.createLinearGradient(-left-reach,0,right+reach,0)
 const length=left+right+2*reach
 for(const side of [-1,1]){
   const edgeX=side<0?-left:right
   for(const [d,col] of [[0,'#ec604cda'],[6,'#b775da99'],[16,'#4168f578'],[reach,'#0066ff00']])
     lens.addColorStop(C((edgeX+side*d+left+reach)/length),col)
 }
 c.fillStyle=lens;c.fillRect(-left-reach,-58,length,116)
 const section=edge.filter(([x])=>abs(x)<width*2.5)
 function layer(from,to,color,alpha){
   const p=new Path2D()
   for(const [x,y,h] of section)p.lineTo(x,y+h*from)
   for(let i=section.length-1;i>=0;i--){
     const [x,y,h]=section[i];p.lineTo(x,y+h*to)
   }
   p.closePath()
   const g=c.createLinearGradient(-width*2,0,width*2,0)
   for(const [stop,a] of [[0,0],[.5,alpha],[1,0]])g.addColorStop(stop,GEL.rgba(color,a))
   paint(p,g)
 }
 layer(0,.48,[135,209,255],.23)
 layer(.11,.19,[240,252,255],.7)
 layer(1.12,1.68,[7,34,128],.27)
 layer(1.49,1.59,[0,26,95],.28)
 layer(1.71,2,[103,207,255],.42)
 c.restore()
}
function scenePose(time,m,squeeze,lag,pump){
 const reveal=sceneArrival(time,m),t=time-pawStart
 const morph=reduced?1:S(0,.50,t)
 const beat=pump.beat*reveal
 if(active&&!reduced&&sounded<2&&time>=heartPeaks[sounded]-.055){
  pop(sounded===0?142:128,.18,.065);sounded++
 }
 const load=squeeze*reveal,rebound=(squeeze-lag)*reveal
 // Deform the perimeter locally. A ripple runs along the pad after contact.
 const spread=.21*load-.065*rebound-.055*pump.feed
 const tail=reduced?0:fluid[2].q-lag
 const wake=reduced?0:damped(time-landing,16,3.95)
 const strain=morph*reveal*(.17*rebound+.13*tail+.115*wake)
 const drift=morph*reveal*pump.rest
 const phase=pump.phase
 const wave=i=>strain*sin(i*tau/90-2*phase)+drift*(.026*sin(i*tau/60-phase)+.016*sin(i*tau/90+phase*1.32))
 const outline=shapes[11].map((a,i)=>({
   x:a.x+(pad[i].x*(1+wave(i))-a.x)*morph,
   y:a.y+(pad[i].y+(pad[i].y-20)*wave(i)-a.y)*morph
 }))
 const swell=1+.225*beat+.014*drift*cos(phase-.5)
 const sx=(1+spread)*swell,sy=swell/(1+spread)
 const tilt=pawTilt*S(.12,.73,t)*reveal
 return {reveal,t,beat,load,rebound,outline,sx,sy,tilt,drift,phase,tail}
}
function pawGeometry(time,pose){
 const {reveal,t,beat,load,rebound,outline,sx,sy,tilt,drift,phase,tail}=pose
 const rims=[0,0],threads=[]
 // Track the outermost red surface near the rail, including the tilted toes.
 function contact(x,y){
   const X=x*sx*cos(tilt)-y*sy*sin(tilt),Y=x*sx*sin(tilt)+y*sy*cos(tilt)
   const side=+(X>0)
   rims[side]=max(rims[side],abs(X)-.115*Y*Y)
 }
 for(let i=0;i<outline.length;i++){
   const p=shapes[12][i],q=outline[i]
   contact(p.x+(q.x-p.x)*reveal,p.y+(q.y-p.y)*reveal)
 }
 const print=shape(shapes[12],outline,reveal)
 // Grow from the moving contour. Each loop first shares its root with
 // the pad, then stretches up and separates as its neck closes.
 for(let [x,y,rx,ry,angle,delay] of toes){
   const side=x<12?-1:1,outer=abs(angle)>20
   const u=t-.376-(delay-.13)*.83
   if(u<=0)continue
   const seat=S(0,.277,u)*reveal
   if(seat<.002)continue
   const root=outline[side<0?(outer?147:169):(outer?33:11)]
   const grow=S(0,.188,u)*reveal
   const detach=S(.135,.284,u)
   const offset=(outer?.065:.014)+(side>0?.033:0)
   const jiggle=reduced?0:damped(u-.237,18,5.3)
   const kick=reduced?0:damped(time-landing-offset,16.4,4.25)
   const follow=outer?tail:-rebound
   // Slightly different periods keep the four resting loops from moving in unison.
   const ripple=drift*sin(phase*(1+side*(outer?.085:.039))+side*(outer?2.21:.68))
   const stretch=.17*jiggle+.17*kick-.16*follow+.035*ripple
   const endX=(x-12)*pawUnit*(1+.065*load-.07*follow)+side*3*kick+.94*ripple
   const endY=(y-12)*pawUnit-3*jiggle-5*kick+4.4*follow+1.23*ripple
   const theta=angle*PI/180*(1+.11*load)+side*(.15*kick+.09*follow)+.034*ripple
   const a=rx*pawUnit*grow/(1+stretch),b=ry*pawUnit*grow*(1+stretch)
   const cx=root.x+(endX-root.x)*seat
   const cy=root.y-b*(1-detach)+(endY-root.y)*detach
   const oval=new Path2D()
   // The underside trails the crown as the toe stretches out of the pad.
   const bend=side*(.16*(1-detach)+.24*stretch)
   for(let n=0;n<48;n++){
     const angle=n*tau/48,v=sin(angle)
     const X=a*cos(angle)*(1-bend*side*v),Y=b*v
     const px=cx+X*cos(theta)-Y*sin(theta),py=cy+X*sin(theta)+Y*cos(theta)
     oval.lineTo(px,py);contact(px,py)
   }
   const pull=S(.145,.255,u)*(1-S(.266,.395,u))*reveal
   if(pull>.001){
     const dx=cx-b*sin(theta)-root.x,dy=cy+b*cos(theta)-root.y
     const dist=Math.hypot(dx,dy)
     if(dist>1){
       const thread=new Path2D(),r=5.3*pull,waist=-.22*r

       thread.moveTo(0,-r)
       thread.bezierCurveTo(.32*dist,waist,.68*dist,waist,dist,-r)
       thread.lineTo(dist,r)
       thread.bezierCurveTo(.68*dist,-waist,.32*dist,-waist,0,r)
       thread.closePath();threads.push({thread,root,angle:Math.atan2(dy,dx),pull})
     }
   }
   oval.closePath();print.addPath(oval)
 }
 pose.print=print;pose.threads=threads
 return {rims}
}
function pawPrint(time,m,tint,pose){
 const {print,threads,reveal,beat,load,sx,sy,tilt}=pose
 c.save();c.rotate(tilt);c.scale(sx,sy)
 for(const {thread,root,angle,pull} of threads){
   c.save();c.translate(root.x,root.y);c.rotate(angle)
   paint(thread,'#de291e',0,pull);c.restore()
 }
 // Broad transmitted ruby color, darker lower edge and localized wet reflections.
 const weight=1.6+7.6*reveal+beat+1.05*load
 if(reveal<1)paint(print,GEL.rgba(tint,1),weight,1-reveal)
 const body=c.createLinearGradient(-14,-49,10,51)
 for(const [u,col] of [[0,'#ff8764'],[.19,'#ea321e'],[.38,'#bc1017'],[.56,'#f43c24'],[.8,'#be101b'],[1,'#ff5c2d']])body.addColorStop(u,col)
 paint(print,body,weight,.93*reveal)
 c.save();c.translate(.45,1.65);paint(print,'#640416',weight*.58,.34*reveal);c.restore()
 const sheen=pose.drift*23*sin(pose.phase-.54)
 const reflection=c.createLinearGradient(-45+sheen,-32,49+sheen,40)
 for(const [u,col] of [[0,'#ffc9a533'],[.17,'#ffe1bdcc'],[.33,'#ffb38c22'],[.53,'#ffefc27a'],[.68,'#ffe2c700'],[.95,'#ffbd857a']])reflection.addColorStop(u,col)
 c.save();c.translate(-1.35,-2.05)
 paint(print,reflection,weight*.29,.85*reveal);c.restore()
 // Only the hollow rims reflect the one passing white light.
 if(!reduced&&time>landing+.23&&time<landing+.64){
   const progress=S(landing+.23,landing+.64,time)
   const x=-82+164*progress
   const glint=c.createLinearGradient(x-21,-6,x+21,6)
   for(const [at,col] of [[0,'#f5a9b800'],[.32,'#ffced983'],[.46,'#fff'],[.54,'#fff'],[.68,'#ffced983'],[1,'#f5a9b800']])glint.addColorStop(at,col)
   c.save();c.strokeStyle=glint
   c.lineWidth=3.25;c.globalAlpha=.65*reveal;c.stroke(print);c.restore()
 }
 c.restore()
}

let c
function shape(a,b,m){let p=new Path2D();a.forEach(({x,y},i)=>p.lineTo(x+(b[i].x-x)*m,y+(b[i].y-y)*m));p.closePath();return p}
function paint(p,col,l=0,alpha=1,blur=0){c.save();c.globalAlpha*=C(alpha);c.shadowColor=typeof col==='string'?col:colors[k];c.shadowBlur=blur;c.lineWidth=l||1;c.strokeStyle=c.fillStyle=col;l?c.stroke(p):c.fill(p);c.restore()}
function dot(x,y,r,col,a=1,b=0,l=0){let p=new Path2D();p.arc(x,y,max(.01,r),0,tau);paint(p,col,l,a,b)}
function line(x,y,X,Y,col,l=2,a=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,col,l,a)}
function haze(x,y,r,col,a){let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'transparent');dot(x,y,r,g,a)}
const mix=(a,b,t)=>GEL.rgba(GEL.hexRgb(a).map((v,i)=>v+(GEL.hexRgb(b)[i]-v)*t),1)
// Both sides of the rail feed the same continuous loop.
function damped(age,frequency,decay){
 return age<=0||age>3?0:sin(frequency*age)*exp(-decay*age)
}
let sounded=0
const arrivals=[.27,.52,.76]
function intake(t,m,B){
 const reveal=S(.02,.27,t)*S(.02,.53,m),open=S(.055,.68,t)*S(.08,.88,m)
 let impact=0
 for(let i=0;i<arrivals.length;i++){
   const age=t-arrivals[i]
   if(!reduced)impact+=damped(age,15,5.7)
   if(active&&!reduced&&age>=0&&sounded<=i){pop([554,659,880][i],.16,.024);sounded=i+1}
 }
 const phase=reduced?0:t*loopRate
 const radius=31+open*(41+5.6*impact+2.5*sin(phase)+8*press)
 const height=5+open*(26-3.5*impact+2.1*cos(phase)-10*press)
 const surge=reduced?0:S(0,.24,t)*(1-S(.79,1.52,t))
 // A common waist joins both ribbon faces to the wheel, even under pressure.
 const waist=radius+min(30,(B*.225-radius)*.61)
 const neck=4.6+1.25*surge+.52*impact+.32*sin(phase)
 // Clear the rail as the two openings appear, ahead of full color.
 const clear=S(0,.63,reveal)
 return {reveal,open,radius,height,impact,phase,surge,waist,neck,clear}
}
function lightAt(x,h,B,t){
 const d=(abs(x)-h.radius)/(B/2-h.radius)
 let flow=0
 for(let arrival of arrivals){
   const u=(d+(t-arrival)*2.65)/.21
   flow+=exp(-u*u)
 }
 return flow*h.surge
}
// Same horizontal color stops as /brand/family/zaylist-primary.svg.
// Anchor both faces to the same space so the crossover never reverses hue.
const logoStops=[[0,'#ff005c'],[.18,'#ff5b20'],[.37,'#ffdd00'],[.56,'#62f51f'],
 [.75,'#19e3ff'],[.88,'#0066ff'],[1,'#d000d9']]
function loopLight(h,B){
 const {radius:R,waist:X}=h
 const reach=min(.44*B,X+.115*B+.13*B*h.surge)
 const dye=c.createLinearGradient(-B/2,0,B/2,0)
 for(const [stop,color] of logoStops){
   const drift=(.021*sin(h.phase*.64)+.018*h.impact)*sin(PI*stop)
   dye.addColorStop(.5+(2*(stop+drift)-1)*R/B,color)
 }
 for(const side of [-1,1]){
   const color=side<0?'#ff2144':'#7439ff'
   dye.addColorStop(.5+side*X/B,color+'c9')
   dye.addColorStop(.5+side*(X+.44*(reach-X))/B,color+'60')
   dye.addColorStop(.5+side*reach/B,color+'00')
 }
 // Specular stripes taper smoothly to clear at the waist.
 function polished(color){
   const sheen=c.createLinearGradient(-X,0,X,0)
   for(const side of [-1,1]){
     sheen.addColorStop(.5+side*.5,color+'00')
     sheen.addColorStop(.5+side*.5*(R-3)/X,color)
   }
   return sheen
 }
 return {front:dye,back:dye,sheen:polished('#ffffff'),shadow:polished('#130727'),left:'#ff591e',right:'#0066ff'}
}
// A figure eight built from two halves with a real over/under crossing.
// Each layer follows the normal of the moving centerline, so the reflections
// follow the bend and the ribbon keeps its thickness as the gel recoils.
function hubLoop(h,light){
 const {radius:R,height:H,phase,open,impact,reveal,waist:X,neck}=h
 if(!reveal)return
 c.save();c.globalAlpha*=reveal
 const sway=open*(.145*sin(phase*1.34)+.19*impact)
 function half(front){
   let points=[],sign=front?1:-1
   const n=80
   for(let i=0;i<=n;i++){
     // A sub-pixel overlap closes the seam at both turns.
     const a=(PI+(front ? .019 : 0))*(i/n-.5),s=sin(a),co=cos(a)
     const x=R*s*(.81+.19*s*s)
     const y=-sign*H*sin(2*a)*(1+s*sway)
     const dx=R*co*(.81+.57*s*s)
     const dy=-sign*H*(2*cos(2*a)*(1+s*sway)+sin(2*a)*co*sway)
     const width=(4+6.2*open)*(1+.11*cos(2*a)+.17*sign*co*sin(2.4*a-phase)+.06*impact)
     const q=sign*width/Math.hypot(dx,dy)
     points.push({x,y,nx:-dy*q,ny:dx*q,glint:co*sign*sin(2*a-phase*1.38)})
   }
   // Turn the outer rim and each reflection into the rail. Start each
   // cubic along the moving ribbon tangent and end horizontally at the waist.
   function band(inner,outer,wave=0){
     const p=new Path2D()
     function point(i,v){
       const {x,y,nx,ny,glint}=points[i],d=v+wave*glint
       return [x+d*nx,y+d*ny]
     }
     function shoulder(side,v,inward){
       const i=side<0?8:n-8
       const [x,y]=point(i,v),[px,py]=point(i-side,v)
       const end=side*X,ey=-side*sign*neck*abs(v)
       const f=min(.65*abs(ey-y)/max(.001,abs(y-py)),.43*abs(end-x)/max(.001,abs(x-px)))
       const tx=x+(x-px)*f,ty=y+(y-py)*f
       const ex=end+(x-end)*.44
       if(inward){
         p.lineTo(end,ey);p.bezierCurveTo(ex,ey,tx,ty,x,y)
       }else p.bezierCurveTo(tx,ty,ex,ey,end,ey)
     }
     function trace(v,dir){
       // The ribbon twists over itself, reversing the outside edge.
       const from=v*dir>.1,to=v*dir<-.1
       if(from)shoulder(-dir,v,true)
       else if(outer===1){
         if(dir===1)p.moveTo(-X,-sign)
         else p.lineTo(X,sign)
       }
       for(let j=from?8:0;j<=n-(to?8:0);j++)p.lineTo(...point(dir>0?j:n-j,v))
       if(to)shoulder(dir,v,false)
     }
     trace(inner,1);trace(outer,-1)
     p.closePath();return p
   }
   const dye=front?light.front:light.back,body=band(-1,1)
   // The inside edge is reflective, with a soft caustic below the crest.
   paint(body,dye)
   paint(band(-.94,-.55,.04),light.shadow,0,.27)
   paint(band(-.88,-.75,.06),light.sheen,0,.53)
   paint(band(-.55,-.12,.22),light.shadow,0,.18)
   paint(band(.16,.87,.12),light.sheen,0,.19)
   paint(band(.49,.78,.19),light.sheen,0,.52)
   paint(band(.88,.99),light.sheen,0,.66)
   if(!front){
     const shadow=c.createLinearGradient(-28,0,28,0)
     shadow.addColorStop(0,'#08042300');shadow.addColorStop(.5,'#07041ce6');shadow.addColorStop(1,'#08042300')
     paint(body,shadow,0,open)
   }
   // A glint passes around the loop without jumping between the two halves.
   const a=(front?0:PI)+phase*1.42
   const s=-sin(a),x=R*s*(.81+.19*s*s),y=sign*H*sin(2*a)*(1+s*sway)
   const g=c.createRadialGradient(x,y,0,x,y,22)
   g.addColorStop(0,'#fff');g.addColorStop(1,'#ffffff00')
   paint(body,g,0,.72*S(.40,.86,cos(a)))
 }
 half(false);half(true)
 c.restore()
}
const apple=sample('M0 -31C51 -57 50 15 25 38Q15 47 0 40Q-17 47 -25 38C-50 15 -51 -57 0 -31Z')
const scissors=sample('M0 -10L27 -46Q34 -42 29 -32L8 0L17 12A17 17 0 1 1 7 19L0 8L-7 19A17 17 0 1 1 -17 12L-8 0L-29 -32Q-34 -42 -27 -46Z')
const homeGlyph=sample('M0 -47L42 -12V34Q42 40 36 40H11V9Q11 5 7 5H-7Q-11 5 -11 9V40H-36Q-42 40 -42 34V-12Z')
const waypoints=[shapes[11],apple,homeGlyph,scissors]
function placeGlyph(t){
 // Hold each symbol in the round window, then draw it back into the glass.
 const slot=Math.floor(t/.8)
 if(slot>=waypoints.length)return
 const u=t-slot*.8,change=S(.52,.8,u),squeeze=1-S(0,.28,u)+change
 const next=min(slot+1,waypoints.length-1)
 const size=.385*(1-S(3,3.2,t))
 if(!size)return
 c.save()
 c.scale(size*(1+.13*squeeze),size*(1-.68*squeeze))
 const mark=shape(waypoints[slot],waypoints[next],change)
 paint(mark,'#ffffff')
 const snip=slot===2?change:slot===3?1-change:0
 if(snip>.005){
   for(let side of [-1,1])dot(side*20,28,8.8*snip,'#101014')
   dot(0,0,3.1*snip,'#101014')
 }
 const leaf=slot===0?change:slot===1?1-change:0
 if(leaf>0){c.translate(0,-30);c.scale(leaf,leaf);paint(new Path2D('M0 1Q-1 -20 23 -20Q22 -2 0 1Z'),'#fff')}
 c.restore()
}
function waypoint(t,m,tint){
 const gain=S(0,.92,m),hit=t-.44
 const lift=reduced?0:8*gain*(S(.02,.23,t)-S(.23,.44,t))
 const pressIn=reduced?0:.112*gain*damped(hit,21,7.1)
 const target=gain*S(.14,.4,t)
 // The target stays put. The body compresses around its point on contact.
 if(target>0){
   const ring=new Path2D()
   const r=target*(21+19*pressIn)
   ring.ellipse(0,56,r,.254*r,0,0,tau)
   paint(ring,'#e8f0f5',1.75,.84*target,6)
   if(!reduced&&hit>0&&hit<1){
     const u=1-(1-hit)**2,wave=new Path2D(),radius=10+56*u
     wave.ellipse(0,56,radius,.25*radius,0,0,tau)
     paint(wave,'#f4f8fa',2.5-u,.72*(1-u)*gain,6)
     haze(0,56,31,'#e8f0f5',.58*(1-u)*gain)
   }
 }
 c.save()
 c.translate(0,55-lift);c.scale(1+pressIn,1/(1+pressIn));c.translate(0,-55)
 const body=shape(shapes[12],shapes[1],gain)
 const finish=c.createLinearGradient(-16,-56,13,55)
 for(const [s,color] of [[0,'#fff'],[.28,'#f4f8fa'],[.53,'#fff'],[.82,'#c5d2dc'],[1,'#fff']])finish.addColorStop(s,color)
 paint(body,'#e8f0f5',0,.47*gain,18)
 paint(body,'#24242c',3.2,.44*gain,6)
 paint(body,finish,0,gain)
 paint(body,tint,1.6+.8*gain,1,4)
 if(gain>0){
   const seat=1-S(3.05,3.5,t),r=(17.5+7.5*seat)*gain
   c.translate(0,-16*gain)
   const lip=c.createLinearGradient(0,-r,0,r)
   lip.addColorStop(0,'#8a8a94');lip.addColorStop(.57,'#d3d9df');lip.addColorStop(1,'#fff')
   dot(0,0,r+2*gain,lip,gain)
   const glass=c.createLinearGradient(0,-r,0,r)
   glass.addColorStop(0,'#2c2c35');glass.addColorStop(.44,'#101014');glass.addColorStop(1,'#050506')
   dot(0,0,r,glass,gain)
   c.scale(gain,gain)
   c.globalAlpha*=gain
   placeGlyph(t)
 }
 c.restore()
}
const nightlife=[
 sample('M0 -12C3 -18 10 -17 12 -11C21 5 -1 22 -19 16Q-23 14 -17 10C-5 4 -10 -4 0 -12Z'),
 sample('M0 -15L14 -19V-10L5 -8V9C5 20 -13 23 -15 15C-18 7 -8 3 0 5Z'),
 sample('M0 -13H19L2 4V15L12 17V19H-12V17L-2 15V4L-19 -13Z'),
 sample('M0 -18L20 -1H15V16H4V5H-4V16H-15V-1H-20Z')
]
function sequence(paths,t,step,change){
 let i=min(paths.length-1,Math.floor(max(0,t)/step)),u=S(step-change,step,t-step*i)
 return shape(paths[i],paths[min(paths.length-1,i+1)],u)
}
function build(t){return S(2.64,3.86,t)}
function blueprint(t,m,B,H){
 if(t>=4.9)return
 const a=m*S(.05,.42,t)*(1-S(3.91,4.9,t)),W=B*.485,Y=min(102,H*.33)
 const blue='#19e3ff',paper='#98fbff'
 c.save();c.globalAlpha=a
 let wash=c.createLinearGradient(0,-Y,0,Y)
 ;[0,.25,.75,1].forEach((v,i)=>wash.addColorStop(v,i===0||i===3?'transparent':'#00569c'))
 let rect=new Path2D();rect.rect(-W,-Y,W*2,Y*2);paint(rect,wash,0,.23*S(0,.72,t))
 function draw(x,y,X,Z,start,dur,weight,alpha,col=blue){
   let f=S(start,start+dur,t)
   if(f>0)line(x,y,x+(X-x)*f,y+(Z-y)*f,col,weight,alpha)
 }
 for(let i=-Math.floor(W/12);i<=W/12;i++){
   let major=i%4===0,q=abs(i*12/W)
   draw(i*12,-Y,i*12,Y,.07+.71*q,.56,major?1:.6,(major?.4:.2)*(1-q**5))
 }
 for(let i=-8;i<=8;i++){
   let y=i*12,x=i%2?W:-W
   draw(x,y,-x,y,.1+abs(i)*.06,.86,i%4===0?1:.6,i%4===0?.34:.2)
 }
 // Construction axes, compass sweeps and witness lines.
 c.save();c.setLineDash([7,3,1,3])
 for(let x of [-49,0,49])draw(x,-Y,x,Y,1+x*.003,.45,1,.67,paper)
 for(let y of [-53,-13,45])draw(-W*.84,y,W*.84,y,.94+y*.004,.86,.95,.56,paper)
 c.restore()
 for(let r of [32,66]){
   let p=new Path2D();p.arc(0,0,r,-PI/2,-PI/2+tau*S(.78+r*.008,2.31,t));paint(p,blue,.9,.64)
 }
 for(let sign of [-1,1]){
   let x=sign*B*.225
   draw(x-34,0,x+34,0,1.05,.5,1,.8)
   draw(x,-35,x,35,1.21,.52,1,.8)
   let p=new Path2D();p.arc(x,0,24,0,tau*S(1.35,2.04,t));paint(p,paper,1,.65)
   draw(0,-53,sign*92,22,1.86,.64,1,.7,paper)
   draw(sign*49,-29,sign*49,60,2.05,.58,1,.74,paper)
   draw(sign*49,-86,sign*49,-56,1.3,.35,1,.8)
   draw(sign*49-4,-71,sign*49+4,-79,1.68,.24,1.6,.95,paper)
   for(let i=0;i<12;i++)draw(sign*(82+i*6),45,sign*(91+i*6),35,1.4+i*.045,.24,.9,.52)
 }
 draw(-64,-75,64,-75,1.15,.63,1,.91,paper)
 draw(-88,-53,-88,45,1.22,.75,1,.91,paper)
 for(let y of [-53,45])draw(-92,y+4,-84,y-4,1.76,.28,1.5,.96,paper)
 draw(-64,45,64,45,2.28,.59,1,.8,paper)
 c.save();c.globalAlpha*=S(1.7,2.04,t);c.font='10px monospace';c.textAlign='center';c.fillStyle=paper
 c.fillText('98 px',0,-80);c.translate(-95,-27);c.rotate(-PI/2);c.fillText('98 px',0,0);c.restore()
 c.restore()
}
// A small prismatic reflection opposite the star. Build the soft spectral
// falloff once, so the moving lens needs only a single composite per frame.
function lensArc(){
 const tile=document.createElement('canvas')
 tile.width=192;tile.height=384
 const g=tile.getContext('2d'),band=g.createRadialGradient(-132,192,202,-132,192,272)
 for(const [at,col] of [[0,'#ca240000'],[.28,'#ff36055a'],[.44,'#ffb000be'],[.55,'#adf734bb'],[.66,'#00ccdd97'],[.8,'#004dff74'],[1,'#5227ff00']])band.addColorStop(at,col)
 g.fillStyle=band;g.fillRect(0,0,192,384)
 const fade=g.createLinearGradient(0,0,0,384)
 for(const [at,a] of [[0,0],[.36,.29],[.51,1],[.63,.53],[.83,0]])fade.addColorStop(at,'rgba(0,0,0,'+a+')')
 g.globalCompositeOperation='destination-in';g.fillStyle=fade;g.fillRect(0,0,192,384)
 return tile
}
let afterzLens
function eclipseFlare(r,light){
 c.save();c.globalCompositeOperation='lighter'
 // Lens ghosts lie on the ray passing through the center of the disk.
 c.save();c.scale(1,.83);c.rotate(.34)
 c.globalAlpha*=.035+.28*light
 afterzLens??=lensArc()
 c.drawImage(afterzLens,(1.43+.14*light)*r,-2.24*r,2.24*r,4.48*r)
 for(const [x,size,color,a] of [[-1.98,.22,'#4434b9',.51],[-1.65,.14,'#f04010',.73],[.19,.083,'#ff7021',.32],[.87,.19,'#ff7044',.33],[1.72,.48,'#b53628',.35],[2.08,.12,'#ff927b',.75],[2.52,.096,'#ff6299',.87]]){
   haze(x*r,0,r*size,color,a)
 }
 dot(1.95*r,0,.45*r,'#ff7a4d',.105,4,1.1)
 c.restore()
 c.translate(-.937*r,-.349*r)
 const intensity=.12+.88*light
 const glow=c.createRadialGradient(0,0,0,0,0,r*(.67+.76*light))
 for(const [s,col] of [[0,'#ffffff'],[.07,'#fff5ae'],[.16,'#ffdd00a8'],[.35,'#ffce004a'],[.58,'#ffbf0024'],[1,'#ffb90000']])glow.addColorStop(s,col)
 dot(0,0,2*r,glow,.52+.45*light)
 // A horizontal anamorphic streak with faint secondary diffraction rays.
 function ray(angle,length,halfWidth,alpha){
   c.save();c.rotate(angle);c.scale(length,halfWidth)
   haze(0,0,1,'#ffdd00',alpha)
   c.restore()
 }
 ray(0,(2.35+1.96*light)*r,4.6,.25+.36*light)
 ray(0,(2.33+1.83*light)*r,1.24,.74+.25*light)
 ray(0,2.36*r,.58,.81)
 for(const [a,size] of [[.29,.8],[.57,1.12],[.83,1.27],[1.13,.84],[1.42,.66],[1.82,1.08],[2.19,.83],[2.54,1.23],[2.91,.61]]){
   const len=r*size*(.62+.68*light)
   ray(a,len,2.1,.155+.15*light)
   ray(a,len,.72,.37+.34*light)
   ray(a+.035,len*.69,.59,.19+.11*light)
 }
 haze(0,0,r*(.24+.29*intensity),'#ffe66b',.97)
 haze(0,0,r*(.15+.24*intensity),'#fff7d8',1)
 dot(0,0,r*(.031+.109*light),'#ffffff',1,7)
 c.restore()
}
function eclipseState(t,m){
 const u=C((t-.1)/2.42),p=.42*u+.58*S(0,1,u)
 const rest=S(2.64,3.54,t)
 return {
   open:S(0,.94,m),r:49+10*p,y:4-9*p,
   dx:.70-.49*p+.058*rest,dy:.61-.415*p+.048*rest,
   light:.055+.945*S(.27,1,p)-.5*rest
 }
}
function eclipse(t,state,tint){
 const {open,r,y,dx,dy,light}=state
 c.save()
 c.translate(0,y*open)
 const size=1+(r/46-1)*open
 c.scale(size,size)
 const disk=open<1?shape(shapes[12],shapes[2],open):new Path2D()
 if(open===1)disk.arc(0,0,46,0,tau)
 paint(disk,tint,1.6,1-open,5)
 if(open>0){
   c.globalAlpha*=open
   // Keep the reference eclipse's track and scale. Only the light flares,
   // leaving the exposed crescent flat Afterz yellow throughout the pass.
   const yellow=colors[2]
   haze(-14,-16,88,yellow,.09+.07*light)
   paint(disk,yellow,0,1,7)
   c.save();c.clip(disk)
   const radius=57-10*open,unit=radius/47
   dot(dx*46*unit,dy*46*unit,radius,'#0a0a0a')
   c.restore()
   c.globalAlpha*=S(.18,.86,open)
   eclipseFlare(46,light)
 }
 c.restore()
 // Keep the first pass clear for the eclipse. Nightlife symbols appear on
 // the night side after the bright peak, then dissolve into the dark disk.
 const a=S(2.77,3.12,t)*(1-S(5.39,5.82,t))*open
 if(!a)return
 const clock=t-2.77,step=.72,gold=colors[2]
 c.save();c.globalAlpha*=a;c.translate(.135*r,y+.12*r)
 c.scale(1.04,1.04)
 paint(sequence(nightlife,clock,step,.25),gold,0,1,6)
 if(clock<step)paint(new Path2D('M3 -11L1 -18L9 -16Q14 -22 17 -21L13 -14L18 -8L11 -9L7 -4Z'),gold,0,1-S(.47,.69,clock))
 if(clock>1.22&&clock<2.16)paint(new Path2D('M4 -5L12 -19H17'),gold,2,S(1.22,1.48,clock)*(1-S(1.91,2.14,clock)))
 c.restore()
}
// Each symbol shares the same two endpoints, two shoulders and center.
// Extra contours grow from those anchors while the main path stays intact.
function samples(d,n=60){
 const path=document.createElementNS('http://www.w3.org/2000/svg','path')
 path.setAttribute('d',d)
 const l=path.getTotalLength()
 return Array.from({length:n+1},(_,i)=>path.getPointAtLength(l*i/n))
}
const rhythm=[
 ['M-86 0H-50','M-50 0H0','M0 0H50','M50 0H86'],
 ['M-86 0H-77C-62 0 -65 -12 -55 -12S-47 0 -35 0','M-35 0C-20 0 -23 15 -16 15C-8 15 -6 -78 0 -78','M0 -78C6 -78 7 30 15 30S23 0 35 0','M35 0C47 0 46 -16 57 -16S66 0 86 0'],
 ['M-86 0H-41','M-41 0C-43 -32 -22 -40 0 -28','M0 -28C22 -40 43 -32 41 0','M41 0H86'],
 ['M-86 0H-43','M-43 0L-4 -35Q-2 -37 0 -37','M0 -37Q2 -37 4 -35L43 0','M43 0H86'],
 ['M-86 0C-43 0 -44 -18 -25 -18','M-25 -18Q-25 -5 0 0','M0 0Q25 5 25 18','M25 18C44 18 43 0 86 0']
].map(parts=>parts.flatMap(d=>samples(d)))
const sprouts=[
 [2,60,'M-41 0C-38 22 -24 47 -11 42Q0 38 11 42C24 47 38 22 41 0'],
 [2,121,'M0 -28Q-1 -49 22 -54Q21 -34 0 -28'],
 [3,60,'M-43 0H-35V36H-11V9H11V36H35V0H43'],
 [4,60,'M-25 -18C-25 -40 15 -42 23 -25'],
 [4,182,'M25 18C25 40 -15 42 -23 25'],
 [4,121,'M0 0V-49'],[4,121,'M0 0V49']
].map(([id,i,d])=>[id,i,samples(d,110)])
// Stay on the final heartbeat. Only the moving highlight and bounce settle.
const beats=[0,1,2,1,3,1,4,1]
function needzTrace(t,span,col,amount){
 let clock=min(8,max(0,t-.07)/.69+.46),slot=min(beats.length-2,Math.floor(clock)),u=clock-slot
 let from=beats[slot],to=beats[slot+1],q=S(.39,1,u)
 let a=rhythm[from],b=rhythm[to],reach=span/2
 let energy=(from===1?1-q:to===1?q:0)
 let peak=1+.075*energy*sin(t*tau/.69+.7)*(1-S(7,8,clock))
 let path=new Path2D(),nodes=[]
 let lag=(clock%1)*.69
 function flank(x){
   if(reduced||clock>=8)return 0
   let distance=(abs(x)-86)/(reach-86)
   return 4.1*ripple(lag,distance)*sin(PI*distance)*S(0,.7,clock)*(1-S(7,8,clock))
 }
 path.moveTo(-reach,0)
 for(let x=-reach;x<-86;x+=1.6)path.lineTo(x,flank(x))
 for(let i=0;i<a.length;i++){
   let x=a[i].x+(b[i].x-a[i].x)*q,y=(a[i].y+(b[i].y-a[i].y)*q)*peak*amount
   nodes.push({x,y});path.lineTo(x,y)
 }
 for(let x=86;x<reach;x+=1.6)path.lineTo(x,flank(x))
 path.lineTo(reach,0)
 for(let [id,index,branch] of sprouts){
   let f=id===from?1-q:id===to?q:0
   if(f<.001)continue
   let origin=nodes[index]
   path.moveTo(origin.x,origin.y)
   for(let pt of branch)path.lineTo(origin.x+(pt.x-branch[0].x)*f,origin.y+(pt.y-branch[0].y)*f*peak*amount)
 }
 c.save();c.globalAlpha*=amount
 let light=c.createLinearGradient(-reach,0,reach,0)
 for(let [pos,alpha] of [[0,0],[.08,.53],[.35,.96],[.5,1],[.65,.96],[.92,.53],[1,0]])light.addColorStop(pos,GEL.rgba([43,255,0],alpha))
 paint(path,light,7*railWeight,.26,17);paint(path,light,(3.8+.7*energy)*railWeight,1,7)
 // The bright pulse follows the live curve, including while the shape changes.
 if(clock<8){
   let travel=(clock+.34)%1,head=travel*(nodes.length-1)
   let p=new Path2D()
   for(let i=max(0,Math.floor(head)-19);i<=head;i++)p.lineTo(nodes[i].x,nodes[i].y)
   paint(p,'#baff93',2.9,sin(travel*PI)**2*.88,8)
   let i=Math.floor(head),v=nodes[i],w=nodes[i+1]||v
   dot(v.x+(w.x-v.x)*(head-i),v.y+(w.y-v.y)*(head-i),4.4,col,sin(travel*PI)**2,10)
 }
 c.restore()
}
// Disturbances ride the two sides of the gel and decay before the next arrival.
function ripple(age,distance){
 if(age<0||age>1.1)return 0
 let z=(distance-age*1.2)/.078
 return exp(-z*z*.68)*cos(z*2.55)*(1-S(.25,1.1,age))
}

// Translate stops on the same spring as the wheel. The two extra stops
// beyond each edge keep the band continuous across Eventz and Hub.
let lastBandPosition, lastMetal
function drawBand(band,position){
 if(!band)return
 const x=round(position*1000)/1000
 if(x===lastBandPosition && lastMetal===colors[10])return
 lastBandPosition=x;lastMetal=colors[10]
 const center=round(x), stops=[]
 for(let i=center-2;i<=center+2;i++){
   const middle=50+74*(i-x)
   stops.push(colors[wrap(i)]+' '+(middle-24).toFixed(2)+'% '+(middle+24).toFixed(2)+'%')
 }
 band.style.setProperty('--rim-gradient','linear-gradient(90deg,'+stops.join(',')+')')
}

// The drawer radius is 26 CSS pixels. Keep both bends fixed to its
// corners while the middle stretches and the world's colors pass through.
function drawCorners(width,position,hub,beat,dim){
 const half=width/2, radius=min(26,half*.25), stroke=3
 for(const side of [-1,1]){
   const rgb=GEL.rgbAt(position+side*2).map((v,i)=>
     (v*(1-hub)+255*hub)*(1-beat)+[43,255,0][i]*beat)
   c.save()
   c.scale(side,1)
   c.lineWidth=stroke
   c.globalAlpha=1-dim*.58
   const start=half*.64, bend=half-radius, edge=half-stroke/2
   const shoulder=c.createLinearGradient(start,0,bend,0)
   shoulder.addColorStop(0,GEL.rgba(rgb,0))
   shoulder.addColorStop(.74,GEL.rgba(rgb,.93))
   shoulder.addColorStop(1,GEL.rgba(rgb,1))
   c.strokeStyle=shoulder
   c.beginPath();c.moveTo(start,0);c.lineTo(bend,0);c.stroke()
   const tail=c.createLinearGradient(0,0,0,62)
   tail.addColorStop(0,GEL.rgba(rgb,1))
   tail.addColorStop(.38,GEL.rgba(rgb,.85))
   tail.addColorStop(1,GEL.rgba(rgb,0))
   c.strokeStyle=tail
   c.beginPath();c.moveTo(bend,0)
   c.arcTo(edge,0,edge,radius,radius-stroke/2)
   c.lineTo(edge,62);c.stroke()
   c.restore()
 }
}

function draw(cv,now,state,moving,sound){
 if(!cv || !cv.clientWidth || !cv.clientHeight)return
 const section=cv.dataset.metal && !cv.closest('[data-tour]') ? cv.dataset.metal : null
 const dt=GEL.clampDt(now-last);last=now
 pop=sound
 w.x=state.disp; w.v=state.vel; goal=state.target
 lag.x=state.lag
 colors[10]=section==='sellz'?'#d3d9df':section==='artitz'?roseGold:glitzGold
 press=reduced?0:state.press
 // A stationary press squashes the loop or print without retracting the mark.
 const target=wrap(round(goal))
 const hold=active && moving && (k===0 || k===11) && k===target &&
   abs(goal-round(goal))<.001 && abs(w.x-goal)<.03 && abs(w.v)<.35 && press>0
 if(holding&&!moving)releaseAt=now
 holding=hold
 if(moving&&!hold){
   active=false
   const speed=Math.tanh(w.v*.19)
   tail=abs(speed)>.42?tail+(speed-tail)*(1-exp(-dt*12)):tail*exp(-dt*1.65)
 }else if(!active||stamp!==state.pulseAt||k!==target){
   if(k!==target)releaseAt=-Infinity
   carry=tail;tail=0;active=true;stamp=state.pulseAt
   k=target;start=now;sounded=0
 }
 let time=max(0,(now-start)/1000),t=reduced?8:time
 if(k===10){
   // The unbound wheel plays the full key, lock and chain. Inside Glitz,
   // a marketplace tab selects the corresponding metal and silhouette.
   if(section){
     const target=section==='sellz'?4.6:section==='artitz'?.84:2.36
     if(reduced)metalTime=target
     else metalTime+=Math.sign(target-metalTime)*min(abs(target-metalTime),dt*4.2)
     t=metalTime
   }else metalTime=min(4.6,t)
 }
amount=reduced?+active:(k===1||k===2)&&active?1-exp(-8*t):rate(amount,+active,k===0?12.6:k===11?6.8:4.2,6.5,dt)
const position=w.x+.28*max(-.38,min(.38,lag.x-w.x))
drawBand(state.band,position)
const m=amount,col=colors[k],tint=colorAt(position,1)
let {ctx,W,H}=GEL.fitCanvas(cv);c=ctx;c.clearRect(0,0,W,H);c.save();c.translate(W/2,H/2);c.lineJoin=c.lineCap='round'
const attached=cv.hasAttribute('data-rim')
if(attached)drawCorners(W,position,k===0?m:0,k===8?m:0,k===2?m:0)
// The ECG has a taller slot. The hanging key needs more room below.
let scale=min(.53,W/540,H/300)
if(k===8)scale+=min(.13,scale*.25)*m
if(k===7)scale-=min(.087,scale*.17)*m
let B=W/scale;c.scale(scale,scale)
let v=min(1,abs(w.v)*.36),j=reduced?0:.15*exp(-5*t)*sin(27*t),pump=reduced?0:(now%1500)/1500
let age=max(0,time)
let bounce=reduced?0:(active?(.13+.07*abs(carry))*sin(age*21)*exp(-4.9*age):0)
if(!reduced&&active&&(k===0||k===11))bounce-=.13*damped((now-releaseAt)/1000,20,5.4)
if(k===8&&!reduced&&active&&t<5.24){
 let local=(t+.2474)%.69
 bounce+=.061*sin(local*24)*exp(-6*local)*S(0,.6,t)*(1-S(4.78,5.24,t))
}
let squish=1+bounce+.055*press
c.scale(squish,1/squish)
j*=.39
let momentum=active?carry*exp(-6*time)*sin(16*time):tail*.14
if(!reduced)c.transform(1,0,-.21*momentum,1,-9*momentum,0)
let dark=k===4?m*[0,.8,.3,.88,.18,.76,.5,1,.65,.9,1][min(10,Math.floor(t/.055))]:0
let dim=k===2?m*.73:dark,hub=k===0?m:0,beat=k===8?m:0
let flip=GEL.gigzFlip(now,start),coin=k===9?m:0
let span=attached?(B-32/scale)/squish:B*(1+.14*dark),speed=max(-.38,min(.38,lag.x-w.x))
const feed=k===0?intake(t,m,span):null,light=feed?.reveal?loopLight(feed,span):null
if(light){
 // Both surfaces sit in front of the same halo.
 const r=feed.radius
 haze(-r*.7,0,r*.94,light.left,.37*feed.reveal)
 haze(r*.7,0,r*.94,light.right,.35*feed.reveal)
}
const lunar=k===2?eclipseState(t,m):null
if(k===7)blueprint(t,m,B,H/scale)
let rig=k===10?chainRig(t):null
const scene=k===11?sceneFlow(t,m,span,dt):null
if(scene)sceneRings(t,m)
let dots=[],grad=c.createLinearGradient(-span/2,0,span/2,0)
grad.addColorStop(0,'transparent')
for(let n=Math.floor(w.x)-3;n<=Math.ceil(w.x)+3;n++){
let d=n-w.x+speed*.28,a=abs(d);if(a>=2.41)continue
let x=GEL.wheelX(d,span)-span/2,central=1-S(0,.98,a),fade=1-S(1.7,2.41,a)
if(scene)x*=1-.164*scene.gather*scene.gain*(1-S(1,2,a))
let r=(7+10*exp(-a*a*.8)+14*central)*fade
let special=[0,0,0,.95,1.28,.75,.96,1.04,0,1.25,0,0,0][k]
r*=1+central*(m*(special-1)+press*.22)
let stretch=1+v*.5+central*j,rx=r*stretch*(1-coin*central*(1-max(.065,abs(flip.c)))),ry=r/(1+.24*v+central*j)
let color=colors[wrap(n)],alpha=fade*(1-dim*(1-central))
if(k===10&&central>.001)color=GEL.rgba(GEL.hexRgb(color).map((v,i)=>v+(metalAt(t)[i]-v)*m*central),alpha)
else if(hub>.01)color=mix(color,'#ffffff',hub)
else color=GEL.rgba(GEL.hexRgb(color),alpha)
grad.addColorStop(C(.5+x/span),color);dots.push({x,rx,ry,central})
}
grad.addColorStop(1,'transparent')
let path=new Path2D(),low=[],edge=[],gap=m*([0,0,0,44,0,45,42,0,0,0,64,0,55][k])
for(let x=-span/2;x<=span/2;x+=1.25){
let a=abs(x)/(span*.225),y=a*a*.95,h=railWeight*(2+3.3*exp(-a*a*.55))*(1-.4*v)*(1-.5*dark)
if(!scene)h+=2.3*exp(-(((a-2*pump)/.16)**2))*(1-pump)+4*exp(-(((a-2.5*t)/.15)**2))*max(0,1-t)
for(let b of dots){
if(b.rx<.1)continue
let u=(x-b.x)/b.rx
if(abs(u)>3.5)continue
let q=b.ry*exp(-u*u*.68),f=b.ry*Math.sqrt(max(0,1-u*u))
h=Math.max(h,f,q+h*(1-exp(-u*u*.65)))
}
if(!scene&&!reduced&&active&&age<1.34){
 let d=abs(x)*2/span
 let wave=ripple(age,d)+.54*ripple(age-.2,d)
 let power=(k===10?.53:1)*S(0,.17,d)
 h*=1+.56*power*wave
 y+=3.8*power*wave
}
if(rig&&rig.chain){
 let arm=rig.arms[+(x>=0)]
 y+=(arm.y-y)*m*rig.chain*(1-S(arm.anchor,arm.anchor+52,abs(x)))
}
if(feed){
 const d=abs(x)-feed.waist
 const hold=feed.clear*(1-S(0,14,d))
 if(feed.surge)h+=6*lightAt(x,feed,span,t)
 y*=1-hold
 h+=(feed.neck*S(-11,0,d)-h)*hold
}
if(lunar){
 const d=abs(x)-lunar.r,seat=lunar.open*(1-S(9,40,d))
 const neck=3.1+13*exp(-max(0,d+3)/6)
 h+=(neck-h)*seat
 y+=(lunar.y*(1-S(-3,18,d))-y)*seat
}
if(k===1){
 // Let the rail curve up to the round head and fall away from the point.
 const d=abs(x),blend=S(.12,.88,m)*(1-S(46,79,d))
 const upper=5+12*exp(-max(0,d-39)/6)
 const lower=5+14*exp(-max(0,d-26)/11)
 y+=((lower-upper)/2-y)*blend
 h+=((upper+lower)/2-h)*blend
}
if(scene){
 const surface=sceneSurface(scene,x,y,h,t,span)
 y=surface[0];h=surface[1]
}
if(attached)y*=1-S(1.36,1.9,a)
h*=1-S(1.96,2.41,a)
if(gap>0)h*=1-m*(1-S(gap-9,gap+4,abs(x)))*(1-(k===10||k===12?0:exp(-((x/32)**4))))
path.lineTo(x,y-h);low.push([x,y+h]);edge.push([x,y-h,h])
}
for(let i=low.length-1;i>=0;i--)path.lineTo(...low[i]);path.closePath()
c.save();c.globalAlpha=1-beat-(lunar?.open||0)*.54
if(k===10&&m>.01&&(active||m>.5)){
 let reveal=active?S(.08,.68,m):S(.5,1,m)
 let [left,right]=rig.arms
 let mask=new Path2D();mask.rect(-span,-180,span*2,360);mask.rect(-left.end*reveal,-90,(left.end+right.end)*reveal,180);c.clip(mask,'evenodd')
}
if(scene){
 const [left,right]=scene.rims.map(r=>r*S(0,.12,scene.pose.reveal))
 const arms=new Path2D()
 arms.rect(-B,-180,B-left,360);arms.rect(right,-180,B-right,360)
 c.clip(arms)
}
if(feed?.clear===1){
 const cut=feed.radius-4
 let mask=new Path2D()
 mask.rect(-B,-180,2*B,360);mask.rect(-cut,-90,cut*2,180)
 c.clip(mask,'evenodd')
}
for(let b of dots)if(b.rx>2&&(!scene||b.central<.5))haze(b.x,0,max(24,b.ry*3.8),colors[wrap(round(w.x+(b.x/span)*4.6))],(.22+.1*b.central)*(1-dim)*(1-hub)*(rig?1-.87*rig.silver*m:1))
c.save()
paint(path,grad,0,.58*(rig?1-rig.silver*m:1),22);paint(path,grad)
if(rig&&rig.silver){
 let metal=c.createLinearGradient(-span/2,0,span/2,0)
 for(let [u,v] of [[0,'#acbfd900'],[.045,'#afc4e283'],[.095,'#ceddf3cd'],[.16,'#f4f8faee'],[.205,'#97abc6'],[.25,'#e8f0f5'],[.33,'#aeb7c4'],[.42,'#e8f0f5']]){
   metal.addColorStop(u,v);metal.addColorStop(1-u,v)
 }
 paint(path,metal,0,rig.silver*m)
}
c.restore()
if(feed?.reveal)paint(path,light.front,0,feed.reveal,10)
c.save();c.clip(path)
let shade=c.createLinearGradient(0,-40,0,40)
;[[0,'#fff3'],[.31,'#fff0'],[.52,'#0000'],[.78,'#08080c82'],[1,'#fff1']].forEach(([p,a])=>shade.addColorStop(p,a))
paint(path,shade,0,1-hub)
if(scene)sceneGlass(scene,edge)
if(coin>.001){
 // All reflected light is clipped to the existing gel perimeter, including the edge-on coin.
 let a=reduced?0:flip.on?flip.ang:8*PI
 let gloss=c.createLinearGradient(-6,-38,6,38)
 for(let [stop,alpha] of [[0,.87],[.13,.53],[.29,.04],[.61,0],[.81,.38],[1,.92]])
  gloss.addColorStop(stop,GEL.rgba([123,0,255],alpha))
 paint(path,gloss,0,.92*coin)
 let phase=reduced?.46:(t/2.45)%1
 let x0=span*(phase*1.38-.69),sweep=c.createLinearGradient(x0-80,-28,x0+80,28)
 for(let [pos,alpha] of [[0,0],[.24,.15],[.45,.78],[.52,.95],[.6,.24],[1,0]])
   sweep.addColorStop(pos,GEL.rgba([123,0,255],alpha))
 paint(path,sweep,0,.84*coin)
 let ribbon=new Path2D()
 for(let [x,y,h] of edge){
   let offset=.36+.14*sin(x*.024-a*.5)
   ribbon.lineTo(x,y+h*offset)
 }
 let band=c.createLinearGradient(-span*.46,0,span*.46,0)
 for(let [pos,alpha] of [[0,0],[.27,.54],[.5,1],[.73,.54],[1,0]])
   band.addColorStop(pos,GEL.rgba([123,0,255],alpha))
 paint(ribbon,band,3.1,coin,5)
 paint(ribbon,'#d7b4ff',.86,.51*coin)
}
let rim=new Path2D();let lit=false;for(let [x,y,h] of edge){if(h<8){lit=false;continue}if(!lit)rim.moveTo(x,y+3+.055*h);else rim.lineTo(x,y+3+.055*h);lit=true}
paint(rim,'#ffffff',1.6,.32*(1-hub)*(1-dim*.65))
c.restore();c.restore()
if(active&&!reduced&&age<1.13&&![0,1,2,8,11].includes(k)){
 for(let i=0;i<2;i++){
   let p=C((age-.18*i)/.93)
   if(p>0&&p<1){
     let ring=new Path2D()
     ring.ellipse(0,0,29+80*(1-(1-p)**2),25+46*(1-(1-p)**2),0,0,tau)
     paint(ring,col,1.7-.9*p,(k===10?.16:.37)*sin(PI*Math.sqrt(p))*(1-.33*i),6)
   }
 }
}
if(beat>.001)needzTrace(t,span,col,beat)
if(feed){
 if(feed.clear<1)paint(new Path2D(capsule),tint,1.6,1-feed.clear)
 hubLoop(feed,light)
}else if(k===1){
 waypoint(t,m,tint)
}else if(lunar){
 eclipse(t,lunar,tint)
}else{
 c.save();if(k===11)c.scale(1+j+.22*v,1-j-.10*v);else c.scale(1+j+v*.29+press*.14,1-j+.11*press)
 if(k===11) pawPrint(t,m,GEL.rgbAt(w.x+.28*speed),scene.pose)
 else{
   const target=k===12?ticket:shapes[k===7?0:k]
   const p=shape(shapes[12],target,k===7?build(t)*m:m)
   const opacity=1-([4,8,10].includes(k)?1:k===9?.9:0)*m
   paint(p,tint,(1.6+m*2.4)*railWeight,opacity,11)
   if(k===12)paint(perforation,tint,3.6,S(.55,1,m))
 }
 c.restore()
}
if(m>.001){c.save();c.globalAlpha=m;signature(k,t,m,col,span,flip,w.v,rig,time);c.restore()}
c.restore()
}
// The key bow becomes the shackle, then the central chain link.
const bow=sample('M-34 -22A22 22 0 1 1 -34 22A22 22 0 1 1 -34 -22Z')
const shackle=sample('M0 -44Q21 -44 21 -21V3H-21V-21Q-21 -44 0 -44Z')
const linkShape=sample('M0 -13H15A13 13 0 0 1 15 13H-15A13 13 0 0 1 -15 -13Z')
const bit=sample('M21 -4H56V14H46V5H38V12H30V4H-14V-4Z')
const lockBody=sample('M0 -9H26Q32 -9 32 -3V34Q32 40 26 40H-26Q-32 40 -32 34V-3Q-32 -9 -26 -9Z')
const linkCore=sample('M0 -4H16Q22 -4 22 0Q22 4 16 4H-16Q-22 4 -22 0Q-22 -4 -16 -4Z')
const roseRGB=GEL.hexRgb(roseGold)
function metalAt(t){
 let a=S(1.19,2.06,t),b=S(2.73,3.62,t)
 return roseRGB.map((v,i)=>(1-b)*(v+([255,196,48][i]-v)*a)+[215,228,242][i]*b)
}
// Local hinge offsets keep neighboring links seated through the pull.
function chainRig(t){
 const lock=S(1.19,2.06,t),chain=S(2.73,3.62,t),extend=S(3.19,4.37,t)
 const ring=(at,w,d)=>{let u=max(0,t-at);return reduced?0:sin(w*u)*exp(-d*u)}
 const sway=(w,p)=>reduced?0:extend*sin(t*w+p)
 const center={x:0,y:12*extend+7*ring(3.62,10,2.8)+5*ring(4.25,12,3.4)+1.4*sway(3,0),
   angle:.16*ring(3.57,12,3)+.035*sway(2.3,1),f:1}
 const arms=[-1,1].map(side=>{
   let prev=center,links=[],end=53-23*lock-4*chain,y=center.y
   for(let i=1;i<=2;i++){
     let at=(i===1?3.19:3.61)+(side>0?.055:0)
     let f=S(at,at+(i===1?.77:.71),t)
     let kick=ring(at+.26,11+i,3.4),pull=ring(at+.69,14,4)
     let angle=side*(-(i===1?.085:.175)*extend+.42*kick-.23*pull+.034*sway(2.7,i+side))
     let x=prev.x+side*21.5*(prev.f*cos(prev.angle)+f*cos(angle))
     let cy=prev.y+side*21.5*(prev.f*sin(prev.angle)+f*sin(angle))
     let roll=(i===1?.52:.97)+.15*kick+.05*sway(3.1,side+i)
     prev={x,y:cy,angle,f,roll};links.push(prev)
     let tip=x*side+26*f*cos(angle)
     if(tip>end){end=tip;y=cy+26*side*f*sin(angle)}
   }
   return {side,links,end,y,anchor:max(67,end+6)}
 })
 return {center,arms,chain,lock,silver:S(2.8,3.88,t)}
}
const chainLoop=shape(linkShape,linkShape,0)
const bridge=new Path2D('M-25 -6Q-22 -13 -15 -13H15Q22 -13 25 -6')
function glitz(t,m,B,star,rig){
 const {center,arms,chain,lock}=rig
 let rgb=metalAt(t),base=GEL.rgba(rgb,1),gold=lock*(1-chain)
 let sheen=c.createLinearGradient(-10,-32,10,39)
 for(let [pos,light] of [[0,.54],[.18,-.23],[.38,.73],[.53,0],[.78,-.36],[1,.46]]){
  sheen.addColorStop(pos,GEL.rgba(rgb.map(v=>light<0?v*(1+light):v+(255-v)*light),1))
 }
 function rim(p){
   paint(p,base,9,.56,12);paint(p,sheen,8);paint(p,'#f6f1e6',1.1,.53)
 }
 if(chain===1){
   sheen=c.createLinearGradient(0,-18,0,18)
   for(let [u,v] of [[0,'#75859c'],[.14,'#ffffff'],[.27,'#a1b5cf'],[.48,'#55637c'],[.7,'#f4f8fa'],[.93,'#a5b8d0'],[1,'#687891']])sheen.addColorStop(u,v)
 }
 function drawLink(l,front){
   if(!l.f)return
   c.save();c.translate(l.x,l.y);c.rotate(l.angle);c.scale(l.f,l.f*l.roll)
   if(front){paint(bridge,'#526376',10);paint(bridge,sheen,8);paint(bridge,'#fff',1,.8)}
   else rim(chainLoop)
   c.restore()
 }
 for(let {side,links,end,y,anchor} of arms){
   line(side*anchor,y,side*end,y,base,4.2*railWeight)
   drawLink(links[0],false);drawLink(links[1],false)
 }
 c.save();c.translate(center.x,center.y);c.rotate(center.angle)
 let loop=lock<1?shape(bow,shackle,lock):shape(shackle,linkShape,chain)
 rim(loop)
 if(chain<1){
  let body=lock<1?shape(bit,lockBody,lock):shape(lockBody,linkCore,chain)
  paint(body,sheen,0,1,8)
  if(gold>.01){
   c.save();c.translate(0,14);c.scale(gold,gold)
   dot(0,-4,6.5,'#2d1b06');paint(new Path2D('M-2 -3H2L5 12H-5Z'),'#2d1b06');c.restore()
  }
 }
 c.restore()
 for(let arm of arms)drawLink(arm.links[0],true)
 const outer=arms[1].links[1]
 for(let i=0;i<3;i++){
  let u=C((t-[.26,1.84,3.65][i])/.85)
  if(u>0&&u<1)star([-40,24,outer.x+5][i],[-22,-8,outer.y-13*outer.f][i],11*sin(PI*u),'#ffffff')
 }
}

function signature(k,t,m,col,B,flip,vel,rig,time){
let ink='#070708',cyan='#00ffff',white='#ffffff'
function star(x,y,r,color){c.save();c.translate(x,y);c.scale(r,r);paint(new Path2D('M0 -1Q0 0 1 0Q0 0 0 1Q0 0 -1 0Q0 0 0 -1'),color,0,1,9);c.restore()}
if(k===3){
for(let i=0;i<32;i++){c.rotate(tau/32);line(0,-45,0,i%4?-41:-37,col,i%4?1.2:2.5)}
c.rotate(-2.45*exp(-2.3*t)*cos(7*t)*m)
paint(new Path2D('M0 -35L9 3L0 35L-9 3Z'),ink);paint(new Path2D('M0 -31L6 1L-6 1Z'),col);dot(0,1,3,ink)}
if(k===4){
let f=1-exp(-4.75*t)*(cos(9.87*t)+.48*sin(9.87*t))
for(let s of [-1,1]){c.save();c.scale(s,1);c.translate(18,-17);c.scale(1,max(.01,f*m));paint(new Path2D('M-11 -10Q17 -13 24 -40Q30 -8 13 5Z'),col,0,1,10);c.restore()}
// The expression opens in the red center as the horns spring out.
c.save()
const reveal=S(.07,.44,t)*m
c.scale(.72+.28*reveal,.2+.8*reveal)
c.globalAlpha*=reveal
const eye=new Path2D('M-23 -15 Q-17 -11 -5 -7 C-7 1 -21 1 -23 -15Z')
for(const side of [-1,1]){
 c.save();c.scale(side,1);paint(eye,'#160003');c.restore()
}
const grin=new Path2D('M-20 6 Q-3 19 21 3 C14 24 -9 28 -20 6Z')
paint(grin,'#160003')
paint(new Path2D('M-14 9L-9 11L-10 16Z M10 9L15 7L13 14Z'),col)
c.restore()
if(t<5.2)for(let i=0;i<26;i++){let u=C((t-i%5*.12)/4.68),h=57+65*sin(i*77)**2,x=B*((i+.5)/26-.5)
if(u<=0||u>=1)continue
let smoke=mix('#ff5533','#bbbbbb',S(0,.62,t))
for(let n=0;n<9;n++)haze(x+sin(n*.52+i+t*3)*10,-h*(u*.8+n*.06)-(abs(x)<45?34:0),17+n,smoke,.087*sin(u*PI)*(1-n/11))}
}
if(k===5)line(32,32,32+30*m,32+30*m,col,8)
if(k===6){
c.save();c.translate(0,-4);let b=max(0,t-1.9),j=.21*sin(25*b)*exp(-4.4*b);c.scale(1+j,1-j);c.rotate(-tau*2*(1-C(t/1.9))**3)
dot(0,0,31,ink);dot(0,0,13,white);dot(0,0,5,ink)
for(let i=0;i<24;i++){c.rotate(tau/24);line(0,22,0,28,i%2?white:cyan,3)}
c.restore()
for(let i=0;i<34;i++){let u=C((t-min(1.9,i*.079))/.97),s=i%2?1:-1,h=[cyan,white,cyan,white,'#ff8edf'][i%5]
if(u>0&&u<1){let x=s*(24+u*(50+i*3)),y=14-75*u*sin(i*34);dot(x,y,4*(1-u),h,1-u);haze(x,y,7+u*36,h,sin(u*PI)*.36)}}
}
if(k===7){
dot(0,-6,8,ink);paint(new Path2D('M-3 -6H3L7 15H-7Z'),ink)
let f=S(0,.85,t)*m
let rise=build(t)*m
c.translate(47+1*rise,15+28*rise)
let len=f*(1-rise*.29)
c.scale(len,len);c.rotate(1.25*exp(-1.15*t)*cos(t*6)+vel*.08)
let g=c.createLinearGradient(0,0,0,62);g.addColorStop(0,cyan);g.addColorStop(1,white)
dot(0,9,10,g,1,4,3);c.translate(0,19);c.rotate(.85*sin(8*t)*exp(-t)+vel*.06)
dot(0,8,8,g,1,3,4);line(0,16,0,46,g,5);line(0,44,9,44,g,5);line(0,35,6,35,g,4)
}
if(k===9&&flip.on){
c.scale(max(.01,abs(flip.c)),1);c.globalAlpha*=flip.vis
let paths=['','','M-12 -5V-13A8 8 0 0 1 4 -13V-5A8 8 0 0 1 -12 -5ZM-17 -6Q-17 12 -4 9Q9 9 9 -6M-4 10V19M-11 19H4','M-19 -14L-10 -18Q-3 3 15 6L21 13H5L-12 -4L-14 14H-17Z','M-22 0Q-6 -13 0 -7Q6 -13 22 0Q0 23 -22 0ZM-22 0H22','M0 -10C-24 -22 -24 9 0 18C24 9 24 -22 0 -10Q0 -20 12 -21Q10 -12 0 -10Z','','M-19 -11H-9L-6 -16H6L9 -11H19V14H-19ZM8 1A8 8 0 1 1 -8 1A8 8 0 1 1 8 1']
if(flip.face===1){dot(0,0,18,ink,1,0,3);dot(0,0,7,ink)}
else if(flip.face===6){c.scale(23/12,23/12);c.translate(-12,-12);paint(musicNote,ink,2)}
else if(paths[flip.face]){if(flip.face===2)c.rotate(.38);paint(new Path2D(paths[flip.face]),ink,3)}
}
if(k===10)glitz(t,m,B,star,rig)

if(k===10&&time<1.25&&!reduced)for(let i=0;i<14;i++)star(sin(i*33)*B*.36,cos(i*7)*61,12*sin(PI*C((time-i*.04)/.73)),i%2?white:col)
}
return draw
}

