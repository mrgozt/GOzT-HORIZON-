/* GOzT HORIZON - real-time 3D world, no libraries.
   The publishable key is made to be public. NEVER put a secret key here. */
const SUPABASE_URL = "https://dufiekzglpxkougkqhne.supabase.co";
const SUPABASE_KEY = "sb_publishable_wEwKjrZ0CEbm5za-5nFL1g_N2JhaBJy";
const DOMAIN = "@gozthorizon.example.com";   // key "kemin-xxxx" -> user kemin@...

const $ = id => document.getElementById(id);
const gate = $("gate"), keyBox = $("key"), msg = $("msg"), core = $("core"), hint = $("hint");
const laptop = matchMedia("(pointer: fine)").matches;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const mix = (a, b, k) => a + (b - a) * k;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => mul(a, 1 / (Math.hypot(...a) || 1));

const GOLD = [.86, .69, .45], IVORY = [.95, .92, .86], ONYX = [.13, .122, .125];   // the only colours
const ROOMS = [
  { name: "CODE LAB", sub: "scripts and source" },
  { name: "WORKSHOP", sub: "project files" },
  { name: "PRINT ROOM", sub: "3D print files" },
  { name: "APP BAY", sub: "apk files" },
  { name: "CARGO", sub: "everything else" },
  { name: "BLACK BOX", sub: "private vault", shape: 6 },
  { name: "GUEST DOCK", shape: 5, sub: "shared with friends" }
].map((r, i) => ({ ...r, shape: r.shape ?? i, color: GOLD }));
let rooms = ROOMS;
const TURN = 1.9, DROP = 6, RC = 15, RP = 7, HY = 36;   // the spiral; the black hole hangs at height HY

/* ---------- state ---------- */
let W = innerWidth, H = innerHeight;
let inside = false, token = null, busy = false, charging = false, hover = false, drag = null;
let P = 0, T = 0, vel = 0, anchor = 0, dir = 1, lastInput = 0, zoom = -1, zoomK = 0, spinOff = 0, pulse = 0, flash = 0, burst = 0;
let raining = false, pull = 0, suck = 0, suckGoal = 0, fall = null, quality = 1, autoQ = false;
const opts = { fx: true, motion: true };
const view = { dist: 34, goal: 15, size: 1, sizeGoal: 1, red: 0, yaw: 0, pitch: .16, power: 0, spin: 0 };
const aim = { yaw: 0, pitch: .16, x: 0, y: 0 };
const mouse = { x: W * .8, y: H * .25, last: -9e9 };
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches ? .25 : 1;
const cam = { eye: [0, 2, -15], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tan: .4, focal: 1.25, vp: new Float32Array(16) };
const N = () => rooms.length, END = () => rooms.length + 1;
const endY = () => -(N() - 1) * DROP - 16;

/* ---------- WebGL ---------- */
const canvas = $("gl");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
if (!gl) msg.textContent = "this browser cannot show 3D (no WebGL 2)";
const HDR = gl && gl.getExtension("EXT_color_buffer_float");


const NOISE = `
float hash3(vec3 p){p=fract(p*.3183099+vec3(.11,.17,.23));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p*=2.03;a*=.5;}return s;}
vec3 stars(vec3 d,float t){vec3 c=d*190.,i=floor(c);float h=hash3(i);if(h<.986)return vec3(0.);
 return mix(vec3(1.,.9,.74),vec3(.95,.96,1.),fract(h*91.))*smoothstep(.5,0.,length(fract(c)-.5))*(h-.986)*120.*(.65+.35*sin(t*2.+h*900.));}
`;
/* one studio of light that every metal and glass surface reflects */
const ENV = `
vec3 env(vec3 d){
 vec3 c=mix(vec3(.01,.01,.013),vec3(.11,.102,.095),smoothstep(-.5,.9,d.y));
 c+=vec3(1.,.96,.9)*smoothstep(.84,.97,dot(d,vec3(.57,.58,.58)))*2.1;
 c+=vec3(.9,.72,.46)*smoothstep(.75,.99,dot(d,vec3(-.7,.14,-.7)))*1.5;
 c+=vec3(.95,.92,.87)*exp(-pow((d.y-.16)*15.,2.))*smoothstep(-.6,.9,d.x)*.75;
 c+=vec3(.9,.72,.46)*exp(-pow((d.y+.5)*8.,2.))*smoothstep(-.9,.7,d.z)*.42;
 c+=vec3(.95,.92,.87)*smoothstep(.9,.995,dot(d,vec3(-.45,.2,.87)))*1.1;
 return c;
}`;
const FULL = `out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

/* sky and black hole in one: the hole is a real place in the world */
const SPACE = NOISE + `
in vec2 uv; out vec4 o;
uniform vec2 res; uniform vec3 eye,F,R,U,hole; uniform float time,focal,red,power,spin,pull;
void main(){
 vec2 q=(uv*res-.5*res)/min(res.x,res.y);
 vec3 p=eye-hole, v=normalize(F*focal+q.x*R+q.y*U);
 float along=-dot(p,v), miss=length(p+v*max(along,0.)), bend=smoothstep(15.,10.,miss);
 vec3 col=vec3(0.); float a=0.; bool eaten=false;
 if(miss<15.){
  float pv=dot(p,v), disc=pv*pv-dot(p,p)+289.;
  if(dot(p,p)>289.) p+=v*max(-pv-sqrt(max(disc,0.)),0.);
  vec3 h=cross(p,v); float h2=dot(h,h);
  for(int i=0;i<130;i++){
   float r2=dot(p,p), rr=sqrt(r2);
   if(rr<1.){eaten=true;break;}
   if(rr>18.&&dot(p,v)>0.)break;
   float dt=clamp(rr*.085,.05,1.2);
   v+=-1.5*h2*p/(r2*r2*rr)*dt*bend*(1.+pull*1.3);
   vec3 n=p+v*dt;
   if(p.y*n.y<0.){
    vec3 x=mix(p,n,p.y/(p.y-n.y)); float d=length(x.xz);
    if(d>2.2&&d<10.){
     float an=atan(x.z,x.x)+spin*2.6/d;
     float tex=noise(vec3(d*3.2,cos(an)*3.,sin(an)*3.))*.55+noise(vec3(d*9.,cos(an)*7.,sin(an)*7.))*.3+noise(vec3(d*24.,cos(an)*11.,sin(an)*11.))*.15;
     float glow=smoothstep(2.2,2.8,d)*smoothstep(10.,3.5,d)*(.14+tex*tex*1.65);
     vec3 hot=mix(vec3(.82,.55,.27),vec3(1.,.95,.86),smoothstep(5.8,2.4,d));
     hot=mix(hot,vec3(1.,.05,.03),red);
     float beam=1.+.6*dot(normalize(vec3(-x.z,0.,x.x)),-normalize(v));
     col+=(1.-a)*hot*glow*beam*(1.55+power*2.2)*mix(.32,1.,smoothstep(6.,17.,length(eye-hole))); a+=(1.-a)*clamp(glow*.85,0.,1.);
    }
   }
   p=n;
  }
 }
 if(!eaten){vec3 d=normalize(v);
  float n=fbm(d*2.4+vec3(time*.012,0.,0.)+fbm(d*4.5)), m=smoothstep(.48,.9,n);
  vec3 sky=vec3(.004,.0042,.0055)+mix(vec3(.05,.036,.022),vec3(.028,.029,.036),noise(d*1.8+4.))*m;
  vec3 st=stars(d,time)+stars(d.zxy*1.7,time)*.35;
  if(pull>.01){vec3 hv=normalize(hole-eye), side=d-hv*dot(d,hv);
   for(int j=1;j<9;j++){float k=float(j)/8.; st=max(st,stars(normalize(d+side*k*pull*.16),time)*(1.-k*.7)*1.5);}}
  col+=(1.-a)*(sky+st);}
 o=vec4(col,eaten?1.:a);
}`;
/* copies the sky and gives the disk and shadow a real depth, so nothing behind them shows through */
const HOLE_COPY = `in vec2 uv; uniform sampler2D tex; uniform vec3 eye,F,R,U,hole; uniform vec2 lens; out vec4 o;
void main(){vec4 c=texture(tex,uv); o=vec4(c.rgb,1.); gl_FragDepth=1.;
 if(c.a>.06){vec2 n=(uv*2.-1.)*lens; vec3 v=F+R*n.x+U*n.y; float t=(hole.y-eye.y)/v.y;
  float far=dot(hole-eye,F)+14.; float z=t>0.?min(t+.8,far):far; if(z>.2) gl_FragDepth=clamp(1.00025-.100025/z,0.,1.);}}`;

const POINTS_V = `
layout(location=0) in vec4 s;
uniform mat4 vp; uniform vec3 eye,center,tint,rayD;
uniform float time,kind,px,size,bright,mirror,floorY,span,face,burst,red,holeY,pull;
out vec3 vc;
const float TAU=6.2831853;
float h1(float n){return fract(sin(n*91.7)*43758.5453);}
void main(){
 vec3 p=vec3(0.), col=tint; float a=1.;
 if(kind<.5){                                   // dust spiralling into the black hole
  float r=3.+pow(s.x,1.7)*10., an=floor(s.y*3.)*TAU/3.+log(r)*3.+(s.z-.5)*1.3-time*5./pow(r,1.25)+pull*9./r;
  p=vec3(cos(an)*r,(s.w-.5)*.12*r*(.3+abs(s.z-.5)*2.),sin(an)*r)*(1.+burst*(.2+s.y*.7));
  col=mix(mix(vec3(.85,.6,.32),vec3(1.,.93,.82),smoothstep(9.,3.,r)),vec3(1.,.05,.02),red);
  a=.25+.75*smoothstep(13.,6.,r);
  vec3 e=eye-vec3(0.,holeY,0.), d=p-e; float len=length(d); d/=len; float tc=dot(-e,d);
  if(tc>0.&&tc<len&&length(e+d*tc)<2.6) a=0.;
  a*=smoothstep(3.,13.,len);
  p.y+=holeY;
 } else if(kind<1.5){                           // the thread of light down the middle of the spiral
  float y=mix(holeY-7.,-span,s.x);
  if(s.w<.55){float an=y*.55+step(.5,s.y)*3.14159+time*.3, r=1.1+(s.z-.5)*.12;
   p=vec3(cos(an)*r,y+(fract(s.y*13.)-.5)*.3,sin(an)*r);}
  else {float an=s.z*TAU+y*.35+time*.1, r=3.+pow(fract(s.y*7.),.7)*7.;
   p=vec3(cos(an)*r,y+sin(an*3.+time)*.35,sin(an)*r); col=vec3(.95,.92,.86); a=.4;}
 } else if(kind<2.5){                           // the galaxy inside the last ring
  float r=.2+pow(s.x,.8)*4.6, an=floor(s.y*4.)*TAU/4.+r*1.3+(s.z-.5)*.9*(1.-s.x*.5)-time*.5;
  p=vec3(cos(an)*r,sin(an)*r,(s.w-.5)*.6*exp(-r*.4));
  p.xz=vec2(cos(face)*p.x+sin(face)*p.z,-sin(face)*p.x+cos(face)*p.z); p+=center;
  col=mix(tint,vec3(1.),.6*step(.85,h1(s.w*41.+s.x)));
 } else if(kind<3.5){                           // floating dust, gives depth
  p=vec3((s.x-.5)*52.,mix(holeY-6.,-span-6.,s.y)+sin(time*.3+s.z*9.)*.6,(s.z-.5)*52.);
  col=vec3(.92,.88,.8); a=.55;
 } else {                                       // water
  vec2 g=(s.xy-.5)*60.; float d=length(g);
  float w=.22*sin(d*1.5-time*1.8)+.12*sin(g.x*.8+time)+.08*sin(g.y*1.7-time*1.3);
  p=vec3(g.x,floorY+w,g.y); col=mix(tint*.6,vec3(1.,.96,.9),smoothstep(.15,.4,w)); a=.75*smoothstep(30.,9.,d);
 }
 vec3 off=p-eye; float along=dot(off,rayD); off-=rayD*along;   // the mouse pushes particles
 float push=along>0.?smoothstep(1.6,0.,length(off)):0.;
 p+=normalize(off+.0001)*push*1.3; col+=push*vec3(.45,.4,.32);
 if(mirror>.5){p.y=2.*floorY-p.y; p.x+=sin(p.y*4.+time*2.)*.14; a*=.32;}
 gl_Position=vp*vec4(p,1.);
 gl_PointSize=clamp(size*(.45+s.w*s.w*1.3)*px/max(gl_Position.w,.1),1.2,30.);
 vc=col*a*bright;
}`;
const POINTS_F = `in vec3 vc; out vec4 o; void main(){float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.05,d); o=vec4(vc*a,1.);}`;

const WARP_V = `
layout(location=0) in vec4 s; uniform mat4 vp; uniform vec3 eye,F,R,U; uniform float time,warp,pull; uniform vec3 hole; out vec3 vc;
void main(){
 float a=s.x*6.2831853, r=.25+s.y*s.y*4.5, z=fract(s.z-time*(.5+s.w*.6)), end=float(gl_VertexID&1);
 vec3 p=eye+F*(.6+z*14.+end*warp*2.5)+(R*cos(a)+U*sin(a))*r;
 p+=normalize(hole-p)*end*pull*3.;
 gl_Position=vp*vec4(p,1.);
 vc=mix(vec3(.86,.69,.45),vec3(.95,.93,.9),s.w)*warp*(1.-z)*(1.-end*.85)*1.3;
}`;
const FLAT_F = `in vec3 vc; out vec4 o; void main(){o=vec4(vc,1.);}`;

const BLOCK_V = `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec4 it;
uniform mat4 vp; uniform float time,span,holeY; out vec3 lp,dim,wn,wp; out float seed;
mat2 rot(float a){float c=cos(a),n=sin(a);return mat2(c,n,-n,c);}
void main(){
 seed=it.w; dim=vec3(.7+seed*2.6,3.+fract(seed*7.31)*16.,.7+fract(seed*3.17)*2.6);
 vec3 c=vec3(cos(it.x)*it.y,mix(holeY-35.,-span-26.,it.z)+sin(time*.25+seed*40.)*1.2,sin(it.x)*it.y);
 lp=pos*dim; vec3 q=lp, n=nor; q.xz=rot(seed*6.)*q.xz; n.xz=rot(seed*6.)*n.xz;
 wp=c+q; wn=n; gl_Position=vp*vec4(wp,1.);
}`;
const BLOCK_F = NOISE + ENV + `
in vec3 lp,dim,wn,wp; in float seed; uniform vec3 eye; uniform float time; out vec4 o;
void main(){
 vec3 d=dim*.5-abs(lp), e=1.-smoothstep(vec3(.008),vec3(.06),d);
 float edge=max(max(e.x*e.y,e.y*e.z),e.x*e.z);
 float seam=smoothstep(.025,0.,abs(fract(lp.y*.55+seed*9.)-.5)*1.8)*step(.6,fract(seed*13.7));
 float pulse=smoothstep(.05,0.,abs(fract(wp.y*.045+time*.08+seed*.3)-.5));
 vec3 n=normalize(wn+(vec3(noise(wp*3.),noise(wp*3.+5.),noise(wp*3.+9.))-.5)*.14), v=normalize(eye-wp);
 float stone=fbm(lp*1.4+seed*30.);
 vec3 gold=vec3(.86,.69,.45);
 vec3 col=vec3(.005,.0052,.0062)*(.4+stone*1.5)+env(reflect(-v,n))*(.035+.4*pow(1.-max(dot(n,v),0.),4.))
   +gold*(edge*(.22+pulse*1.5)+seam*(.12+pulse*.8));
 col*=exp(-max(length(wp-eye)-14.,0.)*.028);
 o=vec4(col,1.);
}`;
/* polished gold, onyx and ivory */
const METAL_V = `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; uniform mat4 vp,model; uniform float mirror,floorY,time; out vec3 wp,wn,lp;
void main(){
 vec4 w=model*vec4(pos,1.);
 vec3 s=vec3(dot(model[0].xyz,model[0].xyz),dot(model[1].xyz,model[1].xyz),dot(model[2].xyz,model[2].xyz));
 wn=mat3(model)*(nor/s); lp=pos;
 if(mirror>.5){w.y=2.*floorY-w.y; w.x+=sin(w.y*3.+time*2.)*.2; wn.y=-wn.y;}
 wp=w.xyz; gl_Position=vp*w;
}`;
const METAL_F = NOISE + ENV + `
in vec3 wp,wn,lp; uniform vec3 eye,base; uniform float edges,band,bandY,alpha; out vec4 o;
void main(){
 vec3 n=normalize(wn), v=normalize(eye-wp); if(dot(n,v)<0.) n=-n;
 float grain=noise(wp*vec3(9.,70.,9.));
 n=normalize(n+(vec3(noise(wp*17.),noise(wp*17.+7.),noise(wp*17.+3.))-.5)*.045);
 vec3 r=reflect(-v,n), L=normalize(vec3(.4,.75,.5));
 float fr=pow(1.-max(dot(n,v),0.),5.);
 vec3 col=env(r)*mix(base,vec3(1.),fr)*(.88+grain*.24)+base*max(dot(n,L),0.)*.11+vec3(1.,.96,.9)*pow(max(dot(r,L),0.),70.)*.9;
 if(edges>.5){
  vec3 d=.5-abs(lp); float a=min(d.x,min(d.y,d.z)), c=max(d.x,max(d.y,d.z)), mid=d.x+d.y+d.z-a-c;
  float rim=1.-smoothstep(.035,.055,mid), inset=smoothstep(.012,0.,abs(mid-.15));
  col+=vec3(.86,.69,.45)*(rim*(.35+env(r)*.8)+inset*.3);
 }
 if(band>.5) col+=vec3(1.,.9,.7)*smoothstep(.1,0.,abs(wp.y-bandY))*1.6;
 col*=exp(-max(length(wp-eye)-18.,0.)*.022)*alpha;
 o=vec4(col,1.);
}`;
const TORUS_V = METAL_V;
const TORUS_F = `
in vec3 wp,wn; uniform vec3 eye,tint; uniform float alpha; out vec4 o;
void main(){vec3 n=normalize(wn), v=normalize(eye-wp);
 o=vec4(tint*(.3+pow(1.-abs(dot(n,v)),2.)*.8)*alpha*exp(-max(length(wp-eye)-16.,0.)*.03),1.);}`;

/* a solid slab of smoked glass with the name set inside it, readable from both sides */
const PANEL_V = `
layout(location=0) in vec3 pos; uniform mat4 vp; uniform vec3 center,right,normal,half3; out vec3 wp;
void main(){vec3 l=pos*2.*half3*1.03; wp=center+right*l.x+vec3(0.,l.y,0.)+normal*l.z; gl_Position=vp*vec4(wp,1.);}`;
const PANEL_F = NOISE + ENV + `
in vec3 wp; out vec4 o;
uniform sampler2D blur,label; uniform vec2 res; uniform mat4 vp; uniform vec3 half3,eye,center,right,normal,R,U; uniform float glowup,time,pix;
const float RAD=.3, BEV=.09;
float sd(vec3 p){
 vec2 d=abs(p.xy)-half3.xy+RAD; float r=length(max(d,0.))+min(max(d.x,d.y),0.)-RAD;
 vec2 w=vec2(r,abs(p.z)-half3.z)+BEV; return min(max(w.x,w.y),0.)+length(max(w,0.))-BEV;
}
void main(){
 vec3 rd=normalize(wp-eye), from=eye-center;
 vec3 ro=vec3(dot(from,right),from.y,dot(from,normal)), d=vec3(dot(rd,right),rd.y,dot(rd,normal));
 d+=vec3(equal(d,vec3(0.)))*1e-5;
 vec3 t0=(-half3-ro)/d, t1=(half3-ro)/d, mn=min(t0,t1), mx=max(t0,t1);
 float tn=max(max(mn.x,mn.y),mn.z), tf=min(min(mx.x,mx.y),mx.z);
 if(tf<max(tn,0.)) discard;
 float t=max(tn,0.), near=1e9, at=t; bool hit=false;
 for(int i=0;i<56;i++){ float h=sd(ro+d*t); if(h/t<near){near=h/t; at=t;} if(h<.0008){hit=true; at=t; break;} t+=h; if(t>tf+.02) break; }
 float cover=hit?1.:clamp(1.-near/(pix*1.5),0.,1.);
 if(cover<.01) discard;
 vec3 p=ro+d*at; vec2 k=vec2(1.,-1.)*.002;
 vec3 n=normalize(k.xyy*sd(p+k.xyy)+k.yyx*sd(p+k.yyx)+k.yxy*sd(p+k.yxy)+k.xxx*sd(p+k.xxx));
 vec3 N=right*n.x+vec3(0.,n.y,0.)+normal*n.z, rf=reflect(rd,N);
 float fr=.04+.96*pow(1.-clamp(dot(N,-rd),0.,1.),5.);
 vec3 gold=vec3(.86,.69,.45), ivory=vec3(.95,.92,.86);
 vec2 su=gl_FragCoord.xy/res, bendv=vec2(dot(N,R),dot(N,U))*.07;
 vec3 col=texture(blur,su-bendv).rgb*vec3(.66,.64,.62)+vec3(.012,.0115,.012);
 col+=gold*.018*smoothstep(-.6,1.,(p.x+p.y)/(half3.x+half3.y));
 float side=ro.z>0.?1.:-1.;
 // the far face, seen through the glass
 float tb=(-side*half3.z-ro.z)/d.z; vec2 bp=(ro+d*tb).xy;
 vec2 buv=vec2(-bp.x*side/(2.*half3.x),bp.y/(2.*half3.y))+.5;
 vec2 back=texture(label,buv).rg;
 col+=(ivory*back.r*.07+gold*back.g*.14)*step(0.,tb);
 // the near face: letters with real thickness
 for(int i=5;i>=0;i--){
  float z=side*(half3.z-.006-float(i)*.017), tl=(z-ro.z)/d.z; vec2 lq=(ro+d*tl).xy;
  vec2 tuv=vec2(lq.x*side/(2.*half3.x),lq.y/(2.*half3.y))+.5;
  vec2 m=texture(label,tuv).rg*step(0.,tl);
  if(i==0){ col=mix(col,ivory*(1.12+glowup*.35),m.r); col+=gold*m.g*(.55+glowup*.6); }
  else col=mix(col,gold*(.5-float(i)*.07),m.r*.92);
 }
 // bevel and sides in champagne metal
 float flatness=abs(n.z), edge=1.-smoothstep(.55,.999,flatness), wall=1.-smoothstep(.1,.5,flatness);
 vec3 metal=env(rf)*gold*(.85+.3*noise(p*vec3(8.,60.,8.)))+gold*.07;
 col=mix(col,metal,max(wall,edge*.55));
 col+=env(rf)*(fr*.8+.028)+gold*edge*(.16+glowup*.7);
 col+=ivory*exp(-pow((p.x+p.y*.55-mod(time*2.1,20.)+10.)*1.4,2.))*.05;
 vec4 clip=vp*vec4(eye+rd*at,1.); gl_FragDepth=clip.z/clip.w*.5+.5;
 o=vec4(col*cover,cover);
}`;

const COPY = `in vec2 uv; uniform sampler2D tex; out vec4 o; void main(){o=texture(tex,uv);}`;
const DOWN = `in vec2 uv; uniform sampler2D tex; uniform vec2 texel; uniform float cut; out vec4 o;
void main(){vec3 c=(texture(tex,uv+texel*vec2(-1,-1)).rgb+texture(tex,uv+texel*vec2(1,-1)).rgb+texture(tex,uv+texel*vec2(-1,1)).rgb+texture(tex,uv+texel*vec2(1,1)).rgb)*.25;
 if(cut>0.){float l=max(c.r,max(c.g,c.b)); c=min(c*max(l-cut,0.)/max(l,.001),vec3(8.));} o=vec4(c,1.);}`;
const UP = `in vec2 uv; uniform sampler2D tex; uniform vec2 texel; out vec4 o;
void main(){vec3 c=vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++)
 c+=texture(tex,uv+texel*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*.85,1.);}`;
const COMPOSE = `in vec2 uv; uniform sampler2D scene,glow; uniform float aberr,flash,time,amount,pull; uniform vec2 centre; out vec4 o;
void main(){vec2 c=uv-.5, off=c*(dot(c,c)*aberr+aberr*.025);
 vec3 col=vec3(texture(scene,uv-off).r,texture(scene,uv).g,texture(scene,uv+off).b)+texture(glow,uv).rgb*amount;
 if(pull>.001){vec2 d=uv-centre; float near=exp(-length(d)*2.6); vec3 s=vec3(0.);
  for(int i=0;i<14;i++){float k=float(i)/13., an=pull*near*(.55+k*.35), ca=cos(an), sa=sin(an);
   s+=texture(scene,centre+mat2(ca,sa,-sa,ca)*d*(1.-k*pull*.24)).rgb;}
  col=mix(col,s/14.+texture(glow,uv).rgb*amount,min(pull*1.4,1.))*(1.+pull*.25); col*=1.-pull*smoothstep(.2,.75,length(uv-.5))*.7;}
 float streak=0.; for(int i=-10;i<=10;i++){vec3 g=texture(glow,uv+vec2(float(i)*.022,0.)).rgb; streak+=max(g.r,max(g.g,g.b))*(1.-abs(float(i))/11.);}
 col+=vec3(.86,.69,.45)*streak*.018;
 col=1.-exp(-col*1.45); col=mix(col,col*col*(3.-2.*col),.28); col*=1.-dot(c,c)*.62;
 col+=(fract(sin(dot(uv*vec2(1187.,961.)+fract(time)*43.,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;
 o=vec4(mix(col,vec3(.97,.93,.85),flash),1.);}`;

function program(vs, fs) {
  const p = gl.createProgram();
  [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n" + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error("shader: " + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  });
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) console.error("link: " + gl.getProgramInfoLog(p));
  const loc = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const u = gl.getActiveUniform(p, i);
    loc[u.name.replace("[0]", "")] = [gl.getUniformLocation(p, u.name), u.type];
  }
  return { p, loc };
}
function use(prog, values) { gl.useProgram(prog.p); set(prog, values); }
function set(prog, values) {
  for (const k in values) {
    if (!prog.loc[k]) continue;
    const [at, type] = prog.loc[k], v = values[k];
    if (type === gl.FLOAT) gl.uniform1f(at, v);
    else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, v);
    else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, v);
    else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, v);
    else gl.uniform1i(at, v);
  }
}
function texture(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
function target(w, h, depth) {
  const tex = gl.createTexture(), fbo = gl.createFramebuffer();
  texture(0, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, HDR ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, HDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
  [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let rb = null;
  if (depth) { rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); }
  return { w, h, tex, fbo, rb };
}
function smoothTarget(w, h) {                      // anti-aliased surface that everything is drawn on
  const format = HDR ? gl.RGBA16F : gl.RGBA8, can = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES);
  const samples = Math.min(4, can && can[0] || 0), fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const buffers = [[format, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, at]) => {
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, rb); return rb;
  });
  return { w, h, fbo, buffers };
}
function resolve() {
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, RT.ms.fbo); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, RT.scene.fbo);
  gl.blitFramebuffer(0, 0, RT.ms.w, RT.ms.h, 0, 0, RT.ms.w, RT.ms.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
}
const into = t => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); };
const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };

let G = {}, empty, RT = null, labels = [];
function vao(buffers) {
  const v = gl.createVertexArray(); gl.bindVertexArray(v);
  buffers.forEach(({ data, attrs, stride, divisor }) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    attrs.forEach(([at, size, offset]) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4); if (divisor) gl.vertexAttribDivisor(at, divisor); });
  });
  gl.bindVertexArray(null); return v;
}
function torusMesh(tube) {
  const out = [], A = 160, B = 20, at = (i, j) => {
    const a = i / A * 6.28318530718, b = j / B * 6.28318530718, c = Math.cos(b), r = 1 + tube * c;
    out.push(r * Math.cos(a), r * Math.sin(a), tube * Math.sin(b), c * Math.cos(a), c * Math.sin(a), Math.sin(b));
  };
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { at(i, j); at(i + 1, j); at(i + 1, j + 1); at(i, j); at(i + 1, j + 1); at(i, j + 1); }
  return { n: A * B * 6, v: vao([{ data: new Float32Array(out), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]] }]) };
}
/* ---------- shapes ---------- */
function mesh(out) { return { n: out.length / 6, v: vao([{ data: new Float32Array(out), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]] }]) }; }
function surface(U, V, at) {                       // at(u, v) -> [position, normal]
  const out = [];
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++)
    [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]].forEach(([a, b]) => out.push(...at(a / U, b / V).flat()));
  return mesh(out);
}
function cylinderMesh() { return surface(28, 1, (u, v) => { const c = Math.cos(u * 6.2832), s = Math.sin(u * 6.2832); return [[c, v, s], [c, 0, s]]; }); }
function ballMesh() { return surface(32, 20, (u, v) => { const a = u * 6.2832, b = (v - .5) * 3.14159, p = [Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b)]; return [p, p]; }); }
function blockMesh(r = .07) {                      // a cube with soft edges
  const steps = [-.5, -.5 + r * .3, -.5 + r, .5 - r, .5 - r * .3, .5], out = [];
  [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(([ax, sg]) => {
    const at = (i, j) => {
      const p = [0, 0, 0]; p[ax] = sg * .5; p[(ax + 1) % 3] = steps[i]; p[(ax + 2) % 3] = steps[j];
      const core = p.map(v => clamp(v, -.5 + r, .5 - r)), n = norm(sub(p, core));
      return [...add(core, mul(n, r)), ...n];
    };
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]].forEach(([a, b]) => out.push(...at(a, b)));
  });
  return mesh(out);
}
function gearMesh(teeth, R) {
  const out = [], M = teeth * 16, d = .28, inner = R * .7;
  const at = k => { const a = k / M * 6.28318530718, c = Math.cos(a), s = Math.sin(a), r = R + .24 * clamp(Math.sin(a * teeth) * 2.4, -1, 1); return { c, s, r }; };
  const quad = (a, b, c, e, n1, n2 = n1) => out.push(...a, ...n1, ...b, ...n2, ...c, ...n2, ...a, ...n1, ...c, ...n2, ...e, ...n1);
  for (let k = 0; k < M; k++) {
    const p = at(k), q = at(k + 1), o = (v, r, z) => [v.c * r, v.s * r, z];
    [d, -d].forEach(z => quad(o(p, inner, z), o(q, inner, z), o(q, q.r, z), o(p, p.r, z), [0, 0, Math.sign(z)]));
    const edge = norm([q.s * q.r - p.s * p.r, -(q.c * q.r - p.c * p.r), 0]);
    quad(o(p, p.r, -d), o(q, q.r, -d), o(q, q.r, d), o(p, p.r, d), edge);
    quad(o(p, inner, -d), o(q, inner, -d), o(q, inner, d), o(p, inner, d), [-p.c, -p.s, 0], [-q.c, -q.s, 0]);
  }
  return mesh(out);
}
function knotMesh() {
  const path = u => { const t = u * 6.28318530718, r = 2.7 + 1.1 * Math.cos(3 * t); return mul([r * Math.cos(2 * t), r * Math.sin(2 * t), 1.6 * Math.sin(3 * t)], .68); };
  return surface(360, 24, (u, v) => {
    const c = path(u), g = norm(sub(path(u + .001), c)), n = norm(cross(g, [0, 0, 1])), b = cross(g, n), a = v * 6.28318530718;
    const nn = add(mul(n, Math.cos(a)), mul(b, Math.sin(a)));
    return [add(c, mul(nn, .36)), nn];
  });
}

function build() {
  G.space = program(FULL, SPACE); G.points = program(POINTS_V, POINTS_F);
  G.warp = program(WARP_V, FLAT_F); G.block = program(BLOCK_V, BLOCK_F); G.torus = program(TORUS_V, TORUS_F);
  G.metal = program(METAL_V, METAL_F);
  G.panel = program(PANEL_V, PANEL_F); G.copy = program(FULL, COPY); G.down = program(FULL, DOWN);
  G.up = program(FULL, UP); G.holeCopy = program(FULL, HOLE_COPY); G.compose = program(FULL, COMPOSE);
  empty = gl.createVertexArray();
  const COUNT = laptop ? 46000 : 20000, seeds = new Float32Array(COUNT * 4).map(Math.random);
  G.count = COUNT; G.seeds = vao([{ data: seeds, stride: 4, attrs: [[0, 4, 0]] }]);
  const lines = new Float32Array(900 * 8);
  for (let i = 0; i < 900; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; lines.set(s, i * 8); lines.set(s, i * 8 + 4); }
  G.lines = vao([{ data: lines, stride: 4, attrs: [[0, 4, 0]] }]);
  const cube = [];
  [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(([ax, sg]) => {
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
      if (sg < 0) [a, b] = [b, a];
      const p = [0, 0, 0], n = [0, 0, 0]; p[ax] = sg * .5; p[(ax + 1) % 3] = a * .5; p[(ax + 2) % 3] = b * .5; n[ax] = sg; cube.push(...p, ...n); });
  });
  G.blocks = laptop ? 700 : 340;
  const inst = new Float32Array(G.blocks * 4);
  for (let i = 0; i < G.blocks; i++) inst.set([Math.random() * 6.2832, 28 + Math.pow(Math.random(), 1.4) * 42, Math.random(), Math.random()], i * 4);
  G.cube = vao([{ data: new Float32Array(cube), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]] }, { data: inst, stride: 4, attrs: [[2, 4, 0]], divisor: 1 }]);
  G.box = mesh(cube);
  G.ringThin = torusMesh(.004); G.ringFat = torusMesh(.085);
  G.cyl = cylinderMesh(); G.ball = ballMesh(); G.tile = blockMesh(); G.knot = knotMesh();
  G.gearBig = gearMesh(16, 2); G.gearSmall = gearMesh(9, 1.1);
}

function resize() {
  W = innerWidth; H = innerHeight;
  fx.width = W; fx.height = H;
  rain = Array.from({ length: Math.ceil(W / 18) }, () => Math.random() * -H);
  if (!gl) return;
  const k = Math.min(devicePixelRatio || 1, 2.5) * quality;
  const w = canvas.width = Math.max(2, Math.round(W * k)), h = canvas.height = Math.max(2, Math.round(H * k));
  if (RT) { [RT.scene, RT.hole, ...RT.soft, ...RT.bloom].forEach(t => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }); gl.deleteFramebuffer(RT.ms.fbo); RT.ms.buffers.forEach(b => gl.deleteRenderbuffer(b)); }
  const part = d => target(Math.max(1, w >> d), Math.max(1, h >> d));
  RT = { ms: smoothTarget(w, h), scene: target(w, h), hole: target(w, h), soft: [part(1), part(2), part(3)], bloom: [part(1), part(2), part(3), part(4), part(5)] };
}

/* the names set into the glass: red = lettering, green = fine gold linework */
function makeLabels() {
  if (!gl) return;
  labels.forEach(t => gl.deleteTexture(t));
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic");
  labels = rooms.map((room, i) => {
    const c = document.createElement("canvas"); c.width = 2048; c.height = 1286;
    const x = c.getContext("2d"), font = (w, s) => `${w} ${s}px Unbounded, "Avenir Next", system-ui, sans-serif`;
    x.fillStyle = "#000"; x.fillRect(0, 0, 2048, 1286); x.globalCompositeOperation = "lighter";
    const line = (a, b, d, e, w = 3, k = 255) => { x.strokeStyle = `rgb(0,${k},0)`; x.lineWidth = w; x.beginPath(); x.moveTo(a, b); x.lineTo(d, e); x.stroke(); };
    x.strokeStyle = "rgb(0,170,0)"; x.lineWidth = 3; x.beginPath(); x.roundRect(78, 78, 1892, 1130, 58); x.stroke();
    x.strokeStyle = "rgb(0,70,0)"; x.lineWidth = 2; x.beginPath(); x.roundRect(100, 100, 1848, 1086, 40); x.stroke();
    x.save(); x.beginPath(); x.roundRect(102, 102, 1844, 1082, 40); x.clip();
    for (let r = 250; r < 1100; r += 34) { x.strokeStyle = "rgb(0,22,0)"; x.lineWidth = 2; x.beginPath(); x.arc(2048, 1286, r, 0, 6.29); x.stroke(); }
    x.restore();
    for (let k = 0; k <= 60; k++) line(724 + k * 10, 1102, 724 + k * 10, k % 10 ? 1116 : 1130, 3, k % 10 ? 120 : 255);
    line(250, 200, 620, 200, 3, 130); line(1428, 200, 1798, 200, 3, 130);
    x.textBaseline = "middle"; x.textAlign = "center";
    x.fillStyle = "#f00"; x.font = font(400, 58); x.fillText(String(i + 1).padStart(2, "0"), 1024, 202);
    const words = room.name.split(" ");
    let size = 320; x.font = font(800, size);
    const wide = Math.max(...words.map(w => x.measureText(w).width));
    if (wide > 1650) x.font = font(800, size *= 1650 / wide);
    if (room.name === "BLACK BOX") { x.strokeStyle = "rgb(255,0,0)"; x.lineWidth = 12; x.beginPath(); x.arc(1024, 292, 26, Math.PI, 0); x.stroke(); x.fillRect(984, 292, 80, 56); }
    words.forEach((w, n) => x.fillText(w, 1024, (room.name === "BLACK BOX" ? 670 : 640) + (n - (words.length - 1) / 2) * size * 1.08));
    x.font = font(400, 54); x.fillText(room.sub.toUpperCase().split("").join("\u2009"), 1024, 1020);
    const t = gl.createTexture(); texture(1, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE));
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  });
}

/* ---------- camera ---------- */
function panelAt(i, t) {
  const a = i * TURN;
  return { a, center: [Math.sin(a) * RP, -i * DROP - 1.2 + Math.sin(t * .8 + i) * .12, Math.cos(a) * RP],
    right: [Math.cos(a), 0, -Math.sin(a)], normal: [Math.sin(a), 0, Math.cos(a)], half: [2.15, 1.35, .2] };
}
function spline(keys, k) {                         // smooth curve through [time, values...]
  let i = 0; while (i < keys.length - 2 && k > keys[i + 1][0]) i++;
  const a = keys[i], b = keys[i + 1], h = b[0] - a[0], s = clamp((k - a[0]) / h), s2 = s * s, s3 = s2 * s;
  return a.slice(1).map((v, j) => {
    const slope = n => n <= 0 || n >= keys.length - 1 ? 0 : (keys[n + 1][j + 1] - keys[n - 1][j + 1]) / (keys[n + 1][0] - keys[n - 1][0]);
    return (2 * s3 - 3 * s2 + 1) * v + (s3 - 2 * s2 + s) * h * slope(i) + (3 * s2 - 2 * s3) * b[j + 1] + (s3 - s2) * h * slope(i + 1);
  });
}
function holeOnScreen() {
  const d = sub([0, HY, 0], cam.eye), z = dot(d, cam.f), k = smooth((z / (Math.hypot(...d) || 1) - .2) * 2);
  if (k <= 0) return [.5, .5];
  return [mix(.5, clamp(.5 + .5 * dot(d, cam.r) / z / (cam.tan * W / H)), k), mix(.5, clamp(.5 + .5 * dot(d, cam.u) / z / cam.tan), k)];
}
function moveCamera(t) {
  let eye, look, roll = 0;
  if (P < 1) {                                    // one unbroken flight: past the black hole, down to the first room
    const k = clamp(P), a0 = Math.PI - view.yaw, turn = 6.28318530718, end = turn * Math.ceil((a0 + 2.6) / turn);
    const [a, rad, y, ly, lean] = spline([
      [0, a0, view.dist * Math.cos(view.pitch), HY + view.dist * Math.sin(view.pitch), HY, -.22],
      [.36, a0 + (end - a0) * .3, 5, HY + 1.3, HY - .4, .25],
      [.64, a0 + (end - a0) * .6, 4.6, HY - 6, HY - 20, .5],
      [1, end + spinOff, RC, .6, 0, 0]], k);
    eye = [Math.sin(a) * rad, y, Math.cos(a) * rad]; look = [0, ly, 0]; roll = lean; cam.focal = mix(1.25 * view.size, 1.25, smooth(k)) * (1 - pull * .4);   // the view stretches
    roll += pull * .3;
  } else {                                        // down the spiral
    const u = P - 1, n = N();
    let a, rad = RC, y, ly;
    if (u <= n - 1) { const i = Math.floor(u), v = i + smooth(u - i); a = v * TURN; y = -v * DROP + .6; ly = -v * DROP; roll = Math.sin((u - i) * Math.PI) * -.09; }
    else { const k = smooth(u - (n - 1)); a = (n - 1) * TURN + k * 1.4; rad = mix(RC, 22, k); y = mix(-(n - 1) * DROP + .6, endY() + 2.6, k); ly = mix(-(n - 1) * DROP, endY() + 3.6, k); }
    a += spinOff;
    eye = [Math.sin(a) * rad, y + Math.sin(t * .5) * .18 * smooth(u * 3), Math.cos(a) * rad];
    look = [0, ly, 0]; cam.focal = 1.25;
    if (zoomK > .001 && zoom >= 0) {
      const p = panelAt(zoom, t), tanX = W / (2 * Math.min(W, H) * cam.focal);
      const close = add(p.center, mul(p.normal, Math.max(p.half[0] / (tanX * .84), p.half[1] / (tanX * H / W * .66)))), k = smooth(zoomK);
      eye = add(mul(eye, 1 - k), mul(close, k)); look = add(mul(look, 1 - k), mul(p.center, k)); roll *= 1 - k;
    }
  }
  if (P >= 1) cam.focal *= 1 - pull * .4;
  eye = add(eye, mul([Math.sin(t * 37), Math.sin(t * 43), Math.sin(t * 31)], pull * pull * .025 * calm));
  const f = norm(sub(look, eye)); let r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const free = smooth((P - .5) * 2) * (1 - zoomK * .8);   // mouse look
  eye = add(eye, add(mul(r, aim.x * 2.4 * free), mul(u, -aim.y * 1.5 * free)));
  if (!opts.motion) roll = 0;
  const c = Math.cos(roll), s = Math.sin(roll), F = norm(sub(look, eye));
  r = norm(cross(F, [0, 1, 0])); u = cross(r, F);
  [r, u] = [add(mul(r, c), mul(u, s)), add(mul(u, c), mul(r, -s))];
  Object.assign(cam, { eye, f: F, r, u, tan: H / (2 * Math.min(W, H) * cam.focal) });
  const sx = 1 / (cam.tan * W / H), sy = 1 / cam.tan, A = -1.0005, B = -.20005;
  const tx = -dot(r, eye), ty = -dot(u, eye), tz = dot(F, eye);
  cam.vp.set([sx * r[0], sy * u[0], -A * F[0], F[0], sx * r[1], sy * u[1], -A * F[1], F[1], sx * r[2], sy * u[2], -A * F[2], F[2], sx * tx, sy * ty, A * tz + B, -tz]);
}
function toScreen(p) {
  const m = cam.vp, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
  if (w <= .1) return null;
  return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w + 1) * W / 2, (1 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) * H / 2];
}
function pick(x, y, t) {                         // which glass card is under the mouse
  if (!inside || P < .8 || P > N() + .3) return -1;
  let best = -1, near = 1e9;
  rooms.forEach((_, i) => {
    const p = panelAt(i, t), toEye = sub(cam.eye, p.center);
    const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => toScreen(add(p.center, add(mul(p.right, a * p.half[0]), [0, b * p.half[1], 0]))));
    if (q.includes(null)) return;
    let plus = 0, minus = 0;
    q.forEach((a, k) => { const b = q[(k + 1) % 4], s = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); s > 0 ? plus++ : minus++; });
    const d = Math.hypot(...toEye);
    if ((!plus || !minus) && d < near) { near = d; best = i; }
  });
  return best;
}


/* ---------- draw one frame ---------- */
function model(pos, ry, rx, s) {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx);
  return new Float32Array([cy * s, 0, -sy * s, 0, sy * sx * s, cx * s, cy * sx * s, 0, sy * cx * s, -sx * s, cy * cx * s, 0, ...pos, 1]);
}
const basis = (x, y, z, p) => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]);
const spinY = (v, a) => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], v[2] * Math.cos(a) - v[0] * Math.sin(a)];
const spinX = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
const spinZ = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];
const rand = n => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };
function solid(shape, m, base, extra) {
  set(G.metal, { model: m, base, edges: 0, band: 0, mirror: 0, alpha: 1, ...extra });
  gl.bindVertexArray(shape.v); gl.drawArrays(gl.TRIANGLES, 0, shape.n);
}
function rod(a, b, r, base) {
  const y = sub(b, a), d = norm(y), x = norm(cross(d, Math.abs(d[1]) < .9 ? [0, 1, 0] : [1, 0, 0])), z = cross(x, d);
  solid(G.cyl, basis(mul(x, r), y, mul(z, r), a), base);
}
const ball = (p, r, base) => solid(G.ball, basis([r, 0, 0], [0, r, 0], [0, 0, r], p), base);

/* one solid sculpture per room, all of them always standing there */
function sculpture(shape, c, face, t) {
  const place = v => add(c, spinY(v, face));
  if (shape === 6) {                               // black box: a sealed cube with a shackle that lifts when open
    const turn = v => add(c, spinY(spinX(v, .42), t * .22)), lift = vaultKey ? .55 : 0;
    const q = Array.from({ length: 8 }, (_, i) => turn([i & 1 ? 1.35 : -1.35, i & 2 ? 1.05 : -1.65, i & 4 ? 1.35 : -1.35]));
    q.forEach((p, i) => { ball(p, .16, IVORY); [1, 2, 4].forEach(b => { if (!(i & b)) rod(p, q[i | b], .09, GOLD); }); });
    ball(turn([0, -.3, 0]), 1.05, ONYX);
    const arc = Array.from({ length: 9 }, (_, i) => turn([-Math.cos(i * Math.PI / 8) * .8, 1.7 + lift + Math.sin(i * Math.PI / 8) * .8, 0]));
    arc.slice(1).forEach((p, i) => rod(arc[i], p, .13, GOLD));
    rod(turn([-.8, 1.05, 0]), arc[0], .13, GOLD); rod(turn([.8, 1.05 + lift, 0]), arc[8], .13, GOLD);
    return;
  }
  if (shape === 0) {                               // code lab: a turning four-dimensional cube
    const P4 = Array.from({ length: 16 }, (_, i) => {
      let [x, y, z, w] = [1, 2, 4, 8].map(b => i & b ? 1 : -1);
      const a = t * .35, b = t * .23;
      [x, w] = [x * Math.cos(a) - w * Math.sin(a), x * Math.sin(a) + w * Math.cos(a)];
      [z, w] = [z * Math.cos(b) - w * Math.sin(b), z * Math.sin(b) + w * Math.cos(b)];
      return add(c, spinX(spinY(mul([x, y, z], 3.3 / (3.1 - w)), t * .2), .35));
    });
    for (let i = 0; i < 16; i++) { ball(P4[i], .15, IVORY); [1, 2, 4, 8].forEach(b => { if (!(i & b)) rod(P4[i], P4[i | b], .055, GOLD); }); }
  } else if (shape === 1) {                        // workshop: two meshing gears
    [[G.gearBig, [-.85, -.55, 0], t * .45, 2, GOLD], [G.gearSmall, [1.6, 1.75, 0], -t * .45 * 16 / 9 + .17, 1.1, ONYX]].forEach(([gear, at, a, R, colour]) => {
      const x = spinY(spinZ([1, 0, 0], a), face), y = spinY(spinZ([0, 1, 0], a), face), z = spinY([0, 0, 1], face), o = place(at);
      solid(gear, basis(x, y, z, o), colour);
      for (let k = 0; k < 6; k++) { const d = add(mul(x, Math.cos(k * 1.0472)), mul(y, Math.sin(k * 1.0472))); rod(add(o, mul(d, R * .2)), add(o, mul(d, R * .72)), .09, colour === ONYX ? GOLD : ONYX); }
      solid(G.ball, basis(mul(x, R * .27), mul(y, R * .27), mul(z, .34), o), IVORY);
    });
  } else if (shape === 2) {                        // print room: a knot being printed
    const a = face + t * .18;
    solid(G.knot, basis(spinY([1, 0, 0], a), [0, 1, 0], spinY([0, 0, 1], a), c), GOLD, { band: 1, bandY: c[1] - 3 + (t * .5) % 6 });
  } else if (shape === 3) {                        // app bay: a globe of tiles
    for (let i = 0; i < 42; i++) {
      const y = 1 - (i + .5) / 21, r = Math.sqrt(1 - y * y), a = i * 2.39996 + t * .22;
      const d = [Math.cos(a) * r, y, Math.sin(a) * r], x = norm(cross([0, 1, 0], d)), up = cross(d, x), lift = 2.55 + .14 * Math.sin(t * 1.3 + i * 1.7);
      const tone = i % 7 === 0 ? IVORY : i % 3 === 0 ? GOLD : ONYX;
      solid(G.tile, basis(mul(x, .62), mul(up, .62), mul(d, .15), add(c, mul(d, lift))), tone, { edges: tone === ONYX ? 1 : 0 });
    }
  } else if (shape === 4) {                        // cargo: drifting crates
    for (let i = 0; i < 8; i++) {
      const o = [(rand(i + 1) - .5) * 5.5, (rand(i + 11) - .5) * 4.6 + Math.sin(t * .7 + i * 2) * .25, (rand(i + 23) - .5) * 3.2];
      const s = .7 + rand(i + 31) * .8, ry = t * (rand(i) - .5) + i, rz = t * .15 + i * 2;
      const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => mul(spinY(spinZ(spinY(v, ry), rz), face), s));
      solid(G.tile, basis(x, y, z, place(o)), i % 4 === 1 ? GOLD : ONYX, { edges: i % 4 === 1 ? 0 : 1 });
    }
  } else {                                         // guest dock: a small station
    const tilt = v => add(c, spinY(spinX(v, -.42), face + t * .22));
    const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(v => sub(tilt(v), c));
    solid(G.ringFat, basis(mul(x, 2.8), mul(z, 2.8), mul(y, 2.8), c), GOLD);
    solid(G.ringFat, basis(mul(x, 1.55), mul(z, 1.55), mul(y, 1.55), c), ONYX);
    for (let k = 0; k < 4; k++) { const e = [Math.cos(k * 1.5708), 0, Math.sin(k * 1.5708)]; rod(tilt(mul(e, .6)), tilt(mul(e, 2.7)), .07, IVORY); ball(tilt(mul(e, 2.8)), .3, ONYX); }
    ball(c, .72, IVORY); rod(tilt([0, -2.4, 0]), tilt([0, 2.4, 0]), .09, GOLD); ball(tilt([0, 2.4, 0]), .22, GOLD); ball(tilt([0, -2.4, 0]), .22, GOLD);
  }
}
function points(values, count) {
  if (!opts.fx) return;
  set(G.points, { center: [0, 0, 0], face: 0, mirror: 0, ...values });
  gl.drawArrays(gl.POINTS, 0, Math.min(G.count, Math.round(count)));
}
function ring(shape, values) {
  set(G.torus, { mirror: 0, ...values }); gl.bindVertexArray(shape.v); gl.drawArrays(gl.TRIANGLES, 0, shape.n);
}
function draw(t, speed) {
  if (!gl) return;
  const px = canvas.height / (2 * cam.tan), warp = clamp(speed * .1 + pull * .3, 0, .5);
  const mx = mouse.x / W * 2 - 1, my = 1 - mouse.y / H * 2;
  const rayD = laptop || drag ? norm(add(cam.f, add(mul(cam.r, mx * cam.tan * W / H), mul(cam.u, my * cam.tan)))) : mul(cam.f, -1);
  const eyes = { vp: cam.vp, eye: cam.eye, F: cam.f, R: cam.r, U: cam.u, focal: cam.focal, time: t % 900, holeY: HY };
  const floorY = endY() - 1.4, faceEnd = (N() - 1) * TURN + 1.4, heart = [0, endY() + 4, 0];

  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  into(RT.hole); use(G.space, { ...eyes, hole: [0, HY, 0], res: [RT.hole.w, RT.hole.h], pull, red: view.red, power: view.power, spin: view.spin % 600 }); full();
  into(RT.ms); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  texture(0, RT.hole.tex); gl.enable(gl.DEPTH_TEST);
  use(G.holeCopy, { ...eyes, tex: 0, hole: [0, HY, 0], lens: [cam.tan * W / H, cam.tan] }); full();

  // solid things
  use(G.block, { ...eyes, span: -endY() }); gl.bindVertexArray(G.cube); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, G.blocks);
  if (inside) {
    use(G.metal, { ...eyes, floorY });
    rooms.forEach((room, i) => sculpture(room.shape, [0, -i * DROP + 1.5, 0], i * TURN, t));
    solid(G.ringFat, model(heart, faceEnd, 0, 5.2), GOLD);
  }

  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);   // light
  use(G.points, { ...eyes, rayD, px, burst, pull, red: view.red, span: -endY() - 6, floorY, tint: GOLD });
  gl.bindVertexArray(G.seeds);
  points({ kind: 0, size: .045, bright: .8 }, G.count * .55);
  points({ kind: 3, size: .07, bright: .42 }, G.count * .08);
  if (inside) {
    points({ kind: 1, size: .055, bright: .34 }, G.count * .55);
    points({ kind: 4, size: .075, bright: .5 }, G.count);
    [0, 1].forEach(mirror => points({ kind: 2, center: heart, face: faceEnd, mirror, size: .06, bright: .65 }, G.count * .3));
    use(G.torus, { ...eyes, floorY });
    ring(G.ringFat, { model: model(heart, faceEnd, 0, 5.2), tint: GOLD, mirror: 1, alpha: .22 });
    ring(G.ringThin, { model: model(heart, faceEnd + Math.sin(t * .3) * .5, t * .25, 6.6), tint: GOLD, alpha: .8 });
    rooms.forEach((_, i) => {
      const near = smooth(1 - Math.abs(P - 1 - i));
      if (station === i + 1 && pulse > 0) ring(G.ringThin, { model: model([0, -i * DROP + 1.5, 0], i * TURN, 0, 4.1 + (1 - pulse * pulse) * 4), tint: GOLD, alpha: pulse * pulse * .5 });
      ring(G.ringThin, { model: model([0, -i * DROP - 2.6, 0], 0, Math.PI / 2 + Math.sin(t * .4 + i) * .08, 5.6 + near * .3), tint: GOLD, alpha: .4 + near * .45 });
      ring(G.ringThin, { model: model([0, -i * DROP + 1.5, 0], t * .12 + i, 1.2 + t * .08, 4.1), tint: IVORY, alpha: .2 });
    });
  }
  if (warp > .02) { gl.disable(gl.DEPTH_TEST); use(G.warp, { ...eyes, warp, pull, hole: [0, HY, 0] }); gl.bindVertexArray(G.lines); gl.drawArrays(gl.LINES, 0, 1800); }
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  resolve();

  if (inside) {                                    // the glass rooms
    let from = RT.scene;
    use(G.down, { tex: 0, cut: 0 });
    RT.soft.forEach(to => { into(to); texture(0, from.tex); set(G.down, { texel: [1 / from.w, 1 / from.h] }); full(); from = to; });
    into(RT.ms); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    use(G.panel, { ...eyes, blur: 0, label: 1, res: [RT.ms.w, RT.ms.h], pix: 2 * cam.tan / canvas.height });
    texture(0, RT.soft[1].tex); gl.bindVertexArray(G.box.v);
    const over = pick(mouse.x, mouse.y, t);
    rooms.map((_, i) => ({ i, p: panelAt(i, t) }))
      .sort((a, b) => Math.hypot(...sub(cam.eye, b.p.center)) - Math.hypot(...sub(cam.eye, a.p.center)))
      .forEach(({ i, p }) => {
        texture(1, labels[i]);
        set(G.panel, { center: p.center, right: p.right, normal: p.normal, half3: p.half, glowup: over === i ? 1 : 0 });
        gl.drawArrays(gl.TRIANGLES, 0, 36);
      });
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    resolve();
  }

  let from = RT.scene;                             // glow
  use(G.down, { tex: 0 });
  RT.bloom.forEach((to, i) => { into(to); texture(0, from.tex); set(G.down, { texel: [1 / from.w, 1 / from.h], cut: i ? 0 : .72 }); full(); from = to; });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(G.up, { tex: 0 });
  for (let i = RT.bloom.length - 1; i > 0; i--) { const small = RT.bloom[i]; into(RT.bloom[i - 1]); texture(0, small.tex); set(G.up, { texel: [1 / small.w, 1 / small.h] }); full(); }
  gl.disable(gl.BLEND);
  into(null); texture(0, RT.scene.tex); texture(1, RT.bloom[0].tex);
  use(G.compose, { scene: 0, glow: 1, time: t % 100, amount: opts.fx ? .52 : .12, aberr: .0025 + warp * .03, flash: clamp(flash), pull, centre: holeOnScreen() });
  full();
}

/* ---------- 2D layer: comet cursor, typed sparks, code rain ---------- */
const fx = $("fx"), ctx = fx.getContext("2d");
let dust = [], tail = [], rain = [], orb = { x: W * .8, y: H * .25 };
function sparks(x, y, n, speed, color) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * speed;
    dust.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color }); }
}
function orbitLetter() {
  dust.push({ orbit: true, a: Math.random() * 6.28, r: Math.min(W, H) * (.34 + Math.random() * .08), flat: .45 + view.pitch * .4, life: 1, color: "#e8d2a8" });
}
function overlay(t) {
  ctx.clearRect(0, 0, W, H);
  if (raining) {
    ctx.font = "14px monospace";
    rain.forEach((y, i) => {
      for (let k = 0; k < 9; k++) { ctx.fillStyle = `rgba(216,181,122,${.7 - k * .075})`; ctx.fillText(Math.random().toString(36)[2] || "0", i * 18, y - k * 16); }
      rain[i] = y > H + 140 ? 0 : y + 14;
    });
  }
  dust = dust.filter(d => d.life > 0);
  dust.forEach(d => {
    if (d.orbit) { d.a += .035; if (d.fall) { d.r *= .95; d.a += .12; d.life -= .015; }
      d.x = W / 2 + Math.cos(d.a) * d.r; d.y = H / 2 + Math.sin(d.a) * d.r * d.flat; }
    else { d.x += d.vx; d.y += d.vy; d.life -= .012; }
    ctx.globalAlpha = Math.max(d.life, 0); ctx.fillStyle = d.color; ctx.beginPath(); ctx.arc(d.x, d.y, 2.2, 0, 6.29); ctx.fill();
  });
  ctx.globalAlpha = 1;
  let tx = mouse.x, ty = mouse.y;
  if (t - mouse.last > 3) { if (inside) { tail = []; return; } tx = W / 2 + Math.cos(t / 1.9) * W * .36; ty = H / 2 + Math.sin(t / 1.3) * H * .3; }
  orb.x += (tx - orb.x) * .12; orb.y += (ty - orb.y) * .12;
  tail.push([orb.x, orb.y]); if (tail.length > 20) tail.shift();
  tail.forEach(([x, y], i) => { ctx.fillStyle = `rgba(216,181,122,${i / 34})`; ctx.beginPath(); ctx.arc(x, y, i / 5, 0, 6.29); ctx.fill(); });
  ctx.shadowBlur = 18; ctx.shadowColor = "#d8b57a"; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(orb.x, orb.y, 3, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0;
}

/* ---------- text on top of the world ---------- */
let shown = -1;
function hud() {
  const n = N(), world = inside ? clamp((P - .75) * 4) * clamp((n + .7 - P) * 2.5) * (1 - zoomK) : 0;
  $("arrival").style.opacity = inside ? clamp(1 - P * 6) : 0;
  $("index").style.opacity = world; $("station").style.opacity = world;
  $("index").classList.toggle("live", world > .5);
  $("finale").style.opacity = inside ? clamp((P - (n + .55)) * 2.6) : 0;
  $("note").style.opacity = smooth(zoomK);
  const i = clamp(Math.round(P - 1), 0, n - 1);
  if (i !== shown) {
    shown = i; const room = rooms[i];
    if (calm === 1) $("station").animate([{ translate: "0 14px", filter: "blur(8px)" }, { translate: "0 0", filter: "blur(0)" }], { duration: 700, easing: "cubic-bezier(.2,.8,.2,1)" });
    $("count").textContent = String(i + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0");
    $("about").textContent = room.sub;
    [...$("index").children].forEach((li, k) => li.classList.toggle("on", k === i));
  }
}
function setRooms(name) {
  rooms = name === "gozt" ? ROOMS : ROOMS.slice(-2);   // friends see the locked vault and their dock
  shown = -1; $("index").textContent = "";
  rooms.forEach((room, i) => {
    const li = document.createElement("li"); li.textContent = room.name;
    li.style.setProperty("--c", `rgb(${room.color.map(v => Math.round(120 + v * 135))})`);
    li.onclick = () => go(i + 1); $("index").appendChild(li);
  });
  makeLabels();
}

/* ---------- travel ---------- */
function go(to) {
  if (!inside) return;
  to = clamp(to, 0, END()); dir = Math.sign(to - T) || 1;
  T = anchor = to; zoom = -1; lastInput = performance.now();
}
function nudge(amount) {                          // wheel or finger: follow, then settle on a station
  const now = performance.now();
  if (now - lastInput > 180) anchor = Math.round(T);
  lastInput = now; dir = Math.sign(amount) || dir;
  T = clamp(clamp(T + amount, anchor - 1, anchor + 1), 0, END());
}
let station = 0, fell = false;
function frame(ms) {
  const step = ms - last, dt = Math.min(.05, step / 1000 || .016), t = ms / 1000; last = ms;
  if (isOpen("view") || isOpen("find")) return requestAnimationFrame(frame);   // rest the scene behind overlays
  if (autoQ && step > 30 && step < 400) { if (++slow > 90 && quality > .75) { quality = Math.max(.75, quality * .88); slow = 0; resize(); } } else slow = Math.max(0, slow - 1);
  if (inside && !drag && ms - lastInput > 180 && T !== Math.round(T)) T = clamp(dir > 0 ? Math.ceil(T - .12) : Math.floor(T + .12), 0, END());
  const stiff = P < 1 || T < 1 ? 2.6 : 11;        // smooth spring motion
  if (!(inside && !drag && T === 1 && P < .98)) {
  vel += (stiff * (T - P) - 2 * Math.sqrt(stiff) * vel) * dt; P += vel * dt;
  }
  if (Math.abs(T - P) < .0005 && Math.abs(vel) < .002) { P = T; vel = 0; }
  if (inside && !drag && T === 1 && P < .98) {
    if (!fall) fall = { from: P, k: 0 };
    fall.k = Math.min(1, fall.k + dt / (4.2 * (1 - fall.from * .6)));
    const k = fall.k, next = mix(fall.from, 1, k * k * k * (10 - 15 * k + 6 * k * k));
    vel = (next - P) / dt; P = next;
    if (k === 1) { vel = 0; fall = null; }
  } else fall = null;
  const speed = Math.abs(vel);
  suck += (suckGoal - suck) * Math.min(1, dt * (suckGoal ? 1.3 : 1.8));
  if (dive) { dive.k = Math.min(1, dive.k + dt / 2.2); view.dist = view.goal = mix(dive.from, 2.5, dive.k * dive.k * dive.k); }
  pull = Math.max(suck, inside && P < 1 ? smooth(P / .55) * smooth((1 - P) / .4) : 0) * calm;

  view.dist += (view.goal - view.dist) * Math.min(1, dt * 1.6);
  view.size += (view.sizeGoal - view.size) * Math.min(1, dt * 3);
  view.power += ((charging ? 1 : hover ? .3 : 0) - view.power) * Math.min(1, dt * 2.5);
  view.spin += dt * (pull * 7 + (inside ? 2.6 : 1.4 + view.power * 6));
  const drift = inside && opts.motion ? Math.sin(t / 7) * .45 : 0;
  view.yaw += (aim.yaw + aim.x * .25 + drift - view.yaw) * Math.min(1, dt * 3);
  view.pitch += (aim.pitch + aim.y * .14 - view.pitch) * Math.min(1, dt * 3);
  zoomK += ((zoom >= 0 ? 1 : 0) - zoomK) * Math.min(1, dt * 4);
  if (!drag) spinOff *= Math.exp(-dt * 1.4);
  flash *= Math.exp(-dt * 3); burst *= Math.exp(-dt * 2);

  if ((P > .45) !== fell) { fell = P > .45; if (inside) plunge(); }
  const s = Math.round(P); if (s !== station) { station = s; if (inside && s >= 1) { arrive(s); pulse = 1; offer(s - 1); } }
  pulse = Math.max(0, pulse - dt * .7);
  travelNoise(speed);
  moveCamera(t); draw(t, speed); overlay(t); hud();
  requestAnimationFrame(frame);
}
let last = 0, slow = 0;

/* ---------- sound (made in the browser) ---------- */
let audio, volume, muted = false, hall, rush;
function sound() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
  volume = audio.createGain(); volume.gain.value = 0; volume.connect(audio.destination);
  volume.gain.linearRampToValueAtTime(muted ? 0 : .12, audio.currentTime + 3);
  [55, 82.6, 110.4, 164.2].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; g.gain.value = .6 / (i + 1); o.connect(g); g.connect(volume); o.start(); });
  const s = audio.createBufferSource(), band = audio.createBiquadFilter();   // wind of travel
  s.buffer = noiseBuffer(3); s.loop = true; band.type = "bandpass"; band.Q.value = .8; band.frequency.value = 420;
  rush = audio.createGain(); rush.gain.value = 0; s.connect(band); band.connect(rush); rush.connect(audio.destination); s.start();
}
function noiseBuffer(seconds, fade = 0) {
  const n = audio.sampleRate * seconds, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, fade);
  return b;
}
function travelNoise(speed) { if (rush) rush.gain.setTargetAtTime(muted ? 0 : Math.min(speed * .11, .2), audio.currentTime, .1); }
function space() {                                // huge echoing room
  if (hall) return hall;
  hall = audio.createConvolver(); hall.buffer = noiseBuffer(4, 3);
  const g = audio.createGain(); g.gain.value = .55; hall.connect(g); g.connect(audio.destination);
  return hall;
}
function voice(type, from, to, delay, rise, fall, level) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + rise + fall);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + rise);
  g.gain.exponentialRampToValueAtTime(.0001, t + rise + fall);
  o.connect(g); g.connect(audio.destination); g.connect(space()); o.start(t); o.stop(t + rise + fall + .1);
}
function wind(length, from, to, level) {
  if (!audio || muted) return;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), t = audio.currentTime;
  s.buffer = noiseBuffer(length); f.type = "bandpass"; f.Q.value = 3;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + length * .65);
  g.gain.exponentialRampToValueAtTime(.0001, t + length);
  s.connect(f); f.connect(g); g.connect(audio.destination); g.connect(space()); s.start(t);
}
function awaken() { voice("sine", 70, 36, 0, .05, 2.6, .5); wind(1.8, 120, 900, .12); }
function portal() {                               // riser, impact, ghost choir
  wind(2.4, 90, 3200, .35); voice("sawtooth", 36, 110, 0, 2.3, .2, .08); voice("sine", 95, 28, 2.4, .02, 3.5, .7);
  [73.4, 110, 146.8, 174.6, 220, 329.6].forEach((f, i) => [-.6, .6].forEach(d =>
    voice(i < 2 ? "sawtooth" : "triangle", f + d, f + d * 3, 2.4 + i * .18, 2.2, 5, i < 2 ? .022 : .045)));
}
function plunge() { wind(1.6, 70, 2600, .4); voice("sine", 110, 26, 0, .35, 3, .6); }
function arrive(i) {
  const f = [73.4, 82.4, 98, 110, 130.8, 146.8, 164.8][i % 7];
  voice("sine", f, f, 0, .15, 2.6, .16); voice("triangle", f * 3, f * 3.01, .1, .5, 2.4, .035); wind(1.2, 180, 1100, .1);
}
$("mute").onclick = () => { sound(); muted = !muted; volume.gain.cancelScheduledValues(audio.currentTime);
  volume.gain.setValueAtTime(muted ? 0 : .12, audio.currentTime); $("mute").textContent = muted ? "SOUND OFF" : "SOUND ON"; };

/* ---------- mouse, touch, keys ---------- */
let holdTimer;
function press() {
  sound(); if (busy || token || charging || !gate.classList.contains("off")) return;
  charging = true; view.goal = 11; core.classList.add("holding");
  holdTimer = setTimeout(() => {
    release(); view.goal = 12; aim.pitch = .34; gate.classList.remove("off"); hint.classList.add("off"); awaken(); keyBox.focus();
  }, 1200);
}
function release() {
  if (!charging) return;
  clearTimeout(holdTimer); charging = false; core.classList.remove("holding");
  if (gate.classList.contains("off") && !token) view.goal = 15;
}
function pointAt(e) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.last = performance.now() / 1000; if (opts.motion) { aim.x = e.clientX / W - .5; aim.y = e.clientY / H - .5; } }
addEventListener("pointerdown", e => {
  sound(); pointAt(e); activity();
  if (e.button === 2 || e.target.closest("input, li, button:not(#core), #vault, #room, #view, #find, #chat, #orb, #balloon")) return;
  drag = { x: e.clientX, y: e.clientY, yaw: aim.yaw, pitch: aim.pitch, T: Math.round(T), spin: spinOff, moved: false, axis: "" };
  if (e.target === core) press();
});
addEventListener("pointermove", e => {
  pointAt(e); activity(); hover = e.target === core;
  if (!drag) { document.body.style.cursor = pick(mouse.x, mouse.y, last / 1000) >= 0 ? "pointer" : ""; return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 10) return;
  if (!drag.moved) { drag.moved = true; drag.axis = Math.abs(dy) > Math.abs(dx) ? "y" : "x"; release(); }
  if (!inside) { aim.yaw = drag.yaw - dx / W * 4; aim.pitch = clamp(drag.pitch + dy / H * 2, .05, 1.25); }
  else if (drag.axis === "y") { zoom = -1; anchor = drag.T; const next = clamp(drag.T - dy / H * 1.8, Math.max(0, drag.T - 1), Math.min(END(), drag.T + 1)); dir = Math.sign(next - T) || dir; T = next; lastInput = performance.now(); }
  else spinOff = drag.spin - dx / W * 3;
});
addEventListener("pointerup", e => {
  if (drag && !drag.moved && inside) {
    const i = pick(e.clientX, e.clientY, last / 1000);
    if (zoom >= 0) zoom = -1;
    else if (i >= 0 && Math.abs(P - 1 - i) < .25) { zoom = i; enterRoom(i); arrive(i + 1); }
    else if (i >= 0) go(i + 1);
    else if (P < .2) go(1);
  }
  drag = null; release();
});
addEventListener("pointercancel", () => { drag = null; release(); });
addEventListener("contextmenu", e => { e.preventDefault(); if (panelOpen()) return; if (zoom >= 0) zoom = -1; else if (inside) go(Math.round(T) - 1); });
addEventListener("wheel", e => {
  activity(); if (panelOpen() || e.target.closest?.("#chat")) return;          // let the file list scroll
  e.preventDefault(); if (!inside || vaultOpen()) return;
  if (zoom >= 0) { zoom = -1; lastInput = performance.now(); anchor = Math.round(T); return; }
  nudge(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -110, 110) * .0028);
}, { passive: false });
addEventListener("keydown", e => {
  activity();
  if (e.target.closest?.("#chat")) { if (e.key === "Escape") setMode("orb"); return; }
  if (panelOpen()) { if (e.key === "Escape") isOpen("view") ? closeView() : isOpen("find") ? closeFind() : isOpen("chat") && !$("chat").classList.contains("mini") ? setMode("orb") : closeRoom(); return; }
  if (vaultOpen()) { if (e.key === "Escape") closeVault(); return; }
  if (e.key === "Escape") { if (zoom >= 0) zoom = -1; else leave(); return; }
  if (inside && ["ArrowDown", "PageDown", "ArrowRight"].includes(e.key)) go(Math.round(T) + 1);
  if (inside && ["ArrowUp", "PageUp", "ArrowLeft"].includes(e.key)) go(Math.round(T) - 1);
  if (e.code === "Space" && !e.repeat && !inside && gate.classList.contains("off")) { e.preventDefault(); press(); }
});
addEventListener("keyup", e => { if (e.code === "Space") release(); });
keyBox.addEventListener("input", () => { orbitLetter(); activity(); });

/* ---------- unlock ---------- */
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
async function login(key) {
  const name = key.split("-")[0].toLowerCase();
  if (!/^[a-z0-9]+$/.test(name) || !key.includes("-")) return { status: 400, code: "key_format" };
  const res = await fetch(SUPABASE_URL + "/auth/v1/token?grant_type=password", {
    method: "POST", headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email: name + DOMAIN, password: key })
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, name, data: res.ok ? body : null, code: body.error_code || body.message || "" };
}
gate.addEventListener("submit", async e => {
  e.preventDefault();
  const key = keyBox.value.trim();
  if (busy || !key) return;
  busy = true; keyBox.blur(); msg.textContent = "reading signal"; raining = true;
  dust.forEach(d => d.fall = true);
  let out;
  try { [out] = await Promise.all([login(key), wait(1500)]); }
  catch { out = { status: 0, code: "" }; }
  raining = false; keyBox.value = "";
  if (out.data) return enter(out.name, out.data.access_token);
  msg.textContent = "";
  if (out.code === "invalid_credentials") return reject();
  refuse(keyBox, out.code === "key_format" ? "use name-secretwords" : out.status === 429 ? "too many tries · wait" : out.status ? "sign-in failed" : "no connection");
  busy = false;
});
function reject() {
  fails++; voice("sawtooth", 90, 40, 0, .02, 1.2, .2); navigator.vibrate?.(150);
  burst = fails > 1 ? 1.4 : .7; sparks(W / 2, H / 2, 90, 7, fails > 1 ? "#ff5a4d" : "#e8d2a8");
  if (fails >= 3) return seal(Date.now() + 60000);
  if (fails === 2) { view.red = 1; document.body.classList.add("alarm"); gate.classList.add("push");
    setTimeout(() => { view.red = 0; document.body.classList.remove("alarm"); gate.classList.remove("push"); }, 1600); }
  refuse(keyBox, fails === 1 ? "wrong passkey" : "wrong · one try left");
  busy = false;
}
/* the 60s seal is for style; Supabase's own limits are the real protection */
function seal(until) {
  busy = true; view.sizeGoal = .08; view.red = 1; document.body.classList.add("alarm");
  gate.classList.add("off"); hint.classList.add("off");
  try { localStorage.setItem("seal", until); } catch {}
  const tick = () => {
    const s = Math.ceil((until - Date.now()) / 1000);
    if (s > 0) { msg.textContent = `event horizon sealed · ${s}s`; return setTimeout(tick, 250); }
    fails = 0; busy = false; view.sizeGoal = 1; view.red = 0; document.body.classList.remove("alarm");
    msg.textContent = ""; hint.classList.remove("off");
  };
  tick();
}

/* ---------- black box ----------
   The vault passkey is never stored. It becomes an AES-GCM key (PBKDF2); only a random salt and an
   encrypted test value are saved. Encrypt future files with vaultKey and a fresh random iv each. */
let vaultKey = null, vaultMeta = null, vaultBusy = false, dive = null;
const CHECK = "GOzT BLACK BOX", ROUNDS = 600000;
const b64 = a => btoa(String.fromCharCode(...new Uint8Array(a))), raw = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const vaultOpen = () => !$("vault").classList.contains("off");
const account = body => fetch(SUPABASE_URL + "/auth/v1/user", { method: body ? "PUT" : "GET",
  headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: body && JSON.stringify(body) })
  .then(r => { if (!r.ok) throw r.status; return r.json(); });
/* protected table (see vault.sql): the account can read its row and create it once, never change it */
const table = row => fetch(SUPABASE_URL + "/rest/v1/vault" + (row ? "" : "?select=v,iter,salt,iv,test"), { method: row ? "POST" : "GET",
  headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: row && JSON.stringify(row) })
  .then(r => { if (!r.ok) throw r.status; return row ? null : r.json(); });
const toRow = m => ({ v: m.v, iter: m.iter, salt: m.salt, iv: m.iv, test: m.check });
let legacy = false;                                // check data still in the account profile
async function loadVault() {
  const [row] = await table();                     // any failure throws, so it never looks like "no vault yet"
  const old = (await account()).user_metadata?.vault || null;
  legacy = !!old;
  return row ? { v: row.v, iter: row.iter, salt: row.salt, iv: row.iv, check: row.test } : old;
}
async function moveVault(meta) {                   // copy unchanged, confirm, only then remove the old copy
  let [row] = await table();
  if (!row) { await table(toRow(meta)); [row] = await table(); }
  if (row && Object.entries(toRow(meta)).every(([k, v]) => row[k] === v)) await account({ data: { vault: null } });
}
async function derive(pass, salt, iterations) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass.normalize()), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function refuse(box, reason) { box.value = ""; box.placeholder = reason; box.classList.add("refused"); }
function calmBox(box) { box.placeholder = box.dataset.hint; box.classList.remove("refused"); }
document.querySelectorAll("input").forEach(box => { box.dataset.hint = box.placeholder; box.addEventListener("input", () => calmBox(box)); });
function granted() { const g = $("granted"); g.classList.remove("show"); void g.offsetWidth; g.classList.add("show"); }
function closeVault() { $("vault").classList.add("off"); ["vkey", "vkey2"].forEach(id => { $(id).value = ""; calmBox($(id)); }); }
const openNote = () => openRoom("BLACK BOX");
async function enterRoom(i) {
  const room = rooms[i].name, note = $("note"), mine = run;
  if (room !== "BLACK BOX") { note.textContent = ""; return setTimeout(() => { if (mine === run && zoom === i) openRoom(room); }, 500); }
  if (rooms.length !== ROOMS.length) return note.textContent = "private vault · locked · owner only";
  if (vaultKey) return openNote();
  note.textContent = "private vault · checking";
  try { vaultMeta = await loadVault(); }
  catch (e) { return note.textContent = e === 401 ? "session ended · lock and sign in again" : typeof e === "number" ? "vault storage is not ready" : "no connection"; }
  if (mine !== run || zoom !== i) return;
  note.textContent = "private vault";
  $("vsub").textContent = vaultMeta ? "enter the vault passkey" : "create a passkey. if you forget it, it cannot be recovered, and files locked with it are lost";
  $("vkey2").hidden = !!vaultMeta; $("vault").classList.remove("off"); $("vkey").focus();
}
$("vclose").onclick = closeVault;
$("vform").addEventListener("submit", async e => {
  e.preventDefault(); activity();
  const box = $("vkey"), again = $("vkey2"), pass = box.value, mine = run;
  if (vaultBusy || !pass) return;
  if (!vaultMeta && pass.length < 12) return refuse(box, "use 12 characters or more");
  if (!vaultMeta && again.value !== pass) return refuse(again, "passkeys do not match");
  vaultBusy = true; $("vsub").textContent = "reading signal";
  try {
    const salt = vaultMeta ? raw(vaultMeta.salt) : crypto.getRandomValues(new Uint8Array(16));
    const key = await derive(pass, salt, vaultMeta?.iter || ROUNDS);
    if (vaultMeta) {
      const text = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw(vaultMeta.iv) }, key, raw(vaultMeta.check));
      if (new TextDecoder().decode(text) !== CHECK) throw new Error("check");
    } else {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const check = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(CHECK));
      if (mine !== run) return;
      await table(toRow({ v: 1, iter: ROUNDS, salt: b64(salt), iv: b64(iv), check: b64(check) }));
    }
    if (mine !== run || !vaultOpen()) return;
    vaultKey = key; closeVault(); granted(); openNote();
    if (legacy && vaultMeta) moveVault(vaultMeta).catch(() => {});   // retried at the next unlock if it fails
  } catch (err) {
    refuse(box, err?.name === "OperationError" ? "wrong passkey" : err === 401 ? "session ended" : "could not open · try again");
    $("vsub").textContent = vaultMeta ? "enter the vault passkey" : "a forgotten passkey cannot be recovered";
  } finally { vaultBusy = false; }
});

/* ---------- files ----------
   Supabase rules are the real lock: only the owner can delete; friends can only add to guest/.
   BLACK BOX names and contents are encrypted here, before they leave the device. */
const FOLDERS = { "CODE LAB": "code", "WORKSHOP": "workshop", "PRINT ROOM": "print", "APP BAY": "apps", "CARGO": "cargo", "BLACK BOX": "box", "GUEST DOCK": "guest" };
const MAX = 100 * 1024 * 1024, PART = 45 * 1024 * 1024;   // the free plan takes 50 MB per object
const STORE = SUPABASE_URL + "/storage/v1/object";
let me = "", folder = "", files = [], sending = null, listing = 0;
const auth = more => ({ apikey: SUPABASE_KEY, Authorization: "Bearer " + token, ...more });
const isOpen = id => !$(id).classList.contains("off");
const panelOpen = () => isOpen("room") || isOpen("view") || isOpen("find") || (isOpen("chat") && !$("chat").classList.contains("mini"));
const say = text => $("rstat").textContent = text;
const why = e => e === 401 || e === 403 ? "not allowed, or session ended. lock and sign in again" : e === 409 ? "already there" : e === 413 ? "too large" : typeof e === "number" ? "storage error " + e : "no connection";
const pack = bytes => { let s = ""; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unpack = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
const sizeText = n => n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(1) + " MB";
async function seal12(key, data, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return new Blob([iv, await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) }, key, data)]);
}
const open12 = (key, buf, aad) => crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12), additionalData: new TextEncoder().encode(aad) }, key, buf.slice(12));

async function listFolder(where, key) {
    const all = [];
    for (let offset = 0; ; offset += 1000) {
      const r = await fetch(STORE + "/list/vault", { method: "POST", headers: auth({ "Content-Type": "application/json" }),
        body: JSON.stringify({ prefix: where, limit: 1000, offset }) });
      if (!r.ok) throw r.status;
      const rows = await r.json(); all.push(...rows); if (rows.length < 1000) break;
    }
    const groups = new Map();
    all.filter(o => o.id).forEach(o => {
      const m = o.name.match(/^([a-z0-9]+)\.(\d+)\.([1-9]\d?)\.([\w-]+)$/);
      const [id, i, n, label] = m ? [m[1], +m[2], +m[3], m[4]] : [o.name, 0, 1, ""];
      const f = groups.get(id) || { id, n, label, raw: o.name, where, parts: [], size: 0, at: o.created_at || "" };
      f.parts[i] = where + "/" + o.name; f.size += o.metadata?.size || 0; groups.set(id, f);
    });
    const found = [...groups.values()];
    for (const f of found) {
      try {
        const bytes = unpack(f.label);
        f.name = new TextDecoder().decode(where === "box" ? await open12(key, bytes, f.id) : bytes) || f.raw;
      } catch { f.name = where === "box" ? "unreadable file" : f.raw; }
      f.whole = f.parts.filter(Boolean).length === f.n;
      if (where === "box") f.size = Math.max(0, f.size - 28 * f.parts.filter(Boolean).length);
    }
    return found.sort((a, b) => b.at.localeCompare(a.at));
}
async function loadFiles() {
  const mine = ++listing, where = folder, key = vaultKey;
  files = []; draw_files(); say("reading");
  try {
    const found = await listFolder(where, key);
    if (mine !== listing) return;
    files = found; say(""); draw_files();
  } catch (e) { if (mine === listing) say(why(e)); }
}

function button(text, act, cls = "") { const b = document.createElement("button"); b.type = "button"; b.textContent = text; b.className = cls; if (act) b.onclick = act; return b; }
function draw_files() {
  const list = $("flist"), want = $("rsearch").value.trim().toLowerCase();
  list.textContent = "";
  const shown = files.filter(f => f.name.toLowerCase().includes(want));
  shown.forEach(f => {
    const li = document.createElement("li"), info = document.createElement("div"), acts = document.createElement("span");
    const name = document.createElement("b"), meta = document.createElement("small");
    name.textContent = f.name; meta.textContent = sizeText(f.size) + (f.whole ? "" : " · incomplete");
    info.append(name, meta); li.append(info, acts);
    const normal = () => {
      acts.textContent = "";
      if (f.whole && kind(f)) acts.append(button("PREVIEW", () => preview(f)));
      if (f.whole) acts.append(button("GET", () => download(f)));
      if (me !== "gozt") return;                      // only the owner ever sees delete
      const del = button("HOLD TO DELETE", null, "hold"); let timer;
      const stop = () => { clearTimeout(timer); del.classList.remove("holding"); };
      const start = () => { stop(); del.classList.add("holding"); timer = setTimeout(ask, 900); };
      del.onpointerdown = start; del.onpointerup = del.onpointerleave = del.onpointercancel = stop;
      del.onkeydown = e => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) start(); }; del.onkeyup = stop;
      acts.append(del);
    };
    const ask = () => {
      acts.textContent = ""; meta.textContent = "delete forever?";
      acts.append(button("YES, DELETE", () => remove(f), "danger"), button("CANCEL", draw_files));
    };
    normal(); list.append(li);
  });
  if (!shown.length) { const li = document.createElement("li"); li.className = "empty"; li.textContent = files.length ? "nothing matches" : "no files here yet"; list.append(li); }
}

async function erase(paths) {
  const r = await fetch(STORE + "/vault", { method: "DELETE", headers: auth({ "Content-Type": "application/json" }), body: JSON.stringify({ prefixes: paths }) });
  if (!r.ok) throw r.status;
  if (!(await r.json()).length) throw 403;
}
async function remove(f) {
  if (me !== "gozt") return;
  say("deleting"); activity();
  try { await erase(f.parts.filter(Boolean)); await loadFiles(); say("deleted"); } catch (e) { say(why(e)); }
}

async function download(f, say = text => $("rstat").textContent = text) {
  const key = vaultKey, secret = f.where === "box", mine = run;
  try {
    const pieces = [];
    for (let i = 0; i < f.n; i++) {
      say(`downloading ${f.name} · ${i + 1}/${f.n}`); activity();
      const r = await fetch(STORE + "/authenticated/vault/" + f.parts[i], { headers: auth() });
      if (!r.ok) throw r.status;
      const buf = await r.arrayBuffer();
      pieces.push(secret ? await open12(key, buf, `${f.id}.${i}.${f.n}`) : buf);
      if (mine !== run) return;
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(pieces, { type: "application/octet-stream" }));
    a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    logUse("download", f);
    say("saved to your downloads");
  } catch (e) { say(why(e)); }
}

function send(path, body, progress) {
  return new Promise((ok, no) => {
    const x = sending = new XMLHttpRequest();
    x.open("POST", STORE + "/vault/" + path);
    Object.entries(auth({ "Content-Type": "application/octet-stream" })).forEach(([k, v]) => x.setRequestHeader(k, v));
    x.upload.onprogress = e => { activity(); progress(e.loaded / (e.total || 1)); };
    x.onload = () => x.status < 300 ? ok() : no(+(x.response?.match(/"statusCode":"?(\d{3})/)?.[1] || x.status));
    x.onerror = x.onabort = () => no("net");
    x.send(body);
  });
}
let uploading = false;
async function upload(list) {
  if (uploading || !list.length) return;
  const where = folder, key = vaultKey, mine = run;
  if (me !== "gozt" && where !== "guest") return;
  uploading = true; $("rup").disabled = true;
  let done = 0, problem = "", before = 0;
  const total = list.reduce((s, f) => s + (f.size > MAX ? 0 : f.size), 0) || 1;
  for (const file of list) {
    if (mine !== run) break;
    if (file.size > MAX) { problem = file.name + " is over 100 MB"; continue; }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), n = Math.max(1, Math.ceil(file.size / PART));
    const dot = file.name.lastIndexOf("."), ext = dot > 0 ? file.name.slice(dot).slice(0, 16) : "";
    const short = file.name.length > 120 ? file.name.slice(0, 120 - ext.length) + ext : file.name;
    const sent = [];
    try {
      let label = new TextEncoder().encode(short);
      if (where === "box") label = new Uint8Array(await (await seal12(key, label, id)).arrayBuffer());
      for (let i = 0; i < n; i++) {
        if (mine !== run) break;
        let body = file.slice(i * PART, (i + 1) * PART);
        if (where === "box") body = await seal12(key, await body.arrayBuffer(), `${id}.${i}.${n}`);
        const path = `${where}/${id}.${i}.${n}.${pack(label)}`;
        await send(path, body, f => { if (mine !== run) return; const all = (before + (i + f) / n * file.size) / total; say(`uploading ${short} · ${Math.round(all * 100)}%`); bar(all); });
        sent.push(path);
      }
      if (sent.length === n) done++;
      before += file.size;
    } catch (e) {
      problem = short + ": " + why(e);
      if (me === "gozt" && sent.length && mine === run) erase(sent).catch(() => {});
    }
  }
  bar(null); uploading = false; sending = null; $("rup").disabled = false; $("rfile").value = "";
  if (mine !== run) return;
  if (panelOpen() && folder === where) await loadFiles();
  say(problem || `${done} file${done === 1 ? "" : "s"} uploaded`);
}

function openRoom(name) {
  if (!token) return;
  folder = FOLDERS[name];
  $("rname").textContent = name; $("rsearch").value = ""; $("note").textContent = "";
  $("rup").hidden = me !== "gozt" && folder !== "guest";
  $("room").classList.remove("off");
  loadFiles();
}
function closeRoom() { $("room").classList.add("off"); listing++; zoom = -1; }
$("rclose").onclick = closeRoom;
$("rsearch").addEventListener("input", () => { draw_files(); activity(); });
$("rup").onclick = () => $("rfile").click();
$("rfile").addEventListener("change", () => upload([...$("rfile").files]));
$("flist").addEventListener("scroll", () => activity());

/* ---------- toggles ---------- */
[["tfx", "fx"], ["tmo", "motion"]].forEach(([id, k]) => {
  try { opts[k] = localStorage.getItem("opt-" + k) !== "0"; } catch {}
  const b = $(id), show = () => b.setAttribute("aria-checked", opts[k]);
  b.onclick = () => { opts[k] = !opts[k]; show(); if (!opts.motion) aim.x = aim.y = 0; try { localStorage.setItem("opt-" + k, opts[k] ? "1" : "0"); } catch {} };
  show();
});

/* ---------- welcome ---------- */
let run = 0, idle;
async function enter(name, access) {
  token = access; me = name; fails = 0; calmBox(keyBox); const mine = ++run;
  post("history", { action: "visit", room: "site", name: "signed in" }).catch(() => {});
  msg.textContent = ""; gate.classList.add("off"); hint.classList.add("off"); core.classList.add("off");
  setRooms(name); portal(); granted();
  await wait(700); if (mine !== run) return;
  dive = { from: view.dist, k: 0 }; suckGoal = 1;
  await wait(1700); if (mine !== run) return;
  $("veil").classList.add("on");
  await wait(600); if (mine !== run) return;
  dive = null; suck = suckGoal = 0; view.dist = 25; view.goal = 19; aim.pitch = .2;   // moved while the screen is dark
  P = T = vel = anchor = 0; inside = true; $("lock").classList.remove("off"); $("seek").classList.remove("off"); $("jbtn").classList.toggle("off", me !== "gozt"); activity(); if (me === "gozt") { setMode("orb"); readChat(); }
  $("veil").classList.remove("on");
  $("cue").textContent = laptop ? "scroll to fall in" : "swipe up to fall in";
  $("welcome").innerHTML = `<small>${name === "gozt" ? "Welcome back" : "Welcome"}</small><b>${name === "gozt" ? "GOzT" : name[0].toUpperCase() + name.slice(1)}</b>`;
  $("welcome").classList.add("show");
}
function leave() {
  if (token) fetch(SUPABASE_URL + "/auth/v1/logout?scope=local", { method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token } }).catch(() => {});
  if (inside) flash = 1;
  token = null; run++; vaultKey = null; closeVault(); closeRoom(); sending?.abort(); files = []; $("flist").textContent = ""; wipe(); dive = null; $("veil").classList.remove("on"); suckGoal = 0; fall = null; $("welcome").classList.remove("show"); busy = false; inside = false; zoom = -1; zoomK = 0; clearTimeout(idle);
  P = T = vel = anchor = 0; view.goal = 15; aim.yaw = 0; aim.pitch = .16; keyBox.value = "";
  gate.classList.add("off"); $("lock").classList.add("off"); $("seek").classList.add("off"); $("jbtn").classList.add("off"); core.classList.remove("off"); hint.classList.remove("off");
}
$("lock").onclick = leave;
function activity() {                             // auto-lock after 5 quiet minutes
  if (!token) return;
  clearTimeout(idle); idle = setTimeout(leave, 300000);
}

/* ---------- start ---------- */
addEventListener("resize", resize);
if (gl) build();
resize(); makeLabels();
if (document.fonts) Promise.all([400, 800].map(w => document.fonts.load(w + ' 100px Unbounded'))).then(makeLabels).catch(() => {});
try { const s = +localStorage.getItem("seal"); if (s > Date.now()) seal(s); } catch {}
requestAnimationFrame(frame);
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); msg.textContent = "3D paused by the device. refresh the page"; });

/* ---------- previews, search, drag and drop ----------
   Decrypted bytes and names live only in memory and are dropped on close and on lock. */
const TEXT = /\.(txt|md|json|js|mjs|ts|jsx|tsx|py|html?|css|c|h|cpp|hpp|ino|gcode|java|rs|go|sh|sql|csv|xml|ya?ml|toml|ini|log|scad|svg)$/i;
const kind = f => f.where === "print" && /\.stl$/i.test(f.name) ? (f.size <= 50e6 ? "stl" : "") : TEXT.test(f.name) && f.size <= 1048576 ? "text" : "";
let viewing = 0, finding = 0, abort = null, dropGl = null, found = [];

async function preview(f) {
  closeView();
  const mine = viewing, key = vaultKey, type = kind(f), ctl = abort = new AbortController();
  const tell = t => { if (mine === viewing) $("vstat").textContent = t; };
  $("vname").textContent = f.name; $("view").classList.remove("off"); tell("reading");
  try {
    const pieces = [];
    for (let i = 0; i < f.n; i++) {
      const r = await fetch(STORE + "/authenticated/vault/" + f.parts[i], { headers: auth(), signal: ctl.signal });
      if (!r.ok) throw r.status;
      const buf = await r.arrayBuffer();
      pieces.push(f.where === "box" ? await open12(key, buf, `${f.id}.${i}.${f.n}`) : buf);
      if (mine !== viewing) return;
    }
    const data = await new Blob(pieces).arrayBuffer();
    if (mine !== viewing) return;
    if (type === "text") {
      $("vtext").textContent = new TextDecoder().decode(data);       // textContent: never parsed as HTML
      $("vtext").hidden = $("vcopy").hidden = false; tell("");
    } else { $("vgl").hidden = false; showSTL(data); tell("drag to rotate · pinch or scroll to zoom"); }
    logUse("view", f);
  } catch (e) { tell(typeof e === "number" ? why(e) : "could not preview this file"); }
}
function closeView() {
  viewing++; abort?.abort(); dropGl?.(); dropGl = null;
  $("view").classList.add("off"); $("vtext").textContent = $("vname").textContent = $("vstat").textContent = "";
  $("vtext").hidden = $("vcopy").hidden = $("vgl").hidden = true; $("vcopy").textContent = "COPY";
}

function readSTL(data) {
  const view = new DataView(data), n = data.byteLength >= 84 ? view.getUint32(80, true) : 0;
  if (n && data.byteLength === 84 + n * 50) {                        // binary
    const p = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) p[t * 9 + k] = view.getFloat32(96 + t * 50 + k * 4, true);
    return p;
  }
  const out = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g, text = new TextDecoder().decode(data);
  for (let m; (m = re.exec(text));) out.push(+m[1], +m[2], +m[3]);
  return new Float32Array(out.slice(0, out.length - out.length % 9));
}
function showSTL(data) {
  const p = readSTL(data), lo = [1 / 0, 1 / 0, 1 / 0], hi = [-1 / 0, -1 / 0, -1 / 0];
  for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  if (!(size > 0 && size < Infinity)) throw new Error("empty");
  for (let i = 0; i < p.length; i++) p[i] = (p[i] - (lo[i % 3] + hi[i % 3]) / 2) * 2 / size;
  const old = $("vgl"), cv = old.cloneNode(); old.replaceWith(cv);    // a fresh context each time
  const g = cv.getContext("webgl2", { antialias: true });
  const prog = g.createProgram();
  [[g.VERTEX_SHADER, `#version 300 es
    in vec3 a; uniform vec2 rot, fit; uniform float zoom; out vec3 v;
    void main(){ float c=cos(rot.x), s=sin(rot.x), C=cos(rot.y), S=sin(rot.y);
      vec3 q=vec3(c*a.x-s*a.y, s*a.x+c*a.y, a.z);           // STL is z-up
      v=vec3(q.x, C*q.z-S*q.y, -S*q.z-C*q.y);
      gl_Position=vec4(v.xy*fit*zoom*.9, -v.z*.5, 1.); }`],
   [g.FRAGMENT_SHADER, `#version 300 es
    precision highp float; in vec3 v; out vec4 o;
    void main(){ vec3 n=normalize(cross(dFdx(v),dFdy(v))); float d=abs(dot(n,normalize(vec3(-.4,.6,.7)))), r=pow(d,24.);
      o=vec4(vec3(.13,.1,.06)+vec3(.72,.58,.37)*d+vec3(.95,.93,.89)*r*.5,1.); }`]
  ].forEach(([type, src]) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); g.attachShader(prog, s); });
  g.linkProgram(prog); g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, p, g.STATIC_DRAW);
  const at = g.getAttribLocation(prog, "a"), U = n => g.getUniformLocation(prog, n);
  g.enableVertexAttribArray(at); g.vertexAttribPointer(at, 3, g.FLOAT, false, 0, 0); g.enable(g.DEPTH_TEST);
  let yaw = .6, pitch = .5, zoom = 1, queued = 0;
  const count = p.length / 3, touches = new Map();
  const paint = () => {
    queued = 0;
    const k = Math.min(devicePixelRatio || 1, 2.5), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k), m = Math.min(w, h);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    g.viewport(0, 0, w, h); g.uniform2f(U("rot"), yaw, pitch); g.uniform2f(U("fit"), m / w, m / h); g.uniform1f(U("zoom"), zoom);
    g.drawArrays(g.TRIANGLES, 0, count);
  };
  const ask = () => { queued ||= requestAnimationFrame(paint); };   // draws only when something moves
  const scale = f => { zoom = Math.min(12, Math.max(.3, zoom * f)); ask(); };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); };
  cv.onpointerup = cv.onpointercancel = e => touches.delete(e.pointerId);
  cv.onpointermove = e => {
    const was = touches.get(e.pointerId); if (!was) return;
    activity();
    const other = [...touches].find(([id]) => id !== e.pointerId)?.[1];
    if (other) scale(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / (Math.hypot(was[0] - other[0], was[1] - other[1]) || 1));
    else { yaw += (e.clientX - was[0]) * .01; pitch = Math.min(1.57, Math.max(-1.57, pitch + (e.clientY - was[1]) * .01)); ask(); }
    touches.set(e.pointerId, [e.clientX, e.clientY]);
  };
  cv.onwheel = e => { activity(); scale(Math.exp(-e.deltaY * .0012)); };
  addEventListener("resize", ask); paint();
  dropGl = () => { cancelAnimationFrame(queued); removeEventListener("resize", ask); g.getExtension("WEBGL_lose_context")?.loseContext(); };
}

/* one search across every room this person may open */
function drawFound() {
  const list = $("slist"), want = $("sq").value.trim().toLowerCase(); list.textContent = "";
  found.filter(f => f.name.toLowerCase().includes(want)).forEach(f => {
    const li = document.createElement("li"), info = document.createElement("div"), acts = document.createElement("span");
    const name = document.createElement("b"), meta = document.createElement("small");
    name.textContent = f.name; meta.textContent = `${f.room} · ${sizeText(f.size)}${f.whole ? "" : " · incomplete"}`;
    if (f.whole && kind(f)) acts.append(button("PREVIEW", () => preview(f)));
    if (f.whole) acts.append(button("GET", () => download(f, t => $("sstat").textContent = t)));
    info.append(name, meta); li.append(info, acts); list.append(li);
  });
}
async function openFind() {
  if (!token) return;
  closeFind(); const mine = finding, key = vaultKey;
  $("find").classList.remove("off"); $("sstat").textContent = "reading";
  const rooms = Object.entries(FOLDERS).filter(([, w]) => me === "gozt" ? w !== "box" || key : w === "guest");
  const results = await Promise.allSettled(rooms.map(async ([room, w]) => (await listFolder(w, key)).map(f => ({ ...f, room }))));
  if (mine !== finding) return;
  found = results.flatMap(r => r.value || []);
  $("sstat").textContent = results.some(r => r.status === "rejected") ? "some rooms could not be read" : found.length ? "" : "no files yet";
  drawFound();
}
function closeFind() { finding++; found = []; $("find").classList.add("off"); $("sq").value = $("sstat").textContent = ""; $("slist").textContent = ""; }

function bar(part) { $("bar").hidden = part === null; $("bar").firstChild.style.width = (part || 0) * 100 + "%"; }
function wipe() { closeView(); closeFind(); closeChat(); $("rsearch").value = ""; bar(null); }

$("seek").onclick = openFind; $("sclose").onclick = closeFind; $("vx").onclick = closeView;
$("sq").addEventListener("input", () => { drawFound(); activity(); });
$("vcopy").onclick = () => navigator.clipboard.writeText($("vtext").textContent)
  .then(() => $("vcopy").textContent = "COPIED", () => $("vcopy").textContent = "COPY FAILED");

// a stray drop must never make the browser open the file and leave the site
const dropOk = e => e.target.closest?.("#rbox") && !isOpen("view") && !$("rup").hidden && !uploading;
["dragover", "drop"].forEach(type => addEventListener(type, e => {
  if (!e.dataTransfer?.types.includes("Files")) return;
  e.preventDefault(); const ok = dropOk(e);
  e.dataTransfer.dropEffect = ok ? "copy" : "none"; $("rbox").classList.toggle("over", !!ok && type === "dragover");
  if (ok && type === "drop") { activity(); upload([...e.dataTransfer.files]); }
}));
addEventListener("dragleave", e => { if (!e.relatedTarget) $("rbox").classList.remove("over"); });

/* ---------- history and the Jarvis chat (owner only; the database enforces it) ---------- */
const REST = SUPABASE_URL + "/rest/v1/";
const post = (table, row) => fetch(REST + table, { method: "POST",
  headers: auth({ "Content-Type": "application/json", Prefer: "return=minimal" }), body: JSON.stringify(row) });
function logUse(action, f) {                       // uploads and deletes are logged by the database itself
  post("history", { action, room: f.where, name: f.where === "box" ? "private file" : f.name.slice(0, 200) }).catch(() => {});
}
let talking = 0, poll, newest = 0, asked = 0, mode = "off", quiet, hush, offered = new Set();
const chatSay = text => $("cstat").textContent = text;
const MARK = /\[\[(go|open):(\w+)\]\]\s*/g;

/* three shapes: full panel, small floating window, glass bubble */
function setMode(next) {
  mode = next; const chat = $("chat"), box = chat.firstElementChild;
  chat.classList.toggle("off", next !== "full" && next !== "mini"); chat.classList.toggle("mini", next === "mini");
  $("orb").classList.toggle("off", next !== "orb"); $("pop").textContent = next === "mini" ? "EXPAND" : "POP OUT";
  if (next !== "mini") box.style.left = box.style.top = box.style.right = box.style.bottom = "";
  if (next !== "orb") { $("balloon").classList.add("off"); $("orb").classList.remove("news"); $("clist").scrollTop = $("clist").scrollHeight; }
  else $("cq").blur();
  stir();
}
function stir() {                                   // 30 quiet seconds: tuck away into the bubble
  clearTimeout(quiet);
  if (mode === "full" || mode === "mini") quiet = setTimeout(() => setMode("orb"), 30000);
}
function speak(text, act) {
  if (mode !== "orb") return;
  const b = $("balloon"); b.textContent = text.length > 140 ? text.slice(0, 137) + "…" : text;
  b.onclick = act || (() => setMode("mini")); b.classList.remove("off"); $("orb").classList.add("news");
  clearTimeout(hush); hush = setTimeout(() => { b.classList.add("off"); $("orb").classList.remove("news"); }, 8000);
}

/* moving around: he can only travel, open, search and lock */
function travel(i, open) {
  if (!inside || !rooms[i]) return;
  const mine = run, name = rooms[i].name;
  closeRoom(); closeFind(); closeView(); if (mode === "full") setMode("orb");
  offered.add(i); go(i + 1);
  if (open) setTimeout(() => { if (mine !== run || Math.round(T) !== i + 1) return; if (name === "BLACK BOX") { zoom = i; enterRoom(i); } else openRoom(name); }, 1800);
}
function offer(i) {
  if (mode !== "orb" || panelOpen() || !rooms[i] || offered.has(i)) return;
  offered.add(i); speak(`${rooms[i].name}. Shall I open it?`, () => travel(i, true));
}
const SAID = { code: "CODE LAB", "code lab": "CODE LAB", workshop: "WORKSHOP", print: "PRINT ROOM", "print room": "PRINT ROOM", apps: "APP BAY", "app bay": "APP BAY", cargo: "CARGO", "black box": "BLACK BOX", vault: "BLACK BOX", guest: "GUEST DOCK", "guest dock": "GUEST DOCK" };
function command(said) {                            // works even when the phone script is off
  const t = said.toLowerCase().replace(/^(hey |ok )?jarvis[,:]?\s*/, "").replace(/^(please |can you )/, "").replace(/( please)?[.!?]*$/, "");
  if (/^lock( up| the site| it)?$/.test(t)) { leave(); return true; }
  let m = t.match(/^(take me to|go to|open|show me|go)\s+(the |my )?(.+?)$/);
  const name = m && (SAID[m[3]] || SAID[m[3].replace(/ room$/, "")]);
  if (name) { const open = m[1] === "open" || m[1] === "show me"; travel(rooms.findIndex(r => r.name === name), open); speak(`${open ? "Opening" : "Taking you to"} ${name}.`); return true; }
  m = t.match(/^(search|find)( for)?\s+([\w.-]+( [\w.-]+)?)$/);
  if (m) { if (mode === "full") setMode("orb"); openFind(); $("sq").value = m[3]; return true; }
  return false;
}

async function readChat() {
  const mine = talking; clearTimeout(poll);
  try {
    const r = await fetch(REST + "chat?select=id,jarvis,body&order=id.desc&limit=60", { headers: auth() });
    if (!r.ok) throw r.status;
    const rows = (await r.json()).reverse();
    if (mine !== talking) return;
    const last = rows[rows.length - 1];
    if ((last?.id || 0) !== newest) {
      const before = newest; newest = last?.id || 0; asked = Date.now();
      $("clist").textContent = "";
      rows.forEach(m => { const li = document.createElement("li"); li.className = m.jarvis ? "him" : "me"; li.textContent = m.jarvis ? m.body.replace(MARK, "") : m.body; $("clist").append(li); });
      $("clist").scrollTop = $("clist").scrollHeight;
      if (before && last?.jarvis) {                 // only fresh replies speak or move him
        speak(last.body.replace(MARK, "")); stir();
        const [move] = last.body.matchAll(MARK);
        if (move) travel(rooms.findIndex(x => FOLDERS[x.name] === move[2]), move[1] === "open");
      }
    }
    chatSay(!last || last.jarvis ? "" : Date.now() - asked > 25000 ? "Jarvis is not answering. Is jarvis_web.py running on your phone?" : "Jarvis is thinking");
  } catch (e) { if (mine !== talking) return; chatSay(e === 404 ? "chat is not set up yet: run web.sql" : why(e)); }
  poll = setTimeout(readChat, mode === "orb" && !$("cstat").textContent ? 5000 : 2500);
}
function openChat() {
  if (!token || me !== "gozt") return;
  setMode("full"); activity(); readChat();
}
function closeChat() {                              // lock: everything goes
  talking++; clearTimeout(poll); clearTimeout(quiet); clearTimeout(hush); newest = 0; offered = new Set();
  setMode("off"); $("clist").textContent = $("cstat").textContent = $("balloon").textContent = ""; $("cq").value = "";
}
$("jbtn").onclick = openChat; $("cx").onclick = () => setMode("orb"); $("orb").onclick = () => { setMode("mini"); activity(); };
$("pop").onclick = () => setMode(mode === "mini" ? "full" : "mini");
$("cq").addEventListener("input", () => { activity(); stir(); });
$("chat").addEventListener("pointerdown", () => { activity(); stir(); });
let grip = null;
const head = $("chat").querySelector("header"), box = $("chat").firstElementChild;
head.addEventListener("pointerdown", e => {
  if (mode !== "mini" || e.target.closest("button")) return;
  const r = box.getBoundingClientRect(); grip = [e.clientX - r.left, e.clientY - r.top]; head.setPointerCapture(e.pointerId);
});
head.addEventListener("pointermove", e => {
  if (!grip) return;
  box.style.right = box.style.bottom = "auto";
  box.style.left = clamp(e.clientX - grip[0], 6, Math.max(6, innerWidth - box.offsetWidth - 6)) + "px";
  box.style.top = clamp(e.clientY - grip[1], 6, Math.max(6, innerHeight - box.offsetHeight - 6)) + "px";
  stir();
});
head.addEventListener("pointerup", () => grip = null); head.addEventListener("pointercancel", () => grip = null);
$("cform").addEventListener("submit", async e => {
  e.preventDefault();
  const body = $("cq").value.trim(); if (!body || me !== "gozt" || !token) return;
  $("cq").value = ""; activity(); stir();
  if (command(body)) return;
  try { const r = await post("chat", { body }); if (!r.ok) throw r.status; readChat(); }
  catch (e) { $("cq").value = body; chatSay(why(e)); }
});
