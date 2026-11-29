import type {Entity} from './catalog';

export function bundleTitle(members: Entity[]) {
  const units = members.map(place => place.details?.bundleArea);
  if (typeof units[0] === 'string' && units.every(name => name === units[0])) return units[0];
  const regions = members.map(place => place.region?.split('·')[0]?.trim());
  const region = regions[0];
  if (region && regions.every(name => name === region) && !/^(national forest|oregon|washington|or|wa)$/i.test(region)) {
    return region;
  }
  // A bundle can straddle jurisdictions. Name it by a member landmark.
  const landmark = members.find(place => /\b(?:National|State) Park\b/i.test(place.name)) ?? members[0];
  return 'Near ' + landmark.name;
}

type Box = {left:number;top:number;right:number;bottom:number};
function overlap(a:Box,b:Box) {
  return Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left)) *
    Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));
}

// Reserve the symbol and caption together at overview scale. Draw a leader
// back to the surveyed anchor whenever a crowded marker needs an offset.
export function waypointOffset(x:number,y:number,shape:'caption'|'compact'|'member',width:number,height:number,occupied:Box[]):[number,number] {
  if(x<0 || x>width || y<0 || y>height)return [0,0];
  const half=shape==='caption'?39:25;
  const above=shape==='member'?70:shape==='caption'?53:44;
  const below=shape==='caption'?34:2;
  const viewport={left:2,right:width-2,top:75,bottom:height-108};
  const controls={left:width-60,right:width,top:74,bottom:340};
  let score=Infinity, best:[number,number]=[0,0];
  let box:Box={left:x-half,right:x+half,top:y-above,bottom:y+below};
  for(let i=0;i<1000;i++){
    const radius=i===0?0:9*Math.sqrt(i);
    const dx=Math.round(radius*Math.cos(i*2.39996323)),dy=Math.round(radius*Math.sin(i*2.39996323));
    const candidate={left:x+dx-half,right:x+dx+half,top:y+dy-above,bottom:y+dy+below};
    let penalty=(2*half*(above+below)-overlap(candidate,viewport))+overlap(candidate,controls);
    for(const other of occupied)penalty+=overlap(other,candidate);
    const cost=radius+4*penalty;
    if(cost<score){score=cost;best=[dx,dy];box=candidate;}
    if(radius>=score)break;
  }
  occupied.push(box);
  return best;
}
