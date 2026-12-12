// Live ZayGel artwork (c5c83d44). React owns gestures, the spring, visibility
// and the draw clock. All per-wheel animation state stays within this factory.
export function createDiscoveryGel(reduced) {
const roseGold='#e5b5a5',railWeight=1.18
const GEL = (function(){
  var clamp01 = function(v){ return v<0?0:v>1?1:v; };
  var smooth = function(a,b,x){ var t = clamp01((x-a)/(b-a)); return t*t*(3-2*t); };
  var WHEEL_HEX  = ['#ffffff','#ffffff','#ffdd00','#ff7b00','#ff0000','#ff1fa0','#ff7b00','#00ffff','#2bff00','#d4ff00',roseGold,'#0066ff','#00ffff'];
  var NW = WHEEL_HEX.length;
  function hexRgb(hex){ var n = parseInt(hex.slice(1),16); return [(n>>16)&255,(n>>8)&255,n&255]; }
  function wrapProg(p){ var w = p%NW; return w<0 ? w+NW : w; }
  function wrapIdx(i){ var w = i%NW; return w<0 ? w+NW : w; }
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
// The 13th production world (Eventz) keeps its cyan capsule and arrival rings.
const shapes=[house,placePin,circle,circle,capsule,circle,pin,capsule,capsule,capsule,capsule,heart,capsule].map(sample)
const pawUnit=4.85
const pad=sample(padOutline).map(p=>({x:(p.x-12)*pawUnit,y:(p.y-12)*pawUnit}))
function pawPrint(t,m,tint){
 // The capsule becomes the main pad. Each toe lands separately, then
 // spreads outward under load. The five outlines never share a stroke.
 const gain=S(0,.78,m),load=reduced?0:gain*(S(.23,.41,t)-S(.41,.71,t))
 const rebound=reduced?0:damped(t-.41,18,6)*gain
 const spread=.09*load-.045*rebound+.08*press*gain
 c.save()
 c.rotate(reduced?0:-.11*gain*(1-S(.08,.58,t))+.025*rebound)
 c.scale(1+spread,1/(1+spread))
 let print=shape(shapes[12],pad,gain)
 for(let [x,y,rx,ry,angle,delay] of toes){
   let u=t-delay
   if(u<=0)continue
   const seat=S(0,.19,u)*S(.12,.7,m)
   if(seat<.002)continue
   const jiggle=reduced?0:damped(u-.135,21,7)
   const size=seat*(1+.12*jiggle)
   const cx=(x-12)*pawUnit*(.81+.19*seat+.026*jiggle)
   const cy=(y-12)*pawUnit+7*(1-seat)-1.9*jiggle
   const oval=new Path2D()
   oval.ellipse(cx,cy,rx*pawUnit*size,ry*pawUnit*size,angle*PI/180*(1+.1*load),0,tau)
   oval.closePath();print.addPath(oval)
 }
 // A soft impression lifts off the gel only after all the toes touch.
 if(!reduced&&t>.43&&t<1.13){
   let u=(t-.43)/.7,s=1+.38*(1-(1-u)**2)
   c.save();c.scale(s,s);paint(print,'#ff3b61',1.6,.34*m*sin(PI*u)*(1-u),3);c.restore()
 }
 const ink=GEL.rgba(tint.map((v,i)=>v+([255,51,85][i]-v)*gain),1)
 paint(print,'#ff284e',0,gain*(.035+.13*load))
 paint(print,ink,1.6+2.2*gain,1,9)
 paint(print,'#ff9aab',1.1,gain*(.31+.37*load))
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
 const phase=reduced?0:t*1.94
 const radius=31+open*(36+5.6*impact+2.5*sin(phase)+8*press)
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
const prism=['#00edff','#097dff','#7643ff','#d32bff','#ff2782','#ff5722','#ffcf24','#baff32','#23ffa0'].map(GEL.hexRgb)
function hueAt(u,white=0){
 let phase=(u-Math.floor(u))*prism.length,i=Math.floor(phase)
 const a=prism[i],b=prism[(i+1)%prism.length]
 return GEL.rgba(a.map((v,j)=>(v+(b[j]-v)*(phase-i))*(1-white)+255*white),1)
}
// Carry the same dye across the full width of each turn, then into the rail.
function loopLight(h,B){
 const offset=.038*sin(h.phase*.64)+.027*h.impact+.077*h.surge
 const {radius:R,waist:X}=h
 const reach=min(.44*B,X+.05*B+.16*B*h.surge)
 function split(front){
   const g=c.createLinearGradient(-B/2,0,B/2,0)
   for(let i=0;i<=32;i++){
     const s=i/32,u=s*(.72+.28*s*(3-2*s)),a=front ? .61 : -.39
     const x=(2*s-1)*(R-4-6*h.open)
     g.addColorStop(.5+x/B,hueAt(offset+u*a+.043*sin(PI*u)*sin(h.phase+3*u)))
   }
   for(const side of [-1,1]){
     const tone=offset+(side<0 ? 0 : .61)
     g.addColorStop(.5+side*R/B,hueAt(tone))
     g.addColorStop(.5+side*X/B,hueAt(tone,.45-.23*h.surge))
     g.addColorStop(.5+side*reach/B,'#ffffff00')
   }
   return g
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
 return {front:split(true),back:split(false),sheen:polished('#ffffff'),shadow:polished('#130727'),left:hueAt(offset),right:hueAt(offset+.61)}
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
   for(let side of [-1,1])dot(side*20,28,8.8*snip,'#0d0d12')
   dot(0,0,3.1*snip,'#0d0d12')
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
   paint(ring,'#e9f1ff',1.75,.84*target,6)
   if(!reduced&&hit>0&&hit<1){
     const u=1-(1-hit)**2,wave=new Path2D(),radius=10+56*u
     wave.ellipse(0,56,radius,.25*radius,0,0,tau)
     paint(wave,'#f7fbff',2.5-u,.72*(1-u)*gain,6)
     haze(0,56,31,'#e7f4ff',.58*(1-u)*gain)
   }
 }
 c.save()
 c.translate(0,55-lift);c.scale(1+pressIn,1/(1+pressIn));c.translate(0,-55)
 const body=shape(shapes[12],shapes[1],gain)
 const finish=c.createLinearGradient(-16,-56,13,55)
 for(const [s,color] of [[0,'#fff'],[.28,'#f6faff'],[.53,'#fff'],[.82,'#bbcadc'],[1,'#fff']])finish.addColorStop(s,color)
 paint(body,'#eff6ff',0,.47*gain,18)
 paint(body,'#212433',3.2,.44*gain,6)
 paint(body,finish,0,gain)
 paint(body,tint,1.6+.8*gain,1,4)
 if(gain>0){
   const seat=1-S(3.05,3.5,t),r=(17.5+7.5*seat)*gain
   c.translate(0,-16*gain)
   const lip=c.createLinearGradient(0,-r,0,r)
   lip.addColorStop(0,'#86919f');lip.addColorStop(.57,'#d5dce6');lip.addColorStop(1,'#fff')
   dot(0,0,r+2*gain,lip,gain)
   const glass=c.createLinearGradient(0,-r,0,r)
   glass.addColorStop(0,'#272833');glass.addColorStop(.44,'#0d0d12');glass.addColorStop(1,'#040407')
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
// The unobstructed upper limb from the Afterz clip is the surface map.
// Complete its lower arc from the same terrain, behind the moving shadow.
const lunarTexture=new Image()
let lunarSurface,waitingForMoon
lunarTexture.onload=()=>{
 lunarSurface=document.createElement('canvas')
 lunarSurface.width=lunarSurface.height=170
 const g=lunarSurface.getContext('2d')
 g.translate(85,85);g.drawImage(lunarTexture,-85,-85)
 const seam=g.createLinearGradient(0,3,0,26)
 seam.addColorStop(0,'transparent');seam.addColorStop(1,'#000')
 g.globalCompositeOperation='destination-out';g.fillStyle=seam;g.fillRect(-85,3,170,26)
 g.globalCompositeOperation='destination-over';g.rotate(-1.56)
 g.drawImage(lunarTexture,-85,-85)
 // Calm mode paints one frame. Refresh that frame if the texture arrived late.
 if(reduced && waitingForMoon?.isConnected && active && k===2){
   const canvas=waitingForMoon
   waitingForMoon=null
   draw(canvas,last,{target:goal,disp:w.x,vel:w.v,lag:lag.x,press,pulseAt:stamp},false,pop)
 }
}
lunarTexture.src='/zaygel-lunar-rim.webp'

// Composite the texture and shadow before fading into the gel. Reuse the
// finished surface while the symbols play and while the wheel is at rest.
const faceTile=document.createElement('canvas')
faceTile.width=faceTile.height=282
let lastShadowX,lastShadowY,lastSurface
function moonFace(dx,dy){
 if(dx===lastShadowX&&dy===lastShadowY&&lunarSurface===lastSurface)return faceTile
 lastShadowX=dx;lastShadowY=dy;lastSurface=lunarSurface
 const g=faceTile.getContext('2d')
 g.setTransform(3,0,0,3,141,141)
 const surface=g.createLinearGradient(-41,-22,32,20)
 surface.addColorStop(0,'#fff2d4');surface.addColorStop(.38,'#e5ab86');surface.addColorStop(1,'#6b3122')
 g.fillStyle=surface;g.fillRect(-47,-47,94,94)
 if(lunarSurface)g.drawImage(lunarSurface,-47,-47,94,94)
 const x=dx*46,y=dy*46,shadow=g.createRadialGradient(x,y,47,x,y,54)
 shadow.addColorStop(0,'#030204');shadow.addColorStop(.18,'#070405f9')
 shadow.addColorStop(.55,'#1b0b0790');shadow.addColorStop(1,'#2d080000')
 g.fillStyle=shadow;g.fillRect(-47,-47,94,94)
 return faceTile
}

// A small prismatic reflection opposite the star. Build the soft spectral
// falloff once, so the moving lens needs only a single composite per frame.
function lensArc(){
 const tile=document.createElement('canvas')
 tile.width=192;tile.height=384
 const g=tile.getContext('2d'),band=g.createRadialGradient(-132,192,202,-132,192,272)
 for(const [at,col] of [[0,'#ca240000'],[.28,'#ff36055a'],[.44,'#ffb000be'],[.55,'#adf734bb'],[.66,'#00ccdd97'],[.8,'#304cff74'],[1,'#5227ff00']])band.addColorStop(at,col)
 g.fillStyle=band;g.fillRect(0,0,192,384)
 const fade=g.createLinearGradient(0,0,0,384)
 for(const [at,a] of [[0,0],[.36,.29],[.51,1],[.63,.53],[.83,0]])fade.addColorStop(at,'rgba(0,0,0,'+a+')')
 g.globalCompositeOperation='destination-in';g.fillStyle=fade;g.fillRect(0,0,192,384)
 return tile
}
let afterzLens
function lunarFlare(r,light){
 c.save();c.globalCompositeOperation='lighter'
 // Lens ghosts lie on the ray passing through the center of the moon.
 c.save();c.scale(1,.83);c.rotate(.34)
 c.globalAlpha*=.073+.45*light
 afterzLens??=lensArc()
 c.drawImage(afterzLens,(1.43+.14*light)*r,-2.24*r,2.24*r,4.48*r)
 for(const [x,size,color,a] of [[-1.98,.22,'#4434b9',.51],[-1.65,.14,'#f04010',.73],[.19,.083,'#ff7021',.32],[.87,.19,'#ff7044',.33],[1.72,.48,'#b53628',.35],[2.08,.12,'#ff927b',.75],[2.52,.096,'#ff6299',.87]]){
   haze(x*r,0,r*size,color,a)
 }
 dot(1.95*r,0,.45*r,'#ff7a4d',.105,4,1.1)
 c.restore()
 c.translate(-.937*r,-.349*r)
 const intensity=.23+.77*light
 const glow=c.createRadialGradient(0,0,0,0,0,r*(.97+.99*light))
 for(const [s,col] of [[0,'#fffff6'],[.07,'#ffdf97'],[.16,'#ff9253b0'],[.35,'#ff77406a'],[.58,'#ee522932'],[1,'#ef461400']])glow.addColorStop(s,col)
 dot(0,0,2*r,glow,.52+.45*light)
 // A horizontal anamorphic streak with faint secondary diffraction rays.
 function ray(angle,length,halfWidth,alpha){
   c.save();c.rotate(angle);c.scale(length,halfWidth)
   haze(0,0,1,'#ff8359',alpha)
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
 haze(0,0,r*(.24+.29*intensity),'#ffb266',.97)
 haze(0,0,r*(.15+.24*intensity),'#ffedcf',1)
 dot(0,0,r*(.031+.109*light),'#fffefa',1,7)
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
   haze(-16,-16,98,'#ff8041',.16+.13*light)
   paint(disk,'#f39656',1.5,.17,10)
   c.save();c.clip(disk)
   const radius=57-10*open
   c.drawImage(moonFace(dx,dy),-radius,-radius,2*radius,2*radius)
   c.restore()
   const edge=c.createLinearGradient(-34,-26,31,26)
   edge.addColorStop(0,'#fff7e3');edge.addColorStop(.37,'#ffc99ca8');edge.addColorStop(.65,'#421e13bf');edge.addColorStop(1,'#0f0a0bde')
   paint(disk,edge,1.26,.94)
   c.globalAlpha*=S(.18,.86,open)
   lunarFlare(46,light)
 }
 c.restore()
 // Keep the first pass clear for the eclipse. Nightlife symbols appear on
 // the night side after the bright peak, then dissolve into the dark disk.
 const a=S(2.77,3.12,t)*(1-S(5.39,5.82,t))*open
 if(!a)return
 const clock=t-2.77,step=.72,gold='#ffda81'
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
 band.style.backgroundImage='linear-gradient(90deg,'+stops.join(',')+')'
}

function draw(cv,now,state,moving,sound){
 if(!cv || !cv.clientWidth || !cv.clientHeight)return
 const section=cv.dataset.metal && !cv.closest('[data-tour]') ? cv.dataset.metal : null
 const dt=GEL.clampDt(now-last);last=now
 pop=sound
 w.x=state.disp; w.v=state.vel; goal=state.target
 lag.x=state.lag
 colors[10]=section==='sellz'?'#d3d9df':!section||section==='artitz'?roseGold:'#d4af37'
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
 if(reduced)waitingForMoon=k===2 && !lunarSurface?cv:null
amount=reduced?+active:(k===1||k===2)&&active?1-exp(-8*t):rate(amount,+active,k===0?12.6:k===11?6.8:4.2,6.5,dt)
const position=w.x+.28*max(-.38,min(.38,lag.x-w.x))
drawBand(state.band,position)
const m=amount,col=colors[k],tint=colorAt(position,1)
let {ctx,W,H}=GEL.fitCanvas(cv);c=ctx;c.clearRect(0,0,W,H);c.save();c.translate(W/2,H/2);c.lineJoin=c.lineCap='round'
// Preserve the short production dock. The ECG has a taller slot, and the
// blueprint has a long hanging key that needs more room below the wheel.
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
let span=B*(1+.14*dark),speed=max(-.38,min(.38,lag.x-w.x))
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
let dots=[],grad=c.createLinearGradient(-span/2,0,span/2,0)
grad.addColorStop(0,'transparent')
for(let n=Math.floor(w.x)-3;n<=Math.ceil(w.x)+3;n++){
let d=n-w.x+speed*.28,a=abs(d);if(a>=2.41)continue
let x=GEL.wheelX(d,span)-span/2,central=1-S(0,.98,a),fade=1-S(1.7,2.41,a)
let r=(7+10*exp(-a*a*.8)+14*central)*fade
let special=[0,0,0,.95,1.28,.75,.96,1.04,0,1.25,0,0,1][k]
r*=1+central*(m*(special-1)+press*.22)
let stretch=1+v*.5+central*j,rx=r*stretch*(1-coin*central*(1-max(.065,abs(flip.c)))),ry=r/(1+.24*v+central*j)
let color=colors[wrap(n)],alpha=fade*(1-dim*(1-central))
if(lunar&&central>.001)color=GEL.rgba(GEL.hexRgb(color).map((v,i)=>v+([255,151,83][i]-v)*lunar.open*central),alpha)
else if(k===10&&central>.001)color=GEL.rgba(GEL.hexRgb(color).map((v,i)=>v+(metalAt(t)[i]-v)*m*central),alpha)
else if(hub>.01)color=mix(color,'#ffffff',hub)
else color=GEL.rgba(GEL.hexRgb(color),alpha)
grad.addColorStop(C(.5+x/span),color);dots.push({x,rx,ry,central})
}
grad.addColorStop(1,'transparent')
let path=new Path2D(),low=[],edge=[],gap=m*([0,0,0,44,0,45,42,0,0,0,64,0,0][k])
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
if(k===11){
 const clear=S(.02,.38,m)
 h*=1-clear*(1-S(54,75,abs(x)))
 if(!reduced&&t>.4&&t<1.5)h*=1+.72*clear*ripple(t-.4,(abs(x)-58)/(span/2-58))
}
h*=1-S(1.96,2.41,a)
if(gap>0)h*=1-m*(1-S(gap-9,gap+4,abs(x)))*(1-(k===10?0:exp(-((x/32)**4))))
path.lineTo(x,y-h);low.push([x,y+h]);edge.push([x,y-h,h])
}
for(let i=low.length-1;i>=0;i--)path.lineTo(...low[i]);path.closePath()
c.save();c.globalAlpha=1-beat-(lunar?.open||0)*.54
if(k===10&&m>.01&&(active||m>.5)){
 let reveal=active?S(.08,.68,m):S(.5,1,m)
 let [left,right]=rig.arms
 let mask=new Path2D();mask.rect(-span,-180,span*2,360);mask.rect(-left.end*reveal,-90,(left.end+right.end)*reveal,180);c.clip(mask,'evenodd')
}
if(feed?.clear===1||k===11&&m>=.38){
 const cut=feed?feed.radius-4:54
 let mask=new Path2D()
 mask.rect(-B,-180,2*B,360);mask.rect(-cut,-90,cut*2,180)
 c.clip(mask,'evenodd')
}
for(let b of dots)if(b.rx>2)haze(b.x,0,max(24,b.ry*3.8),colors[wrap(round(w.x+(b.x/span)*4.6))],(.22+.1*b.central)*(1-dim)*(1-hub)*(rig?1-.87*rig.silver*m:1))
c.save()
paint(path,grad,0,.58*(rig?1-rig.silver*m:1),22);paint(path,grad)
if(rig&&rig.silver){
 let metal=c.createLinearGradient(-span/2,0,span/2,0)
 for(let [u,v] of [[0,'#acbfd900'],[.045,'#afc4e283'],[.095,'#ceddf3cd'],[.16,'#f4faffee'],[.205,'#97abc6'],[.25,'#edf7ff'],[.33,'#adbed4'],[.42,'#eef6ff']]){
   metal.addColorStop(u,v);metal.addColorStop(1-u,v)
 }
 paint(path,metal,0,rig.silver*m)
}
c.restore()
if(feed?.reveal)paint(path,light.front,0,feed.reveal,10)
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
 c.save();c.scale(1+j+v*.29+press*.14,1-j+.11*press)
 if(k===11) pawPrint(t,m,GEL.rgbAt(w.x+.28*speed))
 else{
   const p=shape(shapes[12],shapes[k===7?0:k],k===7?build(t)*m:m)
   const opacity=1-([4,8,10].includes(k)?1:k===9?.9:0)*m
   paint(p,tint,(1.6+m*2.4)*railWeight,opacity,11)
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
   paint(p,base,9,.56,12);paint(p,sheen,8);paint(p,'#fffbe6',1.1,.53)
 }
 if(chain===1){
   sheen=c.createLinearGradient(0,-18,0,18)
   for(let [u,v] of [[0,'#75859c'],[.14,'#ffffff'],[.27,'#a1b5cf'],[.48,'#55637c'],[.7,'#f7feff'],[.93,'#a5b8d0'],[1,'#687891']])sheen.addColorStop(u,v)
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
let ink='#09080a',cyan='#00ffff',white='#ffffff'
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
