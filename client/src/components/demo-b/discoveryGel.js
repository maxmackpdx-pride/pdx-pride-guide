// Demo B canvas artwork from zaylist-2 938822f2. Each mounted wheel owns its own state.
export function createDiscoveryGel(still) {
// Match the Artitz accent. The guest tour has no selected marketplace tab.
const roseGold = '#e5b5a5'
const railWeight = 1.18
const GEL = (function(){
  var reduced = still;
  var clamp01 = function(v){ return v<0?0:v>1?1:v; };
  var smooth = function(a,b,x){ var t = clamp01((x-a)/(b-a)); return t*t*(3-2*t); };
  var TIMING = {
    jelloMs:900, jelloDecay:5.0, jelloFreq:27, jelloAmp:0.15,
    settleEchoMs:900, landingPulseMs:750, wakeMs:850, pumpMs:1500,
    wheelSpringK:135, wheelSpringDamp:10.8, dotSpringK:95, dotSpringDamp:9.6,
    pressInRate:11, pressOutRate:5.5, morphInRate:4.2, morphOutRate:6.5,
    ekgInRate:7.5, ekgOutRate:3.0, ekgBeatMs:1150
  };
  var WHEEL_HEX  = ['#ffffff','#ffffff','#ffdd00','#ff7b00','#ff0000','#ff1fa0','#ff7b00','#00ffff','#2bff00','#d4ff00',roseGold,'#0066ff','#00ffff'];
  var WHEEL_KEYS = ['hub','placez','afterz','outzide','zaydark','mizzed','ridez','houz','needz','gigz','glitz','scenez','eventz'];
  var NW = 13;
  function hexRgb(hex){ var n = parseInt(hex.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
  function wheelRgb(key){ return hexRgb(WHEEL_HEX[WHEEL_KEYS.indexOf(key)]); }
  function wrapProg(p){ var w = p%NW; return w<0 ? w+NW : w; }
  function wrapIdx(i){ var w = i%NW; return w<0 ? w+NW : w; }
  function circDelta(d){ var w = wrapProg(d); return w>NW/2 ? w-NW : w; }
  /* gel.ts rgbAt: circular lerp between adjacent wheel colours, wrapping. */
  function rgbAt(p){
    var wp = wrapProg(p), i = Math.floor(wp);
    if (i > NW-1) i = NW-1;
    var f = clamp01(wp - i);
    var ca = hexRgb(WHEEL_HEX[i]), cb = hexRgb(WHEEL_HEX[wrapIdx(i+1)]);
    return [ca[0]+(cb[0]-ca[0])*f, ca[1]+(cb[1]-ca[1])*f, ca[2]+(cb[2]-ca[2])*f];
  }
  function rgba(c,a){ return 'rgba('+Math.round(c[0])+','+Math.round(c[1])+','+Math.round(c[2])+','+a+')'; }
  function colorAt(p,a){ return rgba(rgbAt(p),a); }
  function wheelFrac(a){ return 0.475*a - 0.025*a*a; }
  function wheelX(d,W){ var s = d<0?-1:1, a = Math.abs(d); return W/2 + s*(W/2)*wheelFrac(a); }
  function wheelInv(x,W){
    var o = (x - W/2)/(W/2); if (o===0) return 0;
    var s = o<0?-1:1, ao = Math.abs(o), disc = 0.225625 - 0.1*ao;
    if (disc<0) disc = 0;
    return s * ((0.475 - Math.sqrt(disc)) / 0.05);
  }
  function roundness(ad){ var r = 1 - Math.pow(Math.min(1, ad/2.6), 1.5); return r<0?0:r; }
  /* gel.ts bloomBlur: base 8, centre x1.10, smoothstep taper to none at 0.91. */
  function bloomBlur(pos, isCentre, base){
    base = base || 8;
    var taper = 1 - smooth(0, 0.91, Math.min(1,pos));
    if (taper <= 0) return 0;
    return base * taper * (isCentre ? 1.1 : 1);
  }
  /* gel.ts jello, verbatim: 900ms, decay 5, freq 27, amp 0.15.
     ampScale is this page's variant knob (half-amp jello, reduced-amp
     form wobble) — the build's own calls pass 1. */
  function jello(now, pulseAt, ad, ampScale){
    if (reduced || !pulseAt) return null;
    var t = (now - pulseAt)/1000;
    if (t<0 || t>TIMING.jelloMs/1000) return null;
    var amp = Math.exp(-t*TIMING.jelloDecay) * TIMING.jelloAmp * (1 - 0.45*Math.min(1, ad/2)) * (ampScale||1);
    if (amp < 0.004) return null;
    var w = Math.sin(t*TIMING.jelloFreq) * amp;
    return { sx: 1+w, sy: 1-w*0.9 };
  }
  /* gel.ts pinchPath, verbatim: droplets are pinched lenses, never circles. */
  function pinchPath(ctx, cx, cy, rx, ry, pinch, tailSide, tailAmt){
    var pL = pinch, pR = pinch;
    if (tailAmt > 0){
      if (tailSide > 0){ pR += tailAmt; pL -= tailAmt*0.55; }
      else if (tailSide < 0){ pL += tailAmt; pR -= tailAmt*0.55; }
    }
    pL = Math.max(0, Math.min(0.92, pL));
    pR = Math.max(0, Math.min(0.92, pR));
    var k = 0.5523;
    ctx.beginPath();
    ctx.moveTo(cx-rx, cy);
    ctx.bezierCurveTo(cx-rx+rx*0.34*pL, cy-ry*(k-0.4*pL), cx-rx*k*(1-0.16*pL), cy-ry, cx, cy-ry);
    ctx.bezierCurveTo(cx+rx*k*(1-0.16*pR), cy-ry, cx+rx-rx*0.34*pR, cy-ry*(k-0.4*pR), cx+rx, cy);
    ctx.bezierCurveTo(cx+rx-rx*0.34*pR, cy+ry*(k-0.4*pR), cx+rx*k*(1-0.16*pR), cy+ry, cx, cy+ry);
    ctx.bezierCurveTo(cx-rx*k*(1-0.16*pL), cy+ry, cx-rx+rx*0.34*pL, cy+ry*(k-0.4*pL), cx-rx, cy);
    ctx.closePath();
  }
  /* gel.ts blendHalo, verbatim: radial fringe 0.34 core -> 0.16 at 0.78 -> 0. */
  function blendHalo(ctx, cx, cy, rx, ry, pinch, tailSide, tailAmt, rgb, alpha){
    pinchPath(ctx, cx, cy, rx*1.24, ry*1.24, pinch, tailSide, tailAmt);
    var gr = Math.max(rx,ry)*1.24; if (gr<1) gr = 1;
    var g = ctx.createRadialGradient(cx, cy, gr*0.45, cx, cy, gr);
    g.addColorStop(0, rgba(rgb, 0.34*alpha));
    g.addColorStop(0.78, rgba(rgb, 0.16*alpha));
    g.addColorStop(1, rgba(rgb, 0));
    ctx.fillStyle = g; ctx.fill();
  }
  /* gel.ts qrs, verbatim: P bump, Q dip, R spike, S dip, T bump. */
  function qrs(s){
    var g = function(c,w){ var d = (s-c)/w; return Math.exp(-d*d); };
    return 0.16*g(-0.52,0.17) - 0.20*g(-0.13,0.075) + g(0,0.085) - 0.30*g(0.14,0.085) + 0.24*g(0.52,0.19);
  }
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
  function spring(st, target, k, damp, dt){
    var acc = (target - st.x)*k - st.v*damp;
    st.v += acc*dt; st.x += st.v*dt;
  }
  function springC(st, target, k, damp, dt){
    var acc = circDelta(target - st.x)*k - st.v*damp;
    st.v += acc*dt; st.x += st.v*dt;
  }
  /* The build's rate easings: exponential approach, asymmetric in/out
     (morph 4.2 in / 6.5 out, press 11 in / 5.5 out, EKG 7.5 / 3.0). */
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
  return { reduced, smooth, clamp01, wrapIdx, circDelta, WHEEL_HEX, colorAt, rate, spring, clampDt, rgba, hexRgb, fitCanvas, wheelX, rgbAt, gigzFlip };
})();
const {smooth:S,clamp01:C,wrapIdx:wrap,circDelta:delta,WHEEL_HEX:colors,colorAt,rate,spring,reduced}=GEL
const {min,max,abs,round,cos,sin,exp,PI}=Math,tau=2*PI
const icons=['M3 10L12 3L21 10V21H3Z','M12 22Q4 14 4 9A8 8 0 1 1 20 9Q20 14 12 22ZM15 9A3 3 0 1 1 9 9A3 3 0 1 1 15 9','M20 16A9.5 9.5 0 1 1 10 3Q7 16 20 16Z','M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M16 7L13 13L8 17L11 11Z','M3 3Q6 8 9 7Q12 6 15 7Q18 8 21 3Q22 8 19 11A7.5 7.5 0 1 1 5 11Q2 8 3 3M8 13L10 14M16 13L14 14','M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10M15 15L22 22','M3 16V11L6 5H18L21 11V17H3ZM3 11H21M6 14H8M16 14H18M5 18V20M19 18V20','M14 9A6 6 0 1 1 8 3A6 6 0 0 1 14 9M13 13L21 21M17 17L20 14M20 20L22 18','M1 12H7L10 3L14 21L17 12H23','M9 17V6L20 3V15M9 17A3.5 3 0 1 1 2 17A3.5 3 0 1 1 9 17M20 15A3.5 3 0 1 1 13 15A3.5 3 0 1 1 20 15','M10 3Q10 12 2 13Q10 14 10 22Q11 14 18 13Q11 12 10 3ZM19 2V8M16 5H22','M12 21C-9 8 8 -2 12 7C16 -2 33 8 12 21Z']
icons[11]='M12 12C8 7 1 15 6 19L12 22L18 19C23 15 16 7 12 12ZM4 8a1.7 2.4 0 1 1-.01 0M9 2a1.7 2.6 0 1 1-.01 0M15 2a1.7 2.6 0 1 1-.01 0M20 8a1.7 2.4 0 1 1-.01 0'

let w={x:0,v:0},lag={x:0},goal=0,k=12,start=0,last=0,active=false,amount=0,press=0,tail=0,carry=0,stamp=-1
let pop,metalTime=0
const capsule='M0 -18H39A18 18 0 0 1 39 18H-39A18 18 0 0 1 -39 -18Z',house='M0 -53L49 -13V39Q49 45 43 45H-43Q-49 45 -49 39V-13Z',pin='M0 -52C66 -52 57 11 0 58C-57 11 -66 -52 0 -52Z',heart='M0 -26C28 -67 93 -18 0 50C-93 -18 -28 -67 0 -26Z',circle='M0 -46A46 46 0 1 1 0 46A46 46 0 1 1 0 -46',moon='M0 -51C-11 -9 14 17 50 13C30 76 -55 54 -51 -4Q-48 -46 0 -51Z'
function sample(d){let p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);let L=p.getTotalLength();return Array.from({length:180},(_,i)=>p.getPointAtLength(L*i/180))}
const shapes=[house,pin,moon,circle,capsule,circle,pin,capsule,capsule,capsule,capsule,heart,capsule].map(sample)
// One uninterrupted contour for the selector and all three echoes.
const pawPad='M0 -27C4 -61 35 -54 26 -20C52 -50 68 -4 40 7C32 11 42 30 25 39C16 44 7 38 0 38C-7 38 -16 44 -25 39C-42 30 -32 11 -40 7C-68 -4 -52 -50 -26 -20C-35 -54 -4 -61 0 -27Z'
const pad=sample(pawPad)
let c
function shape(a,b,m){let p=new Path2D();a.forEach(({x,y},i)=>p.lineTo(x+(b[i].x-x)*m,y+(b[i].y-y)*m));p.closePath();return p}
function paint(p,col,l=0,alpha=1,blur=0){c.save();c.globalAlpha*=C(alpha);c.shadowColor=typeof col==='string'?col:colors[k];c.shadowBlur=blur;c.lineWidth=l||1;c.strokeStyle=c.fillStyle=col;l?c.stroke(p):c.fill(p);c.restore()}
function dot(x,y,r,col,a=1,b=0,l=0){let p=new Path2D();p.arc(x,y,max(.01,r),0,tau);paint(p,col,l,a,b)}
function line(x,y,X,Y,col,l=2,a=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,col,l,a)}
function haze(x,y,r,col,a){let g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,col);g.addColorStop(1,'transparent');dot(x,y,r,g,a)}
const mix=(a,b,t)=>GEL.rgba(GEL.hexRgb(a).map((v,i)=>v+(GEL.hexRgb(b)[i]-v)*t),1)
// Colors move along the gel itself. The two inlets share one clock.
const spectrum=['#ff365e','#ff9117','#ffeb34','#49ff75','#00dfff','#5560ff','#d651ff','#ff365e']
const swallows=[1.08,1.83,2.41,2.85,3.18,3.41]
let sounded=0
function intake(t,m,B){
 let growth=0,pulse=0,flow=0,tracks=[]
 for(let i=0;i<swallows.length;i++){
   let end=swallows[i],begin=i?swallows[i-1]-.16:.12
   let u=C((t-begin)/(end-begin)),age=t-end
   let f=u*(.38+.62*u)
   flow+=f
   growth+=S(-.09,.085,age)
   if(age>=0&&age<.42)pulse+=sin(age*17)*exp(-8*age)
   if(active&&age>=0&&i>=sounded&&!reduced){pop(270*2**(i/6),.088,.04);sounded=i+1}
   if(u>0&&age<.24)tracks.push({head:(1-f)*1.34-.18,weight:S(0,.19,u)*(1-S(-.015,.21,age))})
 }
 let size=1+m*((.70+.088*growth+.139*pulse)*(1-S(3.55,4.04,t))+S(3.55,4.04,t)-1)
 let strength=m*S(.12,.62,t)*(1-S(3.48,3.99,t))
 return {size,strength,flow,tracks,pulse}
}
function lightAt(x,h,B){
 let u=(abs(x)-48*h.size)/(B/2-48*h.size)
 let amp=0
 for(let tr of h.tracks){
   let d=u-tr.head
   amp+=tr.weight*S(-.13,.08,d)*(1-S(.08,.86,d))
 }
 return min(1,amp)
}
function spectrumBeam(B,h){
 let g=c.createLinearGradient(-B/2,0,B/2,0)
 for(let i=0;i<=120;i++){
   let x=(i/120-.5)*B,u=abs(x)/B*2
   let phase=((u*1.06+h.flow*.77)%1)*7,ix=Math.floor(phase)
   let a=h.strength*(.16+.84*lightAt(x,h,B))*(1-S(.79,1,u))
   let rgb=GEL.hexRgb(spectrum[ix]).map((val,j)=>val+(GEL.hexRgb(spectrum[ix+1])[j]-val)*(phase-ix))
   g.addColorStop(i/120,GEL.rgba(rgb,a))
 }
 return g
}
const apple=sample('M0 -31C51 -57 50 15 25 38Q15 47 0 40Q-17 47 -25 38C-50 15 -51 -57 0 -31Z')
const scissors=sample('M0 -10L27 -46Q34 -42 29 -32L8 0L17 12A17 17 0 1 1 7 19L0 8L-7 19A17 17 0 1 1 -17 12L-8 0L-29 -32Q-34 -42 -27 -46Z')
const waypoints=[shapes[11],apple,shapes[0],scissors,shapes[3]]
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
 const blue='#38deff',paper='#98fbff'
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
function spotlight(t,m,B,height){
 let power=S(.14,.48,t)*(1-S(4.79,5.27,t))*m
 if(!power)return
 let lock=S(2.74,3.78,t),x=B*.34*cos(4.18*t+.7)*(1-lock),r=36+39*lock
 let top=-height/2-4,base=height/2,slope=x/-top
 c.save();c.globalCompositeOperation='lighter'
 for(let i=0;i<9;i++){
   let width=r*(.34+i*.112),foot=width*(1+base/-top),p=new Path2D()
   p.moveTo(-7,top);p.lineTo(7,top);p.lineTo(slope*(base-top)+foot,base);p.lineTo(slope*(base-top)-foot,base);p.closePath()
   let g=c.createLinearGradient(0,top,0,base)
   g.addColorStop(0,'#fffeb6');g.addColorStop(.28,'#ffe900');g.addColorStop(.54,'#ffdc00');g.addColorStop(.88,'#ffbc0000')
   paint(p,g,0,power*(.031+.056*lock))
 }
 haze(x,0,r*1.9,'#ffdd00',power*(.28+.48*lock))
 c.restore()
}
function eclipse(t,m,col){
 let open=S(.31,1.63,t),r=54,dx=21*open,dy=-15*open
 c.save();c.scale(.8+.2*m,.8+.2*m)
 haze(0,0,102,col,.38)
 dot(0,0,r,col,1,17)
 c.save();let mask=new Path2D();mask.arc(0,0,r,0,tau);c.clip(mask)
 dot(dx,dy,52,'#100e08')
 let a=S(.57,1.06,t)
 c.translate(10,-6);c.scale(.88+.15*a,.88+.15*a)
 let time=max(0,t-.88)
 paint(sequence(nightlife,time,.95,.31),col,0,a,5)
 if(time<.95)paint(new Path2D('M3 -11L1 -18L9 -16Q14 -22 17 -21L13 -14L18 -8L11 -9L7 -4Z'),col,0,a*(1-S(.62,.89,time)))
 if(time>1.65&&time<2.85)paint(new Path2D('M4 -5L12 -19H17'),col,2,S(1.65,1.97,time)*(1-S(2.53,2.8,time)))
 c.restore()
 let flare=sin(PI*S(.18,1.58,t))**2
 if(flare>.001){
   let ang=2.4+open*1.23
   c.translate(cos(ang)*r,sin(ang)*r)
   haze(0,0,33,'#fff8bb',flare);c.scale(1,.055);haze(0,0,96,'#ffffeb',flare*.87)
 }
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

function draw(cv,now,state,moving,sound){
 if(!cv || !cv.clientWidth)return
 const tour = cv.dataset.metal && cv.closest('[data-tour]')
 const section = tour ? "artitz" : cv.dataset.metal || "artitz"
 const metal = section === "sellz" ? "#d3d9df" : section === "artitz" ? roseGold : "#d4af37"
 const dt=GEL.clampDt(now-last);last=now
 const width=()=>cv.clientWidth
 pop=sound
 w.x=state.disp; w.v=state.vel; goal=state.target
 lag.x=state.lag
 colors[10]=metal
 press=state.press
 if(moving){
   active=false
   const speed=Math.tanh(w.v*.19)
   tail=abs(speed)>.42?tail+(speed-tail)*(1-exp(-dt*12)):tail*exp(-dt*1.65)
 }else if(!active||stamp!==state.pulseAt){
   carry=tail;tail=0;active=true;stamp=state.pulseAt
   k=wrap(round(goal));start=now;sounded=0
 }
 let time=max(0,(now-start)/1000),t=reduced?8:time*(k===0?3:1)
 if(k===10){
   let target=section==='sellz'?4.6:section==='artitz'?.84:2.36
   if(reduced||tour||time<.06)metalTime=target
   metalTime+=Math.sign(target-metalTime)*min(abs(target-metalTime),dt*4.2)
   t=metalTime
 }
 amount=reduced?+active:rate(amount,+active,k===0?12.6:4.2,6.5,dt)
 const m=amount,col=colors[k],tint=colorAt(w.x+.28*max(-.38,min(.38,lag.x-w.x)),1)
let {ctx,W,H}=GEL.fitCanvas(cv);c=ctx;c.clearRect(0,0,W,H);c.save();c.translate(W/2,H/2);c.lineJoin=c.lineCap='round'

let scale=min(.53,width()/540,H/300)
if(k===8)scale+=.13*m
if(k===7)scale-=.087*m
let B=width()/scale;c.scale(scale,scale)
let v=min(1,abs(w.v)*.36),j=reduced?0:.15*exp(-5*t)*sin(27*t),pump=reduced?0:(now%1500)/1500
let age=max(0,time)
let bounce=reduced?0:(active?(.13+.07*abs(carry))*sin(age*21)*exp(-4.9*age):0)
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
let dim=k===2?m*.91:dark,hub=k===0?m:0,beat=k===8?m:0
let flip=GEL.gigzFlip(now,start),coin=k===9?m:0
let span=B*(1+.14*dark),speed=max(-.38,min(.38,lag.x-w.x))
let feed=k===0?intake(t,m,span):null
if(k===2)spotlight(t,m,B,H/scale)
if(k===7)blueprint(t,m,B,H/scale)
let dots=[],grad=c.createLinearGradient(-span/2,0,span/2,0)
grad.addColorStop(0,'transparent')
for(let n=Math.floor(w.x)-3;n<=Math.ceil(w.x)+3;n++){
let d=n-w.x+speed*.28,a=abs(d);if(a>=2.41)continue
let x=GEL.wheelX(d,span)-span/2,central=1-S(0,.98,a),fade=1-S(1.7,2.41,a)
let r=(7+10*exp(-a*a*.8)+14*central)*fade
let special=[0,1.33,0,.95,1.28,.75,.96,1.04,0,1.25,0,.93,1][k]
r*=1+central*(m*(special-1)+press*.22)
let stretch=1+v*.5+central*j,rx=r*stretch*(1-coin*central*(1-max(.065,abs(flip.c)))),ry=r/(1+.24*v+central*j)
let color=colors[wrap(n)],alpha=fade*(1-dim*(1-central))
if(k===10&&central>.001)color=GEL.rgba(GEL.hexRgb(color).map((v,i)=>v+(metalAt(t)[i]-v)*m*central),alpha)
else if(hub>.01)color=mix(color,'#ffffff',hub)
else color=GEL.rgba(GEL.hexRgb(color),alpha)
grad.addColorStop(C(.5+x/span),color);dots.push({x,rx,ry,central})
}
grad.addColorStop(1,'transparent')
let path=new Path2D(),low=[],edge=[],gap=m*([feed?48*feed.size:48,43,51,44,0,45,42,0,0,0,64,38,0][k])
for(let x=-span/2;x<=span/2;x+=1.25){
let a=abs(x)/(span*.225),y=a*a*.95,h=railWeight*(2+3.3*exp(-a*a*.55))*(1-.4*v)*(1-.5*dark)
h+=2.3*exp(-(((a-2*pump)/.16)**2))*(1-pump)+4*exp(-(((a-2.5*t)/.15)**2))*max(0,1-t)
for(let b of dots){
if(b.rx<.1)continue
let u=(x-b.x)/b.rx
if(abs(u)>3.5)continue
let q=b.ry*exp(-u*u*.68),f=b.ry*Math.sqrt(max(0,1-u*u))
h=Math.max(h,f,q+h*(1-exp(-u*u*.65)))
}
if(!reduced&&active&&age<1.34){
 let d=abs(x)*2/span
 let wave=ripple(age,d)+.54*ripple(age-.2,d)
 let power=(k===10?.53:1)*S(0,.17,d)
 h*=1+.56*power*wave
 y+=3.8*power*wave
}
if(feed&&feed.strength>0)h+=5*lightAt(x,feed,span)*feed.strength
h*=1-S(1.96,2.41,a)
if(gap>0)h*=1-m*(1-S(gap-9,gap+4,abs(x)))*(1-(k===0||k===2||k===10?0:exp(-((x/32)**4))))
path.lineTo(x,y-h);low.push([x,y+h]);edge.push([x,y-h,h])
}
for(let i=low.length-1;i>=0;i--)path.lineTo(...low[i]);path.closePath()
c.save();c.globalAlpha=1-beat
if(k===10&&m>.01&&(active||m>.5)){
 let cut=(52-22*S(1.19,2.06,t)-4*S(2.73,3.62,t)+86*S(3.19,4.37,t))*(active?S(.08,.68,m):S(.5,1,m))
 let mask=new Path2D();mask.rect(-span,-180,span*2,360);mask.rect(-cut,-90,2*cut,180);c.clip(mask,'evenodd')
}
if(feed&&m>.01&&(active||m>.5)){
 let mask=new Path2D()
 mask.rect(-B,-180,2*B,360)
 let cut=(53-6*m)*feed.size*(active?S(0,.42,m):S(.5,1,m))
 mask.rect(-cut,-90,cut*2,180)
 c.clip(mask,'evenodd')
}
for(let b of dots)if(b.rx>2)haze(b.x,0,max(24,b.ry*3.8),colors[wrap(round(w.x+(b.x/span)*4.6))],(.22+.1*b.central)*(1-dim)*(1-hub))
c.save()
if(feed)c.globalAlpha*=1-.78*feed.strength
paint(path,grad,0,.58,22);paint(path,grad)
c.restore()
if(feed&&feed.strength>0){let rainbow=spectrumBeam(span,feed);paint(path,rainbow,0,1,23);paint(path,rainbow,0,1,7)}
c.save();c.clip(path)
let shade=c.createLinearGradient(0,-40,0,40)
;[[0,'#fff3'],[.31,'#fff0'],[.52,'#0000'],[.78,'#11000882'],[1,'#fff1']].forEach(([p,a])=>shade.addColorStop(p,a))
paint(path,shade,0,1-hub)
if(k===11){
 const stripes=['#090911','#0066ff','#090911','#0066ff','#ffffff','#0066ff','#090911','#0066ff','#090911']
 c.save();c.globalAlpha=m*.94
 // Keep each band inside the moving beam, including both tapered ends.
 for(let i=0;i<9;i++){
   const stripe=new Path2D()
   for(let [x,y,h] of edge)stripe.lineTo(x,y+2*h*i/9)
   for(let j=edge.length-1;j>=0;j--){let [x,y,h]=edge[j];stripe.lineTo(x,y+2*h*(i+1)/9+.18)}
   stripe.closePath();paint(stripe,stripes[i])
 }
 c.restore()
}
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
if(active&&!reduced&&age<1.13&&![0,2,8,11].includes(k)){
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
c.save();c.scale(1+(feed?0:j)+v*.29+press*.14,1-j+.11*press)
let p=k===7?shape(shapes[12],shapes[0],build(t)*m):shape(shapes[12],shapes[k],m)
if(k===11){c.rotate(-.3*m);p=shape(shapes[12],pad,m)}
if(feed)c.scale(feed.size,feed.size)

let stroke=k===11?GEL.rgba(GEL.rgbAt(w.x+.28*speed).map((v,i)=>v+([255,51,85][i]-v)*m),1):tint
if(feed&&feed.strength>0){
 let rainbow=c.createConicGradient?c.createConicGradient(-feed.flow*1.37,0,0):c.createLinearGradient(-50,0,50,0)
 spectrum.forEach((v,i)=>rainbow.addColorStop(i/7,mix('#ffffff',v,feed.strength)))
 stroke=rainbow
}
let opacity=1-([2,4,8,10].includes(k)?1:k===9?.9:0)*m
if(feed)paint(p,stroke,4+3*max(0,feed.pulse),feed.strength,15)
paint(p,stroke,(1.6+m*2.4)*railWeight,opacity,11)
if(k===0)paint(p,'#ffffff',1,m*.9,5)
c.restore()
if(m>.001){c.save();c.globalAlpha=m;signature(k,t,m,col,span,flip,w.v,time);c.restore()}
c.restore()
}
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
function glitz(t,m,B,star){
 const lock=S(1.19,2.06,t),chain=S(2.73,3.62,t),extend=S(3.19,4.37,t)
 let rgb=metalAt(t),base=GEL.rgba(rgb,1),gold=lock*(1-chain)
 let sheen=c.createLinearGradient(-10,-32,10,39)
 for(let [pos,light] of [[0,.54],[.18,-.23],[.38,.73],[.53,0],[.78,-.36],[1,.46]]){
  sheen.addColorStop(pos,GEL.rgba(rgb.map(v=>light<0?v*(1+light):v+(255-v)*light),1))
 }
 function rim(p){
   paint(p,base,9,.56,12);paint(p,sheen,8);paint(p,'#fffbe6',1.1,.53)
 }
 // Pull the two sides of the original beam up to the moving silhouette.
 for(let s of [-1,1]){
   let end=(53-23*lock+chain*(-4+86*extend))*s
   let x0=s*max(67,abs(end)+6)
   line(x0,0,end,0,base,4.2*railWeight)
 }
 if(chain>.01){
  for(let side of [-1,1])for(let i=2;i>=1;i--){
   let f=S(3.08+.15*i,3.78+.3*i,t)
   if(f<=0)continue
   c.save();c.translate(side*43*i*extend,0);c.scale(f,f*(i===1?.52:1));c.rotate(side*(i===1?-.23:.18)*sin(f*PI))
   rim(shape(linkShape,linkShape,0));c.restore()
  }
 }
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
 if(extend>.04){
  for(let s of [-1,1]){
    let x=s*43*extend
    line(x-12,-6,x+12,-6,'#68788c',10,extend)
    line(x-12,-6,x+12,-6,'#edf6ff',6,extend)
  }
 }
 for(let i=0;i<3;i++){
  let u=C((t-[.26,1.84,3.65][i])/.85)
  if(u>0&&u<1)star([-40,24,91][i],[-22,-8,-13][i],11*sin(PI*u),'#ffffff')
 }
}

function signature(k,t,m,col,B,flip,vel,time){
let ink='#09080a',cyan='#00ffff',white='#ffffff'
function icon(i,r,x=0,y=0,l=2){c.save();c.translate(x,y);c.scale(r/12,r/12);c.translate(-12,-12);paint(new Path2D(icons[i]),ink,l);c.restore()}
function star(x,y,r,color){c.save();c.translate(x,y);c.scale(r,r);paint(new Path2D('M0 -1Q0 0 1 0Q0 0 0 1Q0 0 -1 0Q0 0 0 -1'),color,0,1,9);c.restore()}
if(k===1){
 // The reference wheel uses 800 ms slots, with 280 ms for each end of the squeeze.
 const phase=t/.8,slot=min(4,Math.floor(phase)),u=phase-slot
 const settle=S(3.00,3.2,t),release=S(3.2,3.5,t)
 const squeeze=slot<4?1-S(0,.28,u*.8)+S(.52,.8,u*.8):1-release
 let size=.49+(.21-.49)*settle
 c.translate(0,-5*(1-settle))
 c.scale(size*(1+.32*squeeze),size*(1-.71*squeeze))
 let change=slot===4?0:S(.52,.80,u*.8)
 paint(shape(waypoints[slot],waypoints[min(slot+1,4)],change),ink)
 let snip=slot===2?change:slot===3?1-change:0
 if(snip>.005){
   for(let side of [-1,1])dot(side*20,28,8.8*snip,white)
   dot(0,0,3.1*snip,white)
 }
 let leaf=slot===0?change:slot===1?1-change:0
 if(leaf>0){c.translate(0,-30);c.scale(leaf,leaf);paint(new Path2D('M0 1Q-1 -20 23 -20Q22 -2 0 1Z'),ink)}
}
if(k===2)eclipse(t,m,col)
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
else if(flip.face===6)icon(9,23)
else if(paths[flip.face]){if(flip.face===2)c.rotate(.38);paint(new Path2D(paths[flip.face]),ink,3)}
}
if(k===10)glitz(t,m,B,star)

if(k===10&&time<1.25&&!reduced)for(let i=0;i<14;i++)star(sin(i*33)*B*.36,cos(i*7)*61,12*sin(PI*C((time-i*.04)/.73)),i%2?white:col)
if(k===11){
 c.rotate(-.3*m)
 for(let i=0;i<3;i++){
   let u=C((t-i*.24)/.95)
   if(u>0&&u<1){
     c.save();c.globalAlpha*=(1-u)
     c.scale(1+u*1.3,1+u*1.3)
     paint(new Path2D(pawPad),'#ff3355',1.55,1,5)
     c.restore()
   }
 }
}
}

return draw;
}
