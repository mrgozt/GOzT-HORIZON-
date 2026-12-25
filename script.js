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

const ROOMS = [
  { name: "CODE LAB", sub: "scripts and source", color: [.22, .72, 1] },
  { name: "WORKSHOP", sub: "project files", color: [1, .52, .12] },
  { name: "FORGE", sub: "3D print files", color: [1, .16, .24] },
  { name: "APP BAY", sub: "apk files", color: [.18, 1, .58] },
  { name: "CARGO", sub: "everything else", color: [.6, .38, 1] },
  { name: "GUEST DOCK", sub: "shared with friends", color: [1, .78, .34] }
].map((r, shape) => ({ ...r, shape }));
let rooms = ROOMS;
const TURN = 1.9, DROP = 6, RC = 15, RP = 7;        // the spiral

/* ---------- state ---------- */
let W = innerWidth, H = innerHeight;
let inside = false, token = null, busy = false, charging = false, hover = false, drag = null;
let P = 0, T = 0, vel = 0, anchor = 0, dir = 1, lastInput = 0, zoom = -1, zoomK = 0, spinOff = 0, flash = 0, burst = 0;
let raining = false, quality = laptop ? 1 : .8, autoQ = true;
const view = { dist: 34, goal: 15, size: 1, sizeGoal: 1, red: 0, yaw: 0, pitch: .16, power: 0, spin: 0 };
const aim = { yaw: 0, pitch: .16, x: 0, y: 0 };
const mouse = { x: W * .8, y: H * .25, last: -9e9 };
const cam = { eye: [0, 2, -15], f: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tan: .4, focal: 1.25, vp: new Float32Array(16) };
const N = () => rooms.length, END = () => rooms.length + 1;
const endY = () => -(N() - 1) * DROP - 16;

/* ---------- WebGL ---------- */
const canvas = $("gl");
const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
if (!gl) msg.textContent = "this browser cannot show 3D (no WebGL 2)";
const HDR = gl && gl.getExtension("EXT_color_buffer_float");

const NOISE = `
float hash3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float noise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=.5;}return s;}
vec3 stars(vec3 d,float t){vec3 c=d*170.,i=floor(c);float h=hash3(i);if(h<.987)return vec3(0.);
 return mix(vec3(1.,.8,.6),vec3(.65,.82,1.),fract(h*91.))*smoothstep(.55,0.,length(fract(c)-.5))*(h-.987)*150.*(.65+.35*sin(t*2.+h*900.));}
`;
const FULL = `out vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

const HOLE = NOISE + `
in vec2 uv; out vec4 o;
uniform vec2 res; uniform vec3 eye,F,R,U; uniform float time,focal,red,power,spin;
void main(){
 vec2 q=(uv*res-.5*res)/min(res.x,res.y);
 vec3 p=eye, v=normalize(F*focal+q.x*R+q.y*U), h=cross(p,v); float h2=dot(h,h), far=length(eye)+9.;
 vec3 col=vec3(0.); float a=0.; bool eaten=false;
 for(int i=0;i<120;i++){
  float r2=dot(p,p), rr=sqrt(r2);
  if(rr<1.){eaten=true;break;}
  if(rr>far&&dot(p,v)>0.)break;
  float dt=clamp(rr*.085,.05,1.2);
  v+=-1.5*h2*p/(r2*r2*rr)*dt;
  vec3 n=p+v*dt;
  if(p.y*n.y<0.){
   vec3 x=mix(p,n,p.y/(p.y-n.y)); float d=length(x.xz);
   if(d>2.2&&d<10.){
    float an=atan(x.z,x.x)+spin*2.6/d;
    float tex=noise(vec3(d*3.2,cos(an)*3.,sin(an)*3.))*.6+noise(vec3(d*9.,cos(an)*7.,sin(an)*7.))*.4;
    float glow=smoothstep(2.2,2.8,d)*smoothstep(10.,3.5,d)*(.18+tex*tex*1.5);
    vec3 hot=mix(vec3(1.,.38,.06),vec3(1.,.93,.8),smoothstep(5.8,2.4,d));
    hot=mix(hot,vec3(1.,.04,.02),red);
    float beam=1.+.6*dot(normalize(vec3(-x.z,0.,x.x)),-normalize(v));
    col+=(1.-a)*hot*glow*beam*(1.6+power*2.2); a+=(1.-a)*clamp(glow*.85,0.,1.);
   }
  }
  p=n;
 }
 if(!eaten){vec3 d=normalize(v);
  float m=smoothstep(.5,.85,fbm(d*3.+vec3(time*.02,0.,0.)));
  col+=(1.-a)*(stars(d,time)+mix(vec3(.015,.03,.09),vec3(.13,.045,.015),noise(d*2.+4.))*m);}
 o=vec4(col,1.);
}`;

const SKY = NOISE + `
in vec2 uv; out vec4 o;
uniform vec2 res; uniform vec3 F,R,U,tint; uniform float time,focal;
void main(){
 vec2 q=(uv*res-.5*res)/min(res.x,res.y);
 vec3 v=normalize(F*focal+q.x*R+q.y*U);
 vec3 col=vec3(.002,.003,.009)+tint*.022*pow(1.-abs(v.y),2.);
 float n=fbm(v*2.6+vec3(0.,time*.018,0.)+fbm(v*4.-time*.025));
 col+=mix(tint,tint.brg,noise(v*1.7+9.))*smoothstep(.56,.92,n)*.11;
 col+=stars(v,time);
 float d=acos(clamp(v.y,-1.,1.));                 // the horizon you fell through, far above
 col+=vec3(1.,.6,.22)*exp(-pow((d-.2)*34.,2.))*1.4;
 o=vec4(col,1.);
}`;

const POINTS_V = `
layout(location=0) in vec4 s;
uniform mat4 vp; uniform vec3 eye,center,tint,rayD,pal[7];
uniform float time,kind,shape,px,size,bright,mirror,floorY,span,face,burst,red;
out vec3 vc;
const float TAU=6.2831853;
mat2 rot(float a){float c=cos(a),n=sin(a);return mat2(c,n,-n,c);}
float h1(float n){return fract(sin(n*91.7)*43758.5453);}
vec3 tesseract(){
 int e=int(s.x*31.999), ax=e/8, m=e-ax*8;
 float a=(m&1)==1?1.:-1., b=(m&2)==2?1.:-1., c=(m&4)==4?1.:-1., t=s.y*2.-1.;
 vec4 q=ax==0?vec4(t,a,b,c):ax==1?vec4(a,t,b,c):ax==2?vec4(a,b,t,c):vec4(a,b,c,t);
 q.xw=rot(time*.35)*q.xw; q.zw=rot(time*.23)*q.zw;
 vec3 p=q.xyz*(3.6/(3.1-q.w)); p.xz=rot(time*.2)*p.xz; p.yz=rot(.35)*p.yz;
 return p*2.;
}
vec3 gears(){
 bool little=s.w>.64; float teeth=little?9.:16., gr=little?1.7:3.1, a=s.x*TAU, r;
 if(s.y<.55) r=gr+.5*smoothstep(-.35,.35,sin(a*teeth));
 else if(s.y<.75) r=gr*.64;
 else if(s.y<.85) r=gr*.2;
 else {a=floor(s.x*6.)/6.*TAU; r=mix(gr*.2,gr*.64,fract(s.x*6.));}
 a+=little?-time*.5*16./9.:time*.5;
 vec3 p=vec3(cos(a)*r,sin(a)*r,s.z<.5?-.3:.3);
 if(fract(s.z*7.)<.18) p.z=(fract(s.z*43.)-.5)*.6;
 p.xy+=little?vec2(2.6,2.3):vec2(-1.3,-.9);
 return p;
}
vec3 knot(out float glow,out float seen){
 float t=s.x*TAU, r=2.7+1.1*cos(3.*t), dr=-3.3*sin(3.*t);
 vec3 c=vec3(r*cos(2.*t),r*sin(2.*t),1.6*sin(3.*t));
 vec3 g=normalize(vec3(dr*cos(2.*t)-2.*r*sin(2.*t),dr*sin(2.*t)+2.*r*cos(2.*t),4.8*cos(3.*t)));
 vec3 n=normalize(cross(g,vec3(0.,0.,1.))), b=cross(g,n);
 vec3 p=c+(n*cos(s.y*TAU)+b*sin(s.y*TAU))*.55;
 float line=mix(-4.4,4.4,fract(time*.08));
 seen=p.y<line?1.:.3; glow=smoothstep(.2,0.,abs(p.y-line))*2.5;
 return p;
}
vec3 apps(){
 float i=floor(s.x*42.), y=1.-(i+.5)/21., r=sqrt(max(0.,1.-y*y)), a=i*2.39996;
 vec3 d=vec3(cos(a)*r,y,sin(a)*r), t1=normalize(cross(d,vec3(.001,1.,0.))), t2=cross(d,t1);
 vec2 q=s.yz-.5;
 if(s.w<.7){ if(fract(s.w*17.)<.5) q.x=sign(q.x)*.5; else q.y=sign(q.y)*.5; }
 vec3 p=d*4.*(1.+.12*sin(time*1.6+i*1.7))+(t1*q.x+t2*q.y);
 p.xz=rot(time*.25)*p.xz; return p;
}
vec3 crates(){
 float i=floor(s.x*8.), k=floor(s.w*3.999), t=s.z*2.-1.;
 vec3 c=(vec3(h1(i+1.),h1(i+11.),h1(i+23.))-.5)*vec3(7.,6.5,4.);
 int ax=int(s.y*2.999); vec2 g=vec2(mod(k,2.)*2.-1.,floor(k/2.)*2.-1.);
 vec3 q=ax==0?vec3(t,g):ax==1?vec3(g.x,t,g.y):vec3(g,t);
 q*=(.8+h1(i+31.)*1.1)*.75;
 q.xz=rot(time*(h1(i)-.5)+i)*q.xz; q.xy=rot(time*.15+i*2.)*q.xy;
 c.y+=sin(time*.7+i*2.)*.35; return c+q;
}
vec3 dock(out float glow){
 vec3 p; glow=0.;
 if(s.w<.45){float a=s.x*TAU+time*.3,b=s.y*TAU; p=vec3(cos(a)*(3.9+.42*cos(b)),.42*sin(b),sin(a)*(3.9+.42*cos(b)));}
 else if(s.w<.58){float a=s.x*TAU+time*.3; p=vec3(cos(a)*2.3,(s.y-.5)*.1,sin(a)*2.3);}
 else if(s.w<.74){float a=floor(s.x*4.)*TAU/4.+time*.3,r=s.y*3.9; p=vec3(cos(a)*r,(s.z-.5)*.2,sin(a)*r);}
 else if(s.w<.86){p=normalize(s.xyz-.5)*.9;}
 else {float y=fract(s.y+time*.12)*11.-5.5,a=s.x*TAU; p=vec3(cos(a)*.18,y,sin(a)*.18); glow=step(.9,fract(y*.7-time*1.2));}
 p.yz=rot(-.45)*p.yz; return p;
}
vec3 galaxy(){
 float r=.2+pow(s.x,.8)*4.6, a=floor(s.y*4.)*TAU/4.+r*1.3+(s.z-.5)*.9*(1.-s.x*.5)-time*.5;
 return vec3(cos(a)*r,sin(a)*r,(s.w-.5)*.6*exp(-r*.4));
}
void main(){
 vec3 p=vec3(0.), col=tint; float a=1., glow=0.;
 if(kind<.5){                                   // dust spiralling into the black hole
  float r=3.+pow(s.x,1.7)*10., an=floor(s.y*3.)*TAU/3.+log(r)*3.+(s.z-.5)*1.3-time*5./pow(r,1.25);
  p=vec3(cos(an)*r,(s.w-.5)*.12*r*(.3+abs(s.z-.5)*2.),sin(an)*r)*(1.+burst*(.2+s.y*.7));
  col=mix(mix(vec3(1.,.45,.1),vec3(1.,.9,.75),smoothstep(9.,3.,r)),vec3(1.,.05,.02),red);
  a=.25+.75*smoothstep(13.,6.,r);
  vec3 d=p-eye; float len=length(d); d/=len; float tc=dot(-eye,d);
  if(tc>0.&&tc<len&&length(eye+d*tc)<2.6) a=0.;
 } else if(kind<1.5){                           // the core column of the spiral
  float y=mix(14.,-span,s.x), ph=max(0.,-y/6.), i0=min(floor(ph),5.);
  col=mix(pal[int(i0)],pal[int(i0)+1],clamp(ph-i0,0.,1.));
  if(s.w<.45){float an=y*.7+step(.5,s.y)*3.14159+time*.4, r=2.+sin(y*.4+time*.5)*.5+(s.z-.5)*.35;
   p=vec3(cos(an)*r,y+(fract(s.y*13.)-.5)*.2,sin(an)*r);}
  else {float an=s.z*TAU+y*.35+time*.12, r=pow(fract(s.y*7.),.7)*5.*(.12+.88*pow(abs(sin(y*.52+s.z*2.)),5.));
   p=vec3(cos(an)*r,y+sin(an*3.+time)*.35,sin(an)*r); col=mix(col,col.brg,.45*step(.7,fract(s.y*23.))); a=.5;}
 } else if(kind<2.5){                           // one 3D sculpture per room
  float seen=1.;
  if(shape<.5) p=tesseract(); else if(shape<1.5) p=gears(); else if(shape<2.5) p=knot(glow,seen);
  else if(shape<3.5) p=apps(); else if(shape<4.5) p=crates(); else if(shape<5.5) p=dock(glow); else p=galaxy();
  p+=(vec3(h1(s.x*7.1),h1(s.y*3.3),h1(s.z*5.7))-.5)*.07;
  p.xz=vec2(cos(face)*p.x+sin(face)*p.z,-sin(face)*p.x+cos(face)*p.z); p+=center;
  col=mix(tint,vec3(1.),.45*step(.9,h1(s.w*41.+s.x))); a=seen;
 } else if(kind<3.5){                           // floating dust, gives depth
  p=vec3((s.x-.5)*52.,mix(22.,-span-6.,s.y)+sin(time*.3+s.z*9.)*.6,(s.z-.5)*52.);
  col=mix(vec3(.8,.85,1.),tint,.4); a=.7;
 } else {                                       // water
  vec2 g=(s.xy-.5)*60.; float d=length(g);
  float w=.22*sin(d*1.5-time*1.8)+.12*sin(g.x*.8+time)+.08*sin(g.y*1.7-time*1.3);
  p=vec3(g.x,floorY+w,g.y); col=mix(tint*.7,vec3(1.),smoothstep(.15,.4,w)); a=.8*smoothstep(30.,9.,d);
 }
 vec3 off=p-eye; float along=dot(off,rayD); off-=rayD*along;   // the mouse pushes particles
 float push=along>0.?smoothstep(1.6,0.,length(off)):0.;
 p+=normalize(off+.0001)*push*1.3; col+=push*vec3(.6,.5,.4);
 if(mirror>.5){p.y=2.*floorY-p.y; p.x+=sin(p.y*4.+time*2.)*.14; a*=.32;}
 gl_Position=vp*vec4(p,1.);
 gl_PointSize=clamp(size*(.45+s.w*s.w*1.3)*px/max(gl_Position.w,.1),1.3,34.);
 vc=(col+glow*vec3(1.,.95,.9))*a*bright;
}`;
const POINTS_F = `in vec3 vc; out vec4 o; void main(){float d=length(gl_PointCoord-.5); float a=smoothstep(.5,.05,d); o=vec4(vc*a,1.);}`;

const WARP_V = `
layout(location=0) in vec4 s; uniform mat4 vp; uniform vec3 eye,F,R,U; uniform float time,warp; out vec3 vc;
void main(){
 float a=s.x*6.2831853, r=.25+s.y*s.y*4.5, z=fract(s.z-time*(.5+s.w*.6)), end=float(gl_VertexID&1);
 vec3 p=eye+F*(.6+z*14.+end*warp*2.5)+(R*cos(a)+U*sin(a))*r;
 gl_Position=vp*vec4(p,1.);
 vc=mix(vec3(1.,.72,.38),vec3(.6,.8,1.),s.w)*warp*(1.-z)*(1.-end*.85)*1.3;
}`;
const FLAT_F = `in vec3 vc; out vec4 o; void main(){o=vec4(vc,1.);}`;

const BLOCK_V = `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; layout(location=2) in vec4 it;
uniform mat4 vp; uniform float time,span; out vec3 lp,dim,wn,wp; out float seed;
mat2 rot(float a){float c=cos(a),n=sin(a);return mat2(c,n,-n,c);}
void main(){
 seed=it.w; dim=vec3(.7+seed*2.6,3.+fract(seed*7.31)*16.,.7+fract(seed*3.17)*2.6);
 vec3 c=vec3(cos(it.x)*it.y,mix(24.,-span-26.,it.z)+sin(time*.25+seed*40.)*1.2,sin(it.x)*it.y);
 lp=pos*dim; vec3 q=lp, n=nor; q.xz=rot(seed*6.)*q.xz; n.xz=rot(seed*6.)*n.xz;
 wp=c+q; wn=n; gl_Position=vp*vec4(wp,1.);
}`;
const BLOCK_F = `
in vec3 lp,dim,wn,wp; in float seed; uniform vec3 eye,tint; uniform float time; out vec4 o;
void main(){
 vec3 d=dim*.5-abs(lp), e=1.-smoothstep(vec3(.015),vec3(.075),d);
 float edge=max(max(e.x*e.y,e.y*e.z),e.x*e.z);
 float lamp=step(.965,fract(lp.y*.5+seed*11.))*step(.55,fract(floor((lp.x+lp.z)*2.2)*.37+seed*5.));
 float pulse=smoothstep(.05,0.,abs(fract(wp.y*.045+time*.12+seed*.3)-.5));
 float light=.25+.75*max(dot(normalize(wn),normalize(vec3(-wp.x,8.,-wp.z))),0.);
 vec3 col=vec3(.006,.008,.018)*light+tint*light*.022+tint*(edge*(.45+pulse*2.6)+lamp*1.3+pulse*.04);
 col*=exp(-max(length(wp-eye)-14.,0.)*.026);
 o=vec4(col,1.);
}`;

const TORUS_V = `
layout(location=0) in vec3 pos; layout(location=1) in vec3 nor; uniform mat4 vp,model; uniform float mirror,floorY,time; out vec3 wp,wn;
void main(){vec4 w=model*vec4(pos,1.); wn=mat3(model)*nor;
 if(mirror>.5){w.y=2.*floorY-w.y; w.x+=sin(w.y*3.+time*2.)*.2; wn.y=-wn.y;}
 wp=w.xyz; gl_Position=vp*w;}`;
const TORUS_F = `
in vec3 wp,wn; uniform vec3 eye,tint; uniform float time,alpha; out vec4 o;
void main(){vec3 n=normalize(wn), v=normalize(eye-wp); if(dot(n,v)<0.) n=-n;
 float f=pow(1.-max(dot(n,v),0.),2.2);
 vec3 ir=.5+.5*cos(6.2831853*(vec3(0.,.33,.67)+f+wp.y*.07)+time);
 float spec=pow(max(dot(reflect(-v,n),normalize(vec3(.4,.8,.3))),0.),40.);
 o=vec4((tint*.14+mix(tint,ir,.55)*f*1.2+spec*2.)*alpha,1.);}`;

const PANEL_V = `
uniform mat4 vp; uniform vec3 center,right,half3; out vec2 q; out vec3 wp;
void main(){q=vec2((gl_VertexID&1)*2-1,(gl_VertexID>>1)*2-1);
 wp=center+right*q.x*half3.x+vec3(0.,q.y*half3.y,0.); gl_Position=vp*vec4(wp,1.);}`;
const PANEL_F = NOISE + `
in vec2 q; in vec3 wp; out vec4 o;
uniform sampler2D blur,label; uniform vec2 res; uniform vec3 half3,tint,eye,normal; uniform float alpha,glowup,time;
void main(){
 vec2 p=q*half3.xy; float rad=.32; vec2 d=abs(p)-half3.xy+rad;
 float sdf=length(max(d,0.))+min(max(d.x,d.y),0.)-rad;
 float mask=1.-smoothstep(-.015,.015,sdf); if(mask<.01) discard;
 vec2 su=gl_FragCoord.xy/res; float edge=smoothstep(-.55,0.,sdf);
 vec2 off=normalize(p+.0001)*edge*edge*.05+(vec2(noise(vec3(p*11.,1.)),noise(vec3(p*11.,7.)))-.5)*.006;
 vec3 col=vec3(texture(blur,su-off*1.25).r,texture(blur,su-off).g,texture(blur,su-off*.75).b)*1.15+tint*.03+.008;
 float facing=dot(normal,normalize(eye-wp));
 float sweep=exp(-pow((p.x+p.y*.6-mod(time*2.4,18.)+9.)*1.5,2.));
 vec3 ir=.5+.5*cos(6.2831853*(vec3(0.,.33,.67)+p.x*.09+p.y*.12+facing*1.5));
 col+=sweep*.07+mix(ir,tint,.45)*(smoothstep(.045,0.,abs(sdf+.025))*(1.3+glowup*2.)+edge*edge*.16*(1.+glowup*2.));
 vec4 t=texture(label,q*.5+.5);
 col=mix(col,vec3(1.5,1.46,1.4),t.a*step(0.,facing));
 o=vec4(col*mask*alpha,mask*alpha);
}`;

const COPY = `in vec2 uv; uniform sampler2D tex; out vec4 o; void main(){o=texture(tex,uv);}`;
const DOWN = `in vec2 uv; uniform sampler2D tex; uniform vec2 texel; uniform float cut; out vec4 o;
void main(){vec3 c=(texture(tex,uv+texel*vec2(-1,-1)).rgb+texture(tex,uv+texel*vec2(1,-1)).rgb+texture(tex,uv+texel*vec2(-1,1)).rgb+texture(tex,uv+texel*vec2(1,1)).rgb)*.25;
 if(cut>0.){float l=max(c.r,max(c.g,c.b)); c=min(c*max(l-cut,0.)/max(l,.001),vec3(8.));} o=vec4(c,1.);}`;
const UP = `in vec2 uv; uniform sampler2D tex; uniform vec2 texel; out vec4 o;
void main(){vec3 c=vec3(0.); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++)
 c+=texture(tex,uv+texel*vec2(x,y)).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*.85,1.);}`;
const COMPOSE = `in vec2 uv; uniform sampler2D scene,glow; uniform float aberr,flash,time,amount; out vec4 o;
void main(){vec2 c=uv-.5, off=c*(dot(c,c)*aberr+aberr*.025);
 vec3 col=vec3(texture(scene,uv-off).r,texture(scene,uv).g,texture(scene,uv+off).b)+texture(glow,uv).rgb*amount;
 col=1.-exp(-col*1.25); col*=1.-dot(c,c)*.7;
 col+=(fract(sin(dot(uv*vec2(1187.,961.)+fract(time)*43.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
 o=vec4(mix(col,vec3(1.,.93,.8),flash),1.);}`;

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
function build() {
  G.hole = program(FULL, HOLE); G.sky = program(FULL, SKY); G.points = program(POINTS_V, POINTS_F);
  G.warp = program(WARP_V, FLAT_F); G.block = program(BLOCK_V, BLOCK_F); G.torus = program(TORUS_V, TORUS_F);
  G.panel = program(PANEL_V, PANEL_F); G.copy = program(FULL, COPY); G.down = program(FULL, DOWN);
  G.up = program(FULL, UP); G.compose = program(FULL, COMPOSE);
  empty = gl.createVertexArray();
  const COUNT = laptop ? 46000 : 20000, seeds = new Float32Array(COUNT * 4).map(Math.random);
  G.count = COUNT; G.seeds = vao([{ data: seeds, stride: 4, attrs: [[0, 4, 0]] }]);
  const lines = new Float32Array(900 * 8);
  for (let i = 0; i < 900; i++) { const s = [Math.random(), Math.random(), Math.random(), Math.random()]; lines.set(s, i * 8); lines.set(s, i * 8 + 4); }
  G.lines = vao([{ data: lines, stride: 4, attrs: [[0, 4, 0]] }]);
  const cube = [];
  [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(([ax, sg]) => {
    [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => {
      const p = [0, 0, 0], n = [0, 0, 0]; p[ax] = sg * .5; p[(ax + 1) % 3] = a * .5; p[(ax + 2) % 3] = b * .5; n[ax] = sg; cube.push(...p, ...n); });
  });
  G.blocks = laptop ? 700 : 340;
  const inst = new Float32Array(G.blocks * 4);
  for (let i = 0; i < G.blocks; i++) inst.set([Math.random() * 6.2832, 28 + Math.pow(Math.random(), 1.4) * 42, Math.random(), Math.random()], i * 4);
  G.cube = vao([{ data: new Float32Array(cube), stride: 6, attrs: [[0, 3, 0], [1, 3, 3]] }, { data: inst, stride: 4, attrs: [[2, 4, 0]], divisor: 1 }]);
  G.ringThin = torusMesh(.004); G.ringFat = torusMesh(.085);
}

function resize() {
  W = innerWidth; H = innerHeight;
  fx.width = W; fx.height = H;
  rain = Array.from({ length: Math.ceil(W / 18) }, () => Math.random() * -H);
  if (!gl) return;
  const k = Math.min(devicePixelRatio || 1, 1.5) * quality;
  const w = canvas.width = Math.max(2, Math.round(W * k)), h = canvas.height = Math.max(2, Math.round(H * k));
  if (RT) [RT.scene, RT.hole, ...RT.soft, ...RT.bloom].forEach(t => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); if (t.rb) gl.deleteRenderbuffer(t.rb); });
  const part = d => target(Math.max(1, w >> d), Math.max(1, h >> d));
  RT = { scene: target(w, h, true), hole: target(Math.round(w * .7), Math.round(h * .7)), soft: [part(1), part(2), part(3)], bloom: [part(1), part(2), part(3), part(4), part(5)] };
}

/* the names written on the glass */
function makeLabels() {
  if (!gl) return;
  labels.forEach(t => gl.deleteTexture(t));
  labels = rooms.map((room, i) => {
    const c = document.createElement("canvas"); c.width = 1080; c.height = 680;
    const x = c.getContext("2d"), font = (w, s) => `${w} ${s}px Unbounded, "Avenir Next", system-ui, sans-serif`;
    x.fillStyle = "#fff"; x.textBaseline = "middle";
    x.font = font(400, 34); x.fillText(String(i + 1).padStart(2, "0"), 74, 92);
    const words = room.name.split(" ");
    let size = 176; x.font = font(800, size);
    const wide = Math.max(...words.map(w => x.measureText(w).width));
    if (wide > 900) x.font = font(800, size *= 900 / wide);
    x.textAlign = "center";
    words.forEach((w, n) => x.fillText(w, 540, 340 + (n - (words.length - 1) / 2) * size * 1.08));
    x.font = font(200, 30); x.fillText(room.sub.toUpperCase().split("").join("\u2009"), 540, 588);
    const t = gl.createTexture(); texture(1, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    return t;
  });
}

/* ---------- camera ---------- */
function panelAt(i, t) {
  const a = i * TURN;
  return { a, center: [Math.sin(a) * RP, -i * DROP - 1.2 + Math.sin(t * .8 + i) * .12, Math.cos(a) * RP],
    right: [Math.cos(a), 0, -Math.sin(a)], normal: [Math.sin(a), 0, Math.cos(a)], half: [2.15, 1.35, 0] };
}
function moveCamera(t) {
  let eye, look, roll = 0;
  if (P < .5) {                                   // around the black hole, then falling in
    const k = smooth(P / .5), dist = mix(view.dist, 1.7, k * k), yaw = view.yaw + k * 1.7, pitch = mix(view.pitch, .05, k);
    eye = [dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch), -dist * Math.cos(yaw) * Math.cos(pitch)];
    look = [0, 0, 0]; roll = -.22 + k * 1.5; cam.focal = 1.25 * view.size;
  } else {                                        // down the spiral
    const u = P - 1, n = N();
    let a, rad = RC, y, ly;
    if (u < 0) { const k = smooth(u * 2 + 1); a = mix(-2.8, 0, k); rad = mix(4.5, RC, k); y = mix(30, .6, k); ly = mix(6, 0, k); roll = (1 - k) * -1.1; }
    else if (u <= n - 1) { const i = Math.floor(u), v = i + smooth(u - i); a = v * TURN; y = -v * DROP + .6; ly = -v * DROP; roll = Math.sin((u - i) * Math.PI) * -.09; }
    else { const k = smooth(u - (n - 1)); a = (n - 1) * TURN + k * 1.4; rad = mix(RC, 22, k); y = mix(-(n - 1) * DROP + .6, endY() + 2.6, k); ly = mix(-(n - 1) * DROP, endY() + 3.6, k); }
    a += spinOff;
    eye = [Math.sin(a) * rad, y + Math.sin(t * .5) * .18, Math.cos(a) * rad];
    look = [0, ly, 0]; cam.focal = 1.25;
    if (zoomK > .001 && zoom >= 0) {
      const p = panelAt(zoom, t), tanX = W / (2 * Math.min(W, H) * cam.focal);
      const close = add(p.center, mul(p.normal, Math.max(p.half[0] / (tanX * .84), p.half[1] / (tanX * H / W * .66)))), k = smooth(zoomK);
      eye = add(mul(eye, 1 - k), mul(close, k)); look = add(mul(look, 1 - k), mul(p.center, k)); roll *= 1 - k;
    }
  }
  const f = norm(sub(look, eye)); let r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  if (P >= .5) {                                  // mouse look
    eye = add(eye, add(mul(r, aim.x * 1.7 * (1 - zoomK * .8)), mul(u, -aim.y * 1.1 * (1 - zoomK * .8))));
  }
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
    if (dot(toEye, p.normal) < 0) return;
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
function points(values, count) {
  set(G.points, { center: [0, 0, 0], shape: 0, face: 0, mirror: 0, ...values });
  gl.drawArrays(gl.POINTS, 0, Math.min(G.count, Math.round(count)));
}
function ring(mesh, values) {
  set(G.torus, { mirror: 0, ...values }); gl.bindVertexArray(mesh.v); gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
}
function draw(t, speed) {
  if (!gl) return;
  const inHole = P < .5, u = clamp(P - 1, 0, N() - 1), i0 = Math.floor(u), k = smooth(u - i0);
  const c0 = rooms[i0].color, c1 = rooms[Math.min(N() - 1, i0 + 1)].color;
  const tint = c0.map((v, j) => mix(v, c1[j], k));
  const px = canvas.height / (2 * cam.tan), warp = clamp(1 - Math.abs(P - .5) * 2.2) + clamp(speed * .12, 0, .3);
  const mx = mouse.x / W * 2 - 1, my = 1 - mouse.y / H * 2;
  const rayD = laptop || drag ? norm(add(cam.f, add(mul(cam.r, mx * cam.tan * W / H), mul(cam.u, my * cam.tan)))) : mul(cam.f, -1);
  const eyes = { vp: cam.vp, eye: cam.eye, F: cam.f, R: cam.r, U: cam.u, focal: cam.focal, time: t % 900 };

  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  if (inHole) { into(RT.hole); use(G.hole, { ...eyes, res: [RT.hole.w, RT.hole.h], red: view.red, power: view.power, spin: view.spin % 600 }); full(); }
  into(RT.scene); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  if (inHole) { texture(0, RT.hole.tex); use(G.copy, { tex: 0 }); full(); }
  else {
    use(G.sky, { ...eyes, res: [RT.scene.w, RT.scene.h], tint }); full();
    gl.enable(gl.DEPTH_TEST);
    use(G.block, { ...eyes, tint, span: -endY() }); gl.bindVertexArray(G.cube); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, G.blocks);
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
  use(G.points, { ...eyes, rayD, px, burst, red: view.red, span: -endY() - 6, floorY: endY() - 1.4,
    pal: Array.from({ length: 7 }, (_, j) => rooms[Math.min(j, N() - 1)].color).flat() });
  gl.bindVertexArray(G.seeds);
  if (inHole) points({ kind: 0, size: .045, bright: .8, tint }, G.count * .55);
  else {
    points({ kind: 1, size: .075, bright: .34, tint }, G.count * .8);
    points({ kind: 3, size: .08, bright: .5, tint }, G.count * .08);
    rooms.forEach((room, i) => {
      if (Math.abs(i - (P - 1)) > 1.6) return;
      points({ kind: 2, shape: room.shape, center: [0, -i * DROP + 1.5, 0], face: i * TURN, size: .062, bright: .6, tint: room.color }, G.count * .24);
    });
    if (P > N() - .2) {                           // the final ring on the water
      const face = (N() - 1) * TURN + 1.4, center = [0, endY() + 4, 0];
      points({ kind: 4, size: .08, bright: .6, tint }, G.count);
      [0, 1].forEach(mirror => points({ kind: 2, shape: 6, center, face, mirror, size: .06, bright: .7, tint: [1, .7, .32] }, G.count * .3));
      gl.enable(gl.DEPTH_TEST);
      use(G.torus, { ...eyes, floorY: endY() - 1.4 });
      [0, 1].forEach(mirror => ring(G.ringFat, { model: model(center, face, 0, 5.2), tint, mirror, alpha: mirror ? .3 : .95 }));
      ring(G.ringThin, { model: model(center, face + Math.sin(t * .3) * .5, t * .25, 6.6), tint, alpha: 1 });
    }
    use(G.torus, { ...eyes, floorY: 0 });
    rooms.forEach((room, i) => {
      if (Math.abs(i - (P - 1)) > 2.2) return;
      ring(G.ringThin, { model: model([0, -i * DROP - 2.6, 0], 0, Math.PI / 2 + Math.sin(t * .4 + i) * .12, 5.8), tint: room.color, alpha: .7 });
      ring(G.ringThin, { model: model([0, -i * DROP, 0], t * .2 + i, 1.1 + t * .13, 6.4), tint: room.color, alpha: .45 });
    });
  }
  if (warp > .02) { gl.disable(gl.DEPTH_TEST); use(G.warp, { ...eyes, warp }); gl.bindVertexArray(G.lines); gl.drawArrays(gl.LINES, 0, 1800); }
  gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);

  if (!inHole && P > .75) {                       // frosted glass cards
    let from = RT.scene;
    use(G.down, { tex: 0, cut: 0 });
    RT.soft.forEach(to => { into(to); texture(0, from.tex); set(G.down, { texel: [1 / from.w, 1 / from.h] }); full(); from = to; });
    into(RT.scene); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(G.panel, { ...eyes, blur: 0, label: 1, res: [RT.scene.w, RT.scene.h] });
    texture(0, RT.soft[2].tex); gl.bindVertexArray(empty);
    const over = pick(mouse.x, mouse.y, t);
    rooms.map((room, i) => ({ room, i, p: panelAt(i, t) }))
      .sort((a, b) => Math.hypot(...sub(cam.eye, b.p.center)) - Math.hypot(...sub(cam.eye, a.p.center)))
      .forEach(({ room, i, p }) => {
        const fade = clamp((P - .75) * 4) * clamp((N() + .75 - P) * 2);
        if (fade <= 0) return;
        texture(1, labels[i]);
        set(G.panel, { center: p.center, right: p.right, normal: p.normal, half3: p.half, tint: room.color, alpha: fade, glowup: over === i ? 1 : 0 });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      });
    gl.disable(gl.BLEND);
  }

  let from = RT.scene;                            // glow
  use(G.down, { tex: 0 });
  RT.bloom.forEach((to, i) => { into(to); texture(0, from.tex); set(G.down, { texel: [1 / from.w, 1 / from.h], cut: i ? 0 : .62 }); full(); from = to; });
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(G.up, { tex: 0 });
  for (let i = RT.bloom.length - 1; i > 0; i--) { const small = RT.bloom[i]; into(RT.bloom[i - 1]); texture(0, small.tex); set(G.up, { texel: [1 / small.w, 1 / small.h] }); full(); }
  gl.disable(gl.BLEND);
  into(null); texture(0, RT.scene.tex); texture(1, RT.bloom[0].tex);
  use(G.compose, { scene: 0, glow: 1, time: t % 100, amount: inHole ? .5 : .65,
    aberr: .012 + warp * .12 + clamp(speed * .02, 0, .05),
    flash: clamp(Math.max(clamp(1 - Math.abs(P - .5) * 8) * .95, flash)) });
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
  dust.push({ orbit: true, a: Math.random() * 6.28, r: Math.min(W, H) * (.34 + Math.random() * .08), flat: .45 + view.pitch * .4, life: 1, color: "#ffd9a0" });
}
function overlay(t) {
  ctx.clearRect(0, 0, W, H);
  if (raining) {
    ctx.font = "14px monospace";
    rain.forEach((y, i) => {
      for (let k = 0; k < 9; k++) { ctx.fillStyle = `rgba(255,190,110,${.7 - k * .075})`; ctx.fillText(Math.random().toString(36)[2] || "0", i * 18, y - k * 16); }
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
  tail.forEach(([x, y], i) => { ctx.fillStyle = `rgba(255,205,140,${i / 34})`; ctx.beginPath(); ctx.arc(x, y, i / 5, 0, 6.29); ctx.fill(); });
  ctx.shadowBlur = 18; ctx.shadowColor = "#ffb259"; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(orb.x, orb.y, 3, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0;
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
    $("count").textContent = String(i + 1).padStart(2, "0") + " / " + String(n).padStart(2, "0");
    $("about").textContent = room.sub;
    [...$("index").children].forEach((li, k) => li.classList.toggle("on", k === i));
  }
}
function setRooms(name) {
  rooms = name === "gozt" ? ROOMS : ROOMS.slice(-1);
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
  if (autoQ && step > 30 && step < 400) { if (++slow > 50 && quality > .5) { quality *= .82; slow = 0; resize(); } } else slow = Math.max(0, slow - 1);
  if (inside && !drag && ms - lastInput > 180 && T !== Math.round(T)) T = clamp(dir > 0 ? Math.ceil(T - .12) : Math.floor(T + .12), 0, END());
  const stiff = P < 1 || T < 1 ? 4.5 : 11;        // smooth spring motion
  vel += (stiff * (T - P) - 2 * Math.sqrt(stiff) * vel) * dt; P += vel * dt;
  if (Math.abs(T - P) < .0005 && Math.abs(vel) < .002) { P = T; vel = 0; }
  const speed = Math.abs(vel);

  view.dist += (view.goal - view.dist) * Math.min(1, dt * 1.6);
  view.size += (view.sizeGoal - view.size) * Math.min(1, dt * 3);
  view.power += ((charging ? 1 : hover ? .3 : 0) - view.power) * Math.min(1, dt * 2.5);
  view.spin += dt * (inside ? 2.6 : 1.4 + view.power * 6);
  const drift = inside ? Math.sin(t / 7) * .45 : 0;
  view.yaw += (aim.yaw + aim.x * .25 + drift - view.yaw) * Math.min(1, dt * 3);
  view.pitch += (aim.pitch + aim.y * .14 - view.pitch) * Math.min(1, dt * 3);
  zoomK += ((zoom >= 0 ? 1 : 0) - zoomK) * Math.min(1, dt * 4);
  if (!drag) spinOff *= Math.exp(-dt * 1.4);
  flash *= Math.exp(-dt * 3); burst *= Math.exp(-dt * 2);

  if ((P > .5) !== fell) { fell = P > .5; if (inside) plunge(); }
  const s = Math.round(P); if (s !== station) { station = s; if (inside && s >= 1) arrive(s); }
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
function pointAt(e) { mouse.x = e.clientX; mouse.y = e.clientY; mouse.last = performance.now() / 1000; aim.x = e.clientX / W - .5; aim.y = e.clientY / H - .5; }
addEventListener("pointerdown", e => {
  sound(); pointAt(e); activity();
  if (e.button === 2 || e.target.closest("input, li, button:not(#core)")) return;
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
    else if (i >= 0 && Math.abs(P - 1 - i) < .25) { zoom = i; $("note").textContent = rooms[i].name + " · empty for now · uploads are next"; arrive(i + 1); }
    else if (i >= 0) go(i + 1);
    else if (P < .2) go(1);
  }
  drag = null; release();
});
addEventListener("pointercancel", () => { drag = null; release(); });
addEventListener("contextmenu", e => { e.preventDefault(); if (zoom >= 0) zoom = -1; else if (inside) go(Math.round(T) - 1); });
addEventListener("wheel", e => {
  e.preventDefault(); activity(); if (!inside) return;
  if (zoom >= 0) { zoom = -1; lastInput = performance.now(); anchor = Math.round(T); return; }
  nudge(clamp(e.deltaY * (e.deltaMode ? 33 : 1), -110, 110) * .0028);
}, { passive: false });
addEventListener("keydown", e => {
  activity();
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
  if (out.code === "invalid_credentials") { reject(); if (fails < 3) msg.textContent += " · invalid_credentials"; return; }
  msg.textContent = out.code === "key_format" ? "key must look like name-secretwords"
    : out.status === 429 ? "too many signals. wait a while" : `signal lost · ${out.status} ${out.code}`;
  busy = false;
});
function reject() {
  fails++; voice("sawtooth", 90, 40, 0, .02, 1.2, .2); navigator.vibrate?.(150);
  burst = fails > 1 ? 1.4 : .7; sparks(W / 2, H / 2, 90, 7, fails > 1 ? "#ff5a4d" : "#ffd9a0");
  if (fails >= 3) return seal(Date.now() + 60000);
  if (fails === 2) { view.red = 1; document.body.classList.add("alarm"); gate.classList.add("push");
    setTimeout(() => { view.red = 0; document.body.classList.remove("alarm"); gate.classList.remove("push"); }, 1600); }
  msg.textContent = fails === 1 ? "signal rejected" : "the horizon is watching";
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

/* ---------- welcome ---------- */
let run = 0, idle;
async function type(el, text, speed) {
  const mine = run; el.textContent = "";
  for (const ch of text) { if (mine !== run) return; el.textContent += ch; await wait(speed); }
}
async function enter(name, access) {
  token = access; fails = 0; const mine = ++run;
  msg.textContent = ""; gate.classList.add("off"); hint.classList.add("off"); core.classList.add("off");
  setRooms(name); view.goal = 7; aim.pitch = .08; portal();
  await wait(2300); if (mine !== run) return;
  view.goal = 19; aim.pitch = .2; aim.yaw += 1.1;
  P = T = vel = anchor = 0; inside = true; $("lock").classList.remove("off"); activity();
  $("cue").textContent = laptop ? "scroll to fall in" : "swipe up to fall in";
  $("line").textContent = "";
  await type($("welcome"), (name === "gozt" ? "Welcome back, GOzT" : "Welcome, " + name[0].toUpperCase() + name.slice(1)) + ".", 80);
  await wait(700); if (mine !== run) return;
  await type($("line"), "Time moves differently here.", 65);
}
function leave() {
  if (token) fetch(SUPABASE_URL + "/auth/v1/logout?scope=local", { method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token } }).catch(() => {});
  if (inside) flash = 1;
  token = null; run++; busy = false; inside = false; zoom = -1; zoomK = 0; clearTimeout(idle);
  P = T = vel = anchor = 0; view.goal = 15; aim.yaw = 0; aim.pitch = .16; keyBox.value = "";
  gate.classList.add("off"); $("lock").classList.add("off"); core.classList.remove("off"); hint.classList.remove("off");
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
document.fonts?.load('800 100px Unbounded').then(makeLabels).catch(() => {});
try { const s = +localStorage.getItem("seal"); if (s > Date.now()) seal(s); } catch {}
requestAnimationFrame(frame);
canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); msg.textContent = "3D paused by the device. refresh the page"; });
