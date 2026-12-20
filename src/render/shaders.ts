const prelude = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uPositions;
uniform vec4 uCamera;
uniform vec2 uViewport;
uniform float uDpr;

vec4 nodeData(float idx,int offset){
  int key=int(idx)*2+offset;
  return texelFetch(uPositions,ivec2(key%1024,key/1024),0);
}
vec2 corner(){
  return vec2(float(gl_VertexID & 1),float(gl_VertexID>>1))*2.0-1.0;
}
mat2 rotation(float angle){
  float s=sin(angle), c=cos(angle);
  return mat2(c,s,-s,c);
}
vec4 project(vec2 p){
  vec2 css=rotation(uCamera.w)*p*uCamera.z+uCamera.xy;
  return vec4((css/uViewport*2.0-1.0)*vec2(1.0,-1.0),0,1);
}
float pixelSize(){return 1.0/(uDpr*uCamera.z);}
`;
const fragment = `#version 300 es
precision highp float;
out vec4 color;
vec4 pm(vec4 rgba){return vec4(rgba.rgb*rgba.a,rgba.a);}
float cover(float distance,float pixel){
  return clamp(0.5-distance/max(0.000001,pixel),0.0,1.0);
}
`;

export const nodeVertex =
  prelude +
  `
layout(location=0) in vec4 attributes;
layout(location=1) in vec4 fill;
layout(location=2) in vec4 stroke;
layout(location=3) in vec4 halo;
out vec2 vLocal;
flat out vec4 vSize;
flat out vec4 vParams;
flat out vec4 vFill;
flat out vec4 vStroke;
flat out vec4 vHalo;
void main(){
  vec4 node=nodeData(attributes.x,0);
  vec4 info=nodeData(attributes.x,1);
  float px=pixelSize();
  vec2 halfSize=node.zw*0.5;
  // A diamond's stroke and halo end in mitered tips that reach past the body
  // by more than their width. Size the quad for them or the tips are cut flat.
  vec2 pad=vec2(attributes.y*.5+attributes.z);
  if(info.x>1.5){
    vec2 h=max(vec2(.00001),halfSize);
    pad*=length(1.0/h)*h;
  }
  vLocal=corner()*(halfSize+pad+px);
  vSize=vec4(halfSize,info.x,info.y);
  vParams=vec4(attributes.y,attributes.z,px,attributes.w);
  vFill=fill;vStroke=stroke;vHalo=halo;
  gl_Position=project(node.xy+vLocal);
}`;
export const nodeFragment =
  fragment +
  `
in vec2 vLocal;
flat in vec4 vSize;
flat in vec4 vParams;
flat in vec4 vFill;
flat in vec4 vStroke;
flat in vec4 vHalo;
void main(){
  vec2 p=abs(vLocal),h=max(vec2(.00001),vSize.xy);
  float d;
  if(vSize.z<.5){
    // First-order distance to the ellipse: the implicit value over its gradient.
    // Scaling by the shorter radius alone thickens strokes toward the long axis.
    vec2 norm=p/h;
    float k=length(norm);
    d=k<.00001?-min(h.x,h.y):(k-1.0)*k/length(norm/h);
  }else if(vSize.z<1.5){
    float r=min(vSize.w,min(h.x,h.y));
    vec2 q=p-h+r;
    d=length(max(q,vec2(0)))+min(max(q.x,q.y),0.0)-r;
  }else{
    d=(dot(p,1.0/h)-1.0)/length(1.0/h);
  }
  float sw=vParams.x*.5;
  float px=max(vParams.z,fwidth(d));
  float outer=cover(d-sw,px);
  float inner=cover(d+sw,px);
  float ring=cover(d-sw-vParams.y,px)-outer;
  color=pm(vFill)*inner+pm(vStroke)*(outer-inner)+pm(vHalo)*ring;
  if(color.a<.001)discard;
}`;

export const edgeVertex =
  prelude +
  `
layout(location=0) in vec4 ends;
layout(location=1) in vec4 fixedPoints;
layout(location=2) in vec4 stroke;
layout(location=3) in vec4 params;
layout(location=4) in vec4 dash;
out vec2 vLocal;
flat out vec4 vStroke;
flat out vec4 vParams;
flat out vec4 vDash;
flat out vec4 vMarkers;

float trimDistance(float slot, vec4 node, vec2 dir){
  if(slot<0.0)return 0.0;
  vec4 info=nodeData(slot,1);
  vec2 h=max(vec2(.001),node.zw*.5);
  vec2 n=abs(dir)/h;
  float r;
  if(info.x<.5)r=1.0/length(n);
  else if(info.x<1.5){
    r=1.0/max(n.x,n.y);
    float radius=min(info.y,min(h.x,h.y));
    vec2 corner=h-radius;
    if(radius>0.0 && all(greaterThan(abs(dir)*r,corner))){
      float t=dot(abs(dir),corner);
      r=t+sqrt(max(0.0,t*t-dot(corner,corner)+radius*radius));
    }
  }else r=1.0/(n.x+n.y);
  return r+info.z*.5;
}
void main(){
  vec4 from=ends.x<0.0?vec4(fixedPoints.xy,0,0):nodeData(ends.x,0);
  vec4 to=ends.y<0.0?vec4(fixedPoints.zw,0,0):nodeData(ends.y,0);
  vec2 delta=to.xy-from.xy;
  float len=length(delta), px=pixelSize();
  vec2 dir=delta/max(.00001,len);
  float start=trimDistance(ends.x,from,dir);
  float stop=trimDistance(ends.y,to,dir);
  float span=max(0.0,len-start-stop);
  float shrink=ends.x<0.0?1.0:min(1.0,span/max(.001,params.y+params.z));
  vec2 arrow=params.yz*shrink;
  vec2 heights=ends.zw*(.5*shrink);
  float thickness=max(0.,params.x)*.5;
  vec2 unit=corner();
  float margin=px*.5+thickness;
  float left=min(0.0,span-arrow.y)-margin;
  float right=max(span,arrow.x)+margin;
  vLocal=vec2(mix(left,right,unit.x*.5+.5),unit.y*(max(thickness,max(heights.x,heights.y))+px*.5));
  vMarkers=vec4(heights,params.w,dash.w);
  vStroke=stroke;
  // Keep zero-width shafts outside the half-pixel antialiasing fringe.
  vParams=vec4(span,thickness>0.?thickness:-px,arrow);
  vDash=vec4(dash.xyz,px);
  vec2 p=from.xy+dir*(start+vLocal.x)+vec2(-dir.y,dir.x)*vLocal.y;
  gl_Position=span<=0.?vec4(2.,2.,0.,1.):project(p);
}`;
export type EdgeVariant = 'line' | 'triangle' | 'full';
export const edgeFragment = (variant: EdgeVariant) =>
  fragment +
  '#define ' +
  variant.toUpperCase() +
  ' 1\n' +
  `
in vec2 vLocal;
flat in vec4 vStroke;
flat in vec4 vParams;
flat in vec4 vDash;
flat in vec4 vMarkers;
// Coordinates point from the tip back toward the line. The same distance
// functions draw start and end markers, also on rotated and curved paths.
float mark(float x,float y,float len,float h,float kind,float halfLine){
  float slope=h/max(.0001,len);
  float ramp=(y-x*slope)*inversesqrt(1.0+slope*slope);
#ifdef TRIANGLE
  return max(ramp,x-len);
#else
  if(kind<.5) return max(ramp,x-len);
  if(kind<1.5) return max(abs(ramp)-halfLine,max(-x,x-len));
  if(kind<2.5) return max(ramp,x-len*.64-y*.36/slope);
  if(kind<3.5) return (length(vec2(2.0*x/len-1.0,y/h))-1.0)*min(len*.5,h);
  if(kind<4.5) return max(y-h,max(-x,x-len));
  if(kind<5.5) return (abs(2.0*x/len-1.0)+y/h-1.0)*min(len*.5,h);
  float head=max(y-2.0*x*slope,x-.5*len);
  float bar=max(y-h,max(len*.81-x,x-len));
  return min(head,bar);
#endif
}
float gap(float kind){
#ifdef TRIANGLE
  return .72;
#else
  if(kind<.5) return .72;
  if(kind<1.5) return 0.0;
  if(kind<2.5) return .5;
  return kind>5.5?.4:.55;
#endif
}
void main(){
 float x=vLocal.x, y=abs(vLocal.y), px=vDash.w;
#ifdef LINE
 float dist=max(y-vParams.y,max(-x,x-vParams.x));
#else
 float start=vParams.z>0.0?vParams.z*gap(vMarkers.z):0.0;
 float end=vParams.w>0.0?vParams.w*gap(vMarkers.w):0.0;
 float dist=max(y-vParams.y,max(start-x,x-vParams.x+end));
#ifdef FULL
 if(vDash.x>0.0&&vDash.y>0.0){
   float t=mod(x+vDash.z+vDash.y*.5,vDash.x+vDash.y)-vDash.y*.5;
   dist=max(dist,max(-t,t-vDash.x));
 }
#endif
 if(vParams.z>0.0)dist=min(dist,mark(x,y,vParams.z,vMarkers.x,vMarkers.z,vParams.y));
 if(vParams.w>0.0)dist=min(dist,mark(vParams.x-x,y,vParams.w,vMarkers.y,vMarkers.w,vParams.y));
#endif
 color=pm(vStroke)*cover(dist,px);
 if(color.a<.001)discard;
}`;
export const spriteVertex =
  prelude +
  `
layout(location=0) in vec4 anchor;
layout(location=1) in vec4 dimensions;
layout(location=2) in vec4 textureRect;
out vec2 uv;
flat out float alpha;
void main(){
 vec2 center=anchor.yz;
 if(anchor.x>=0.0) center+=nodeData(anchor.x,0).xy;
 vec2 unit=corner();
 vec2 p=center+rotation(anchor.w)*(dimensions.xy*unit*.5);
 uv=mix(textureRect.xy,textureRect.zw,(unit+1.)*.5);
 alpha=dimensions.z;
 gl_Position=project(p);
}`;
export const spriteFragment =
  fragment +
  `
uniform sampler2D uAtlas;
in vec2 uv;
flat in float alpha;
void main(){color=texture(uAtlas,uv)*alpha;}`;
