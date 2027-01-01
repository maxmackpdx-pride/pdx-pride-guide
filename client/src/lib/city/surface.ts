// Native 6.16 custom layer. City detail is planar, column-major quantized
// data. The host stays responsible for camera matrices, labels and picking.
import type { CustomLayerInterface } from 'maplibre-gl';
import {N, WIDTH, type Detail, type Payload} from './contract';

type GL = WebGL2RenderingContext;
export type Resident = { row: Detail; data: Payload };
const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in float east;
layout(location=1) in float south;
layout(location=2) in float up;
layout(location=3) in float kind;
layout(location=4) in float eave;
uniform mat4 clip;
uniform vec2 center;
uniform float scale;
uniform int pass;
out vec3 world;
out vec2 uv;
out vec2 trim;
void main() {
  uv=vec2(east,south)/65530.+.5;
  vec2 xz=(uv-.5)*428.423165;
  float h=up/128.;
  if(pass==2) {
    h+=mix(4.5,5.3,kind);
    gl_PointSize=clamp(scale*mix(4.2,3.35,kind),1.,52.);
  }
  world=vec3(center.x+xz.x,h,center.y+xz.y);
  trim=vec2(kind+float(pass==1 && kind>.5 && eave==0.),eave/64.);
  gl_Position=clip*vec4(xz,h,1.);
}`;

// The same metre-space District surface recipes across cells. The opaque
// roof has no photograph, landmark treatment or implied mechanical openings.
// Only the packed ground mask supplies road markings and lamp illumination.
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 world;
in vec2 uv;
in vec2 trim;
uniform int pass;
uniform float scale;
uniform sampler2D field;
out vec4 color;
float hash(vec2 v){
  vec3 p=fract(v.xyx*vec3(.1031,.1030,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise(vec2 p){
  vec2 b=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(b),hash(b+vec2(1,0)),f.x),
             mix(hash(b+vec2(0,1)),hash(b+1.),f.x),f.y);
}
// Decode categorical marks *before* interpolating edge coverage. A linear
// blend of two encoded IDs would manufacture orange/green halos on white.
vec4 stroke(ivec2 xy){
  float m=texelFetch(field,clamp(xy,ivec2(0),textureSize(field,0)-1),0).r*255.;
  if(m<119. || m>=195.)return vec4(0.);
  return vec4(m<136.?vec3(43.,255.,0.):m<161.?vec3(255.,123.,0.):vec3(255.),1.);
}
// Single geographic night surface. The terrain, wet-film and wall courses
// use the City district recipes. No roof image, sign or external texture.
uniform float facing;
uniform int room;
const vec3 sky=vec3(.080,.101,.149);
float luminance(vec3 rgb){return dot(rgb,vec3(.2126,.7152,.0722));}
vec3 finalGrade(vec3 c) {
  float y=luminance(c);
  float peak=max(c.r,max(c.g,c.b));
  float chroma=peak-min(c.r,min(c.g,c.b));
  float mids=smoothstep(7.,58.,y)*(1.-smoothstep(78.,148.,y));
  float lift=(8.35+clamp((y-50.)*.30,-10.,4.))*mids;
  float gain=.10+.28*smoothstep(13.,40.,y)*(1.-.23*smoothstep(21.,80.,chroma));
  float preserve=1.-smoothstep(144.,235.,peak)*.87;
  c+=.47*(1.-smoothstep(.50,.89,chroma/max(1.,peak)))*(vec3(lift)+(c-y)*gain*preserve);
  if(room==1){
    float q=max(c.g,c.b);
    float red=smoothstep(10.,46.,c.r-q)*(1.-smoothstep(.42,.60,q/max(c.r,1.)));
    c.gb*=1.-.84*red;
    c.r=mix(c.r,262.*(1.-exp(-c.r/190.)),red);
  }
  return clamp(c/255.,0.,1.);
}
vec3 skyLit(vec3 paint,vec3 n,float visibility) {
  return paint*sqrt(sky*(.76+.24*n.y+.055*n.x-.035*n.z)*visibility);
}
vec3 ground(){
  vec2 p=world.xz;
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  if(n.y<0.)n=-n;
  ivec2 size=textureSize(field,0);
  vec2 pos=uv*vec2(size)-.5;
  ivec2 ip=ivec2(floor(pos));vec2 fade=fract(pos);
  float cls=round(texelFetch(field,clamp(ivec2(pos+.5),ivec2(0),size-1),0).r*255.);
  float lamp=texture(field,uv).g;
  vec4 strokeColor=mix(mix(stroke(ip),stroke(ip+ivec2(1,0)),fade.x),
    mix(stroke(ip+ivec2(0,1)),stroke(ip+ivec2(1)),fade.x),fade.y);
  // No river surrogate. A pavement code cannot identify a body of water.
  bool road=cls==18.||(cls>=119.&&cls<195.);
  bool paving=cls==80.,walk=cls==87.,curb=cls==105.;
  float mottled=(noise(p*.27)-.5)*3.8+(noise(p*.073)-.5)*4.;
  float fine=(noise(p*4.5)-.5)*5.2*smoothstep(1.4,10.,scale);
  vec2 slab=p/(paving?.85:2.28);
  if(paving){slab.y*=2.;slab.x+=.5*mod(floor(slab.y),2.);}
  vec2 aa=max(fwidth(slab),vec2(.0001));
  vec2 edge=1.-smoothstep(vec2(0.),aa+.014,abs(fract(slab+.5)-.5));
  float seam=max(edge.x,edge.y)*(1.-smoothstep(.09,.6,max(aa.x,aa.y)));
  vec3 c;
  if(road){
    c=skyLit(mix(vec3(8.,11.,16.),vec3(61.,64.,71.)+(mottled+fine)*2.,.37),n,1.);
  } else if(paving||walk||curb){
    vec3 stone=curb?vec3(200.,196.,185.):paving?vec3(140.,131.,125.):vec3(137.,137.,139.);
    c=skyLit(stone+mottled+fine-seam*20.,n,1.);
  } else {
    // R42 is unassigned. Use the shared relief response on the real DEM.
    float slope=dot(n,normalize(vec3(-.75,.55,-.36)))-.55;
    float relief=clamp(.53+1.1*slope+.002*world.y,.15,1.6);
    c=mix(vec3(13.,19.,27.),vec3(29.,44.,53.),relief)*.82+mottled*.35;
  }
  if(road||paving||walk||curb){
    vec2 g=mat2(.99964,.0268,-.0268,.99964)*p;
    float broad=noise(g*.37)*.58+noise(g*.98+37.)*.27+.15*noise(g*2.6);
    float wet=.93;
    float pool=smoothstep(.57,.815,broad+.156*wet);
    float film=clamp((.41+.56*pool+.18*noise(g*.071))*wet,0.,1.);
    float reflectance=curb?.21:road?1.:.53;
    float gloss=reflectance*film*(1.-strokeColor.a);
    c*=mix(vec3(1.),vec3(.88,.954,1.)*(.87-(road?.67:.42)*.63),gloss);
    c+=vec3(7.,12.,21.)*(1.2-facing)*gloss*(road?.40:1.);
  }
  float cone=lamp*.94,pool=lamp*lamp;
  c+=vec3(255.)*(.263*cone+.192*pool+((paving||walk)?.048*pool*.93:curb?.19*cone:0.));
  if(room==1||room==2){
    c=mix(vec3(luminance(c)),c,.15)*.65;
    c+=vec3(96.,101.,110.)*lamp*.93*(1.-strokeColor.a)*(.57+.43*noise(p*.91))*(1.56-facing);
  }
  float intensity=mix(.34,1.,smoothstep(.59,3.25,scale))*.42*smoothstep(.8,2.,scale);
  return c*(1.-strokeColor.a*intensity)+strokeColor.rgb*intensity;
}
// Existing Blade edge run for a cyan key, evaluated in metres along the facade.
// No venue-specific exceptions or synthetic lights on the ground.
vec3 edgeRun(){
  float t=.5+.5*sin(dot(world.xz,vec2(.092,.056))+1.15);
  return mix(mix(vec3(0.,185.,213.),vec3(0.,220.,134.),smoothstep(0.,.5,t)),
      vec3(89.,230.,0.),smoothstep(.5,1.,t))*(.96/255.);
}
vec3 block(){
  vec3 n=normalize(cross(dFdx(world),dFdy(world)));
  float wall=step(.5,trim.x);
  if(wall<.5&&n.y<0.)n=-n;
  float grain=noise(world.xz*.12);
  float rise=clamp(trim.x-1.,0.,1.);
  float H=clamp(trim.y/max(.0001,1.-rise),2.,350.);
  float above=rise*H;
  float contact=(1.-smoothstep(0.,1.9,above))*(1.-step(.95,rise));
  float resolve=smoothstep(.48,1.7,scale);
  vec3 paint=mix(vec3(101.,114.,141.),vec3(78.,89.,111.),wall);
  paint*=mix(vec3(1.),mix(vec3(.74,.69,.64),vec3(1.15,1.02,.92),noise(floor(world.xz*.025)+.31)),.73);
  float visibility=mix(.98,.75,wall);
  if(wall>.5){
    visibility*=1.-resolve*(.13*(1.-rise)+.055*contact);
    paint*=1.-resolve*(.19*contact+.09*(1.-rise));
  } else {
    paint=mix(paint,vec3(luminance(paint)),.085)*.967;
    paint*=1.+resolve*((noise(world.xz*.18)-.5)*.18+(noise(world.xz*1.36)-.5)*.09*smoothstep(3.,9.,scale));
  }
  vec3 lit=skyLit(paint,n,visibility);
  float aa=max(.06,fwidth(trim.y));
  float lip=wall*(1.-smoothstep(0.,max(.10,aa),trim.y));
  lit+=vec3(38.,42.,57.)*lip*min(1.,.31/aa);
  // Unfitted district course model. The actual eave and base bound all
  // display windows. No opening, floor or material data is asserted.
  float tall=smoothstep(11.,38.,H),low=1.-smoothstep(5.,10.,H);
  float rows=max(1.,floor(H/(3.45+.52*low)+.42));
  float pitch=H/rows,first=rows>1.?min(H*.65,pitch*1.12):H;
  float upper=rows>1.?(H-first)/(rows-1.):H;
  bool lower=rows<=1.||above<first;
  float row=lower?clamp(above/max(1.,first),0.,.9999):1.+(above-first)/upper;
  bool alongX=abs(n.z)>=abs(n.x);
  float bay=mix(3.14,2.44,tall)+low*.88;
  vec2 cell=vec2((alongX?world.x:world.z)/bay,row);
  vec2 d=max(vec2(.0005),.5*fwidth(cell));
  vec2 centre=abs(fract(cell)-.5);
  vec2 openSize=(lower?vec2(.347,.343):vec2(.261,.312))+vec2(.055*tall-.044*low,.018*tall-.05*low);
  vec2 mask=1.-smoothstep(openSize-d,openSize+d,centre);
  float resolved=1.-smoothstep(.13,.52,max(d.x,d.y));
  float panes=mix(4.*openSize.x*openSize.y,mask.x*mask.y,resolved);
  float seed=floor((world.y+trim.y)*.5+.271)*.137+(alongX?.17:.61);
  vec2 key=floor(cell);
  float phase=fract((key.y+seed)*(key.y+seed+1.72)*.273);
  float seq=fract(key.x*.381966+phase+seed+.23*noise(key*.91));
  float rate=.35+.085*tall-.095*low+(lower?.065:0.);
  float glow=mix(rate,smoothstep(1.-rate-.06,1.-rate+.06,seq)*(.76+.24*noise(key+seed)),resolved);
  float fine=1.-smoothstep(.026,.10,max(d.x,d.y));
  float frame=(1.-smoothstep(.015,.035+d.x,centre.x))*fine;
  float transom=(1.-smoothstep(.012,.03+d.y,abs(fract(cell.y)-.68)))*fine;
  float sill=(1.-smoothstep(.012,.05+d.y,abs(fract(cell.y)-(.5-openSize.y))))*mask.x*fine;
  panes*=1.-.79*max(frame,transom);
  bool dark=room==1,after=room==2;
  vec3 edge=dark?vec3(0.):after?vec3(.32):room==4?vec3(.22,.28,.35):room==3?vec3(0.,.42,.42):edgeRun();
  if(dark||after)lit=mix(vec3(luminance(lit)),lit,.10)*.58;
  if(wall<.5){
    if(dark||after)lit+=vec3(8.,9.,12.)*.93*(.23+1.-facing)*(.54+.46*noise(world.xz*.83));
    return lit+(grain-.5)*11.+edge*(10.+grain*4.);
  }
  if(dark){
    float dist=trim.y/aa;
    float width=clamp(.106*scale,.77,1.23);
    float tube=1.-smoothstep(width-.35,width+.48,dist);
    float spill=exp2(-dist*1.88/clamp(.61*scale,2.11,10.));
    lit.r+=mix(1.,.05,rise)*(.60*luminance(lit)+13.)+255.*.20*mix(spill,tube,.77);
  }
  vec3 lamp=(dark||after||room==4)?vec3(.72,.74,.77):mix(vec3(1.,.77,.49),edge,.16);
  float fringe=1.-smoothstep(0.,max(.18,aa*1.35),trim.y);
  float glass=panes*smoothstep(.1,1.,trim.y);
  lit*=1.-.36*glass;
  lit+=(vec3(14.)+edge*(9.+4.*noise(key*.57)))*glass+vec3(6.)*sill+edge*13.*exp(-trim.y*.72);
  return lit+lamp*glass*glow*162.+edge*fringe*62.+edge*exp(-trim.y*.84)*9.;
}
void main(){
  if(pass==2){
    vec2 t=gl_PointCoord*2.-1.;
    float d=length(t);
    if(d>1.)discard;
    float l=clamp(1.-length(t+vec2(.36,.26)),0.,1.);
    vec3 c=vec3(11.,37.,28.)*(.64+.78*l);
    float a=1.-smoothstep(.82,1.,d);
    if(trim.x>.5){
      c=vec3(255.);
      a=.23*exp(-d*d*4.5)+.77*(1.-smoothstep(.10,.35,d));
    }
    color=vec4(a*c/255.,a);
  } else {
    color=vec4(finalGrade(pass==0?ground():block()),1.);
  }
}`;

function link(gl:GL) {
  const program=gl.createProgram();
  if (!program) throw Error('City shader unavailable');
  try {
    for (const [type,code] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]] as const) {
      const shader=gl.createShader(type);
      if (!shader) throw Error('City shader unavailable');
      gl.shaderSource(shader,code); gl.compileShader(shader);
      gl.attachShader(program,shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))
      throw Error('City program failed: '+gl.getProgramInfoLog(program));
    return program;
  } catch (error) { gl.deleteProgram(program); throw error; }
}

function upload(gl:GL, {row,data}:Resident) {
  const buffers:WebGLBuffer[]=[], arrays:WebGLVertexArrayObject[]=[];
  const tex=gl.createTexture();
  function dispose() {
    for (const vao of arrays) gl.deleteVertexArray(vao);
    for (const buffer of buffers) gl.deleteBuffer(buffer);
    gl.deleteTexture(tex);
  }
  function bind(target:number, data:Uint16Array|Int16Array) {
    const b=gl.createBuffer(); if (!b) throw Error('City buffer unavailable');
    buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);
  }
  function mesh(vertices:Int16Array,count:number,columns:number,indices?:Uint16Array) {
    const vao=gl.createVertexArray(); if(!vao)throw Error('City array unavailable');
    arrays.push(vao);gl.bindVertexArray(vao);
    bind(gl.ARRAY_BUFFER,vertices);
    for(let i=0;i<columns;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,1,gl.SHORT,false,0,i*count*2);
    }
    if(indices) bind(gl.ELEMENT_ARRAY_BUFFER,indices);
  }
  try {
    if(!tex)throw Error('City field unavailable');
    mesh(data.ground.vertices,data.ground.count,3,data.ground.indices);
    mesh(data.solid.vertices,data.solid.count,5,data.solid.indices);
    mesh(data.points,row.points,4);
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RG8,row.width,row.width,0,gl.RG,gl.UNSIGNED_BYTE,data.pixels);
    gl.generateMipmap(gl.TEXTURE_2D);
    return {arrays,tex,dispose};
  } catch (error) { dispose();throw error; }
}

// Compose in double precision before converting the small, local transform.
// The source is X east, Y elevation, Z south. MapLibre takes east/south/up.
export function localMatrix(m:ArrayLike<number>,x:number,y:number) {
  const mat = new Float32Array(16);
  for(let i=0;i<4;i++){
    mat[i]=m[i]/(N*WIDTH);
    mat[4+i]=m[4+i]/(N*WIDTH);
    mat[8+i]=m[8+i]/(N*WIDTH);
    mat[12+i]=m[12+i]+m[i]*(x+.5)/N+m[4+i]*(y+.5)/N;
  }
  return mat;
}
export const surfaceId='zay-city-surface';
export function citySurface(visible:Map<string,Resident>,fail:(err:unknown)=>void):CustomLayerInterface {
  const cache=new Map<string,ReturnType<typeof upload>>();
  let program:WebGLProgram | undefined;
  let host:import('maplibre-gl').Map;
  let clip:WebGLUniformLocation|null, center:WebGLUniformLocation|null,
    pass:WebGLUniformLocation|null,scale:WebGLUniformLocation|null;
  let facing:WebGLUniformLocation|null,room:WebGLUniformLocation|null;
  let lost=false;
  return {
    id:surfaceId,type:'custom',renderingMode:'3d',
    onAdd(map,gl) {
      host=map;
      try {
        program=link(gl);facing=gl.getUniformLocation(program,'facing');
        room=gl.getUniformLocation(program,'room');clip=gl.getUniformLocation(program,'clip');
        center=gl.getUniformLocation(program,'center'); pass=gl.getUniformLocation(program,'pass');
        scale=gl.getUniformLocation(program,'scale');
      } catch (err) {lost=true; fail(err);}
    },
    render(gl,options) {
      if (lost || !program || gl.isContextLost())return;
      for(const [id,gpu] of cache) if (!visible.has(id)) {gpu.dispose();cache.delete(id);}
      if(!visible.size)return;
      // MapLibre supplies depth function/range and premultiplied blending.
      // Leave its target, projection, stencil and shared depth buffer in place.
      try {
        gl.useProgram(program);gl.activeTexture(gl.TEXTURE0);
        gl.uniform1f(scale,512*2**(host.getZoom()-16)/WIDTH*host.getPixelRatio());
        gl.uniform1f(facing,Math.cos(host.getPitch()*Math.PI/180));
        const frame=host.getContainer().closest<HTMLElement>('.zaylist-unified-map')?.dataset;
        const state=frame?.inlineRoom??frame?.liveMode;
        gl.uniform1i(room,state==='zaydark'?1:state==='afterz'?2:state==='ridez'?3:state==='houz'||state==='hauz'?4:0);
        gl.disable(gl.CULL_FACE);
        gl.depthMask(true);
        for(const [id,cell] of visible) {
          if (!cache.has(id))cache.set(id,upload(gl,cell));
        }
        for(let part=0;part<3;part++){
          gl.uniform1i(pass,part);
          if(part===2) gl.depthMask(false);
          for(const [id,{row}] of visible) {
            const gpu=cache.get(id)!;
            const length=part===2?row.points:part===0?row.ground[1]:row.solid[1];
            if(!length)continue;
            gl.uniformMatrix4fv(clip,false,localMatrix(options.defaultProjectionData.mainMatrix,row.x,row.y));
            gl.uniform2f(center,(row.x-10435)*WIDTH,(row.y-23439)*WIDTH);
            gl.bindVertexArray(gpu.arrays[part]);
            // A complete texture is required even for the branch that does not sample it.
            gl.bindTexture(gl.TEXTURE_2D,gpu.tex);
            if(part===2)gl.drawArrays(gl.POINTS,0,length);
            else gl.drawElements(gl.TRIANGLES,length,gl.UNSIGNED_SHORT,0);
          }
        }
      } catch(err) {lost=true;fail(err);}
      finally {
        gl.depthMask(true);gl.bindVertexArray(null);gl.bindBuffer(gl.ARRAY_BUFFER,null);
        gl.bindTexture(gl.TEXTURE_2D,null);gl.useProgram(null);
      }
    },
    onRemove(_map,gl) {
      for(const gpu of cache.values())gpu.dispose();cache.clear();
      if(program)gl.deleteProgram(program);
    },
  };
}
