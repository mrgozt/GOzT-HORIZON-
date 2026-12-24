/* GOzT HORIZON - part 1: black hole, real Supabase login, welcome.
   The publishable key is made to be public. NEVER put a secret key here. */
const SUPABASE_URL = "https://dufiekzglpxkougkqhne.supabase.co";
const SUPABASE_KEY = "sb_publishable_wEwKjrZ0CEbm5za-5nFL1g_N2JhaBJy";
const DOMAIN = "@gozthorizon.example.com";   // key "kemin-xxxx" -> user kemin@...

const $ = id => document.getElementById(id);
const gate = $("gate"), keyBox = $("key"), msg = $("msg"), core = $("core"), hint = $("hint"), inside = $("inside");

/* ---------- Black hole (light really bends) ---------- */
const view = { dist: 17, goal: 17, size: 1, sizeGoal: 1, red: 0, yaw: 0, pitch: .16, power: 0, spin: 0, live: .25 };
const aim = { yaw: 0, pitch: .16, x: 0, y: 0 };
const laptop = matchMedia("(pointer: fine)").matches;
let charging = false, hover = false, drag = null;
const hole = $("hole");
const gl = hole.getContext("webgl", { antialias: false });
let quality = Math.min(devicePixelRatio, 2) * (laptop ? 0.85 : 0.55), uni = {};
const FRAG = `
precision highp float;
uniform vec2 res; uniform float time, dist, red, size, yaw, pitch, power, spin, live;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
vec3 stars(vec3 d){
 vec2 s=vec2(atan(d.z,d.x),asin(clamp(d.y,-1.,1.)))*90.;
 vec2 c=floor(s); float h=hash(c);
 float p=smoothstep(.45,0.,length(fract(s)-.5))*step(.975,h);
 return vec3(p*(.4+.6*sin(time*2.+h*90.)*.5+.3));}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p*=2.03;a*=.5;}return s;}
vec3 nebula(vec3 d){
 vec2 q=vec2(d.x+d.z*.6,d.y*1.6)*2.2+vec2(time*.025,time*.011);
 float n=fbm(q+fbm(q*1.7-time*.03));
 float m=smoothstep(.46,.88,n);
 return mix(vec3(.02,.04,.11),vec3(.20,.07,.02),fbm(q*.6+5.))*m*1.5*live;}
void main(){
 vec2 uv=(gl_FragCoord.xy-.5*res)/min(res.x,res.y)/size;
 vec3 ro=dist*vec3(sin(yaw)*cos(pitch),sin(pitch),-cos(yaw)*cos(pitch));
 vec3 f=normalize(-ro), r=normalize(cross(vec3(0,1,0),f)), u=cross(f,r);
 float a=-.22, c=cos(a), s=sin(a); uv=mat2(c,s,-s,c)*uv;
 vec3 p=ro, v=normalize(f*1.25+uv.x*r+uv.y*u);
 vec3 h=cross(p,v); float h2=dot(h,h);
 vec3 col=vec3(0.); float alpha=0.; bool eaten=false;
 for(int i=0;i<110;i++){
  float r2=dot(p,p), rr=sqrt(r2);
  if(rr<1.){eaten=true;break;}
  if(rr>dist+6.&&dot(p,v)>0.)break;
  float dt=clamp(rr*.09,.06,1.2);
  v+=-1.5*h2*p/(r2*r2*rr)*dt;
  vec3 q=p+v*dt;
  if(p.y*q.y<0.){
   vec3 x=mix(p,q,p.y/(p.y-q.y)); float d=length(x.xz);
   if(d>2.2&&d<9.){
    float an=atan(x.z,x.x)+spin*2.6/d;
    float n=noise(vec2(d*3.2,an*3.))*.6+noise(vec2(d*9.,an*8.))*.4;
    float glow=smoothstep(2.2,2.8,d)*smoothstep(9.,3.5,d)*(.35+n);
    vec3 hot=mix(vec3(1.,.42,.08),vec3(1.,.93,.78),smoothstep(5.5,2.4,d));
    hot=mix(hot,vec3(1.,.05,.02),red);
    float beam=1.+.55*dot(normalize(vec3(-x.z,0.,x.x)),-normalize(v));
    col+=(1.-alpha)*hot*glow*beam*1.5; alpha+=(1.-alpha)*clamp(glow*.85,0.,1.);
   }
  }
  p=q;
 }
 if(!eaten){vec3 d=normalize(v);float t=time*.006;d.xz=mat2(cos(t),sin(t),-sin(t),cos(t))*d.xz;col+=(1.-alpha)*(stars(d)+nebula(d));}
 col=1.-exp(-col*(1.25+power*1.4));
 gl_FragColor=vec4(col,1.);
}`;
if (gl) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  ["res","time","dist","red","size","yaw","pitch","power","spin","live"].forEach(n => uni[n] = gl.getUniformLocation(prog, n));
}

/* ---------- Stardust, comet orb, code rain ---------- */
const fx = $("fx"), ctx = fx.getContext("2d");
let W, H, dust = [], tail = [], rain = [], raining = false;
const touch = { x: 0, y: 0, last: -9e9 }, orb = { x: 0, y: 0 };
function resize() {
  W = fx.width = innerWidth; H = fx.height = innerHeight;
  hole.width = W * quality; hole.height = H * quality;
  rain = Array.from({ length: Math.ceil(W / 18) }, () => Math.random() * -H);
}
addEventListener("resize", resize); resize();
orb.x = W * .8; orb.y = H * .25;
["pointermove", "pointerdown"].forEach(e => addEventListener(e, v => {
  touch.x = v.clientX; touch.y = v.clientY; touch.last = performance.now(); activity();
}));
function burst(x, y, n, speed, color) {
  for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = Math.random() * speed;
    dust.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color }); }
}
function orbitLetter() {
  dust.push({ orbit: true, a: Math.random() * 6.28, r: Math.min(W, H) * (.34 + Math.random() * .08), flat: .45 + view.pitch * .4, life: 1, color: "#ffd9a0" });
}

let last = 0, slow = 0;
function frame(t) {
  const step = t - last; last = t;
  view.dist += (view.goal - view.dist) * .025;
  const k = Math.min(step, 60) / 1000 || 0;
  view.power += ((charging ? 1 : hover ? .35 : 0) - view.power) * .04;
  const inNow = !inside.classList.contains("off");
  view.spin += k * (inNow ? 3.2 : 1.4 + view.power * 5);
  view.live += ((inNow ? 1 : .25) - view.live) * .02;
  view.yaw += (aim.yaw + aim.x * .22 + (inNow ? Math.sin(t / 7000) * .55 : 0) - view.yaw) * .05;
  view.pitch += (aim.pitch + aim.y * .12 + (inNow ? Math.sin(t / 5200) * .09 : 0) - view.pitch) * .05;
  view.size += (view.sizeGoal - view.size) * .05;
  if (gl) {
    // lower the detail if the phone is struggling
    if (step > 45 && step < 500 && ++slow > 40 && quality > .35) { quality *= .8; slow = 0; resize(); }
    gl.viewport(0, 0, hole.width, hole.height);
    gl.uniform2f(uni.res, hole.width, hole.height);
    gl.uniform1f(uni.time, t / 1000 % 600);
    gl.uniform1f(uni.dist, view.dist);
    gl.uniform1f(uni.size, view.size);
    gl.uniform1f(uni.red, view.red);
    ["yaw","pitch","power","spin","live"].forEach(n => gl.uniform1f(uni[n], view[n]));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  ctx.clearRect(0, 0, W, H);
  if (inNow) world(t, k);
  if (raining) {
    ctx.font = "14px monospace";
    rain.forEach((y, i) => {
      for (let k = 0; k < 9; k++) { ctx.fillStyle = `rgba(255,190,110,${.7 - k * .075})`;
        ctx.fillText(Math.random().toString(36)[2] || "0", i * 18, y - k * 16); }
      rain[i] = y > H + 140 ? 0 : y + 14;
    });
  }
  dust = dust.filter(d => d.life > 0);
  dust.forEach(d => {
    if (d.orbit) { d.a += .035; if (d.fall) { d.r *= .95; d.a += .12; d.life -= .015; }
      d.x = W / 2 + Math.cos(d.a) * d.r; d.y = H / 2 + Math.sin(d.a) * d.r * (d.flat || .55); }
    else { d.x += d.vx; d.y += d.vy; d.life -= .012; }
    ctx.globalAlpha = Math.max(d.life, 0); ctx.fillStyle = d.color;
    ctx.beginPath(); ctx.arc(d.x, d.y, 2.2, 0, 6.29); ctx.fill();
  });
  ctx.globalAlpha = 1;
  if (inside.classList.contains("off")) {          // comet orb: intro and lock only
    let tx = touch.x, ty = touch.y;
    if (t - touch.last > 2500) { tx = W / 2 + Math.cos(t / 1900) * W * .38; ty = H / 2 + Math.sin(t / 1300) * H * .3; }
    orb.x += (tx - orb.x) * .06; orb.y += (ty - orb.y) * .06;
    tail.push([orb.x, orb.y]); if (tail.length > 22) tail.shift();
    tail.forEach(([x, y], i) => { ctx.fillStyle = `rgba(255,200,130,${i / 30})`;
      ctx.beginPath(); ctx.arc(x, y, i / 5, 0, 6.29); ctx.fill(); });
    ctx.shadowBlur = 18; ctx.shadowColor = "#ffb259"; ctx.fillStyle = "#fff";
    ctx.beginPath(); ctx.arc(orb.x, orb.y, 3.5, 0, 6.29); ctx.fill(); ctx.shadowBlur = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* ---------- Space hum ---------- */
let audio, volume, muted = false;
function sound() {
  if (audio) return;
  audio = new (window.AudioContext || window.webkitAudioContext)();
  volume = audio.createGain(); volume.gain.value = 0; volume.connect(audio.destination);
  volume.gain.linearRampToValueAtTime(muted ? 0 : .12, audio.currentTime + 3);
  [55, 82.6, 110.4, 164.2].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; g.gain.value = .6 / (i + 1); o.connect(g); g.connect(volume); o.start(); });
}
function chime(f, type = "sine") {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.16, t); g.gain.exponentialRampToValueAtTime(.001, t + 1.4);
  o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 1.5);
}
$("mute").onclick = () => { sound(); muted = !muted; volume.gain.cancelScheduledValues(audio.currentTime);
  volume.gain.setValueAtTime(muted ? 0 : .12, audio.currentTime); $("mute").textContent = muted ? "SOUND OFF" : "SOUND ON"; };

/* ---------- Hidden entry: press and hold ---------- */
let holdTimer, busy = false, token = null;
function press() {
  sound(); if (busy || token || charging || !gate.classList.contains("off")) return;
  charging = true; view.goal = 11; core.classList.add("holding");
  holdTimer = setTimeout(() => {
    release(); view.goal = 12; aim.pitch = .34;
    gate.classList.remove("off"); hint.classList.add("off"); awaken(); keyBox.focus();
  }, 1300);
}
function release() {
  if (!charging) return;
  clearTimeout(holdTimer); charging = false; core.classList.remove("holding");
  if (gate.classList.contains("off") && !token) view.goal = 15;
}
view.goal = 15; view.dist = 34;
addEventListener("pointerdown", e => {
  if (e.target.closest("input, button:not(#core)")) return;
  drag = { x: e.clientX, y: e.clientY, yaw: aim.yaw, pitch: aim.pitch };
  if (e.target === core) press();
});
addEventListener("pointermove", e => {
  aim.x = e.clientX / W - .5; aim.y = e.clientY / H - .5; hover = e.target === core;
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (token && !inside.classList.contains("off") && Math.abs(dy) > Math.abs(dx)) {
    if (Math.abs(dy) > 60) { go(at + (dy < 0 ? 1 : -1)); drag = null; }
    return;
  }
  if (Math.hypot(dx, dy) > 14) {             // dragging turns the black hole
    release(); aim.yaw = drag.yaw - dx / W * 4;
    aim.pitch = Math.max(.05, Math.min(1.25, drag.pitch + dy / H * 2));
  }
});
["pointerup", "pointercancel"].forEach(e => addEventListener(e, () => { drag = null; release(); }));
core.addEventListener("contextmenu", e => e.preventDefault());
addEventListener("keydown", e => {
  activity();
  if (e.key === "Escape") return leave();
  if (token && ["ArrowDown", "PageDown", "ArrowRight"].includes(e.key)) go(at + 1);
  if (token && ["ArrowUp", "PageUp", "ArrowLeft"].includes(e.key)) go(at - 1);
  if (e.code === "Space" && !e.repeat && gate.classList.contains("off")) { e.preventDefault(); press(); }
});
addEventListener("keyup", e => { if (e.code === "Space") release(); });
keyBox.addEventListener("input", () => { orbitLetter(); activity(); });

/* ---------- Unlock ---------- */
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
  catch { out = { status: 0 }; }
  raining = false; keyBox.value = "";
  if (out.data) return enter(out.name, out.data.access_token);
  if (out.code === "invalid_credentials") { reject(); if (fails < 3) msg.textContent += " · invalid_credentials"; return; }
  // show the real reason, so problems can be fixed
  msg.textContent = out.code === "key_format" ? "key must look like name-secretwords"
    : out.status === 429 ? "too many signals. wait a while"
    : `signal lost · ${out.status} ${out.code}`;
  busy = false;
});

function reject() {
  fails++; chime(90, "sawtooth"); navigator.vibrate?.(150);
  burst(W / 2, H / 2, 90, 7, fails > 1 ? "#ff5a4d" : "#ffd9a0");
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
try { const s = +localStorage.getItem("seal"); if (s > Date.now()) seal(s); } catch {}

/* ---------- Welcome ---------- */
let run = 0, idle;
async function type(el, text, speed) {
  const mine = run;
  el.textContent = "";
  for (const ch of text) { if (mine !== run) return; el.textContent += ch; await wait(speed); }
}
async function enter(name, access) {
  token = access; fails = 0; const mine = ++run;
  msg.textContent = ""; gate.classList.add("off");
  view.goal = 1.3; aim.pitch = .08; portal();          // fall in
  await wait(2600); if (mine !== run) return;
  setRooms(name); view.goal = 26; aim.pitch = .24; aim.yaw += 1.2;                       // come out the other side
  inside.classList.remove("off"); activity();
  const nice = name === "gozt" ? "GOzT" : name[0].toUpperCase() + name.slice(1);
  $("welcome").style.textTransform = name === "gozt" ? "none" : "";
  $("line").textContent = "";
  await type($("welcome"), (name === "gozt" ? "Welcome back, " : "Welcome, ") + nice + ".", 90);
  await wait(900); if (mine !== run) return;
  await type($("line"), "Time moves differently here.", 75);
}
function leave() {
  if (token) fetch(SUPABASE_URL + "/auth/v1/logout?scope=local", { method: "POST",
    headers: { apikey: SUPABASE_KEY, Authorization: "Bearer " + token } }).catch(() => {});
  token = null; run++; go(0, true); aim.pitch = .16; keyBox.value = ""; busy = false; clearTimeout(idle);
  view.goal = 15; inside.classList.add("off"); gate.classList.add("off"); hint.classList.remove("off");
}
$("leave").onclick = leave;
function activity() {               // auto-lock after 5 quiet minutes
  if (!token) return;
  clearTimeout(idle); idle = setTimeout(leave, 300000);
}

/* ---------- Deep space sound (made in the browser) ---------- */
let hall;
function space() {                       // huge echoing room
  if (hall) return hall;
  const n = audio.sampleRate * 4, b = audio.createBuffer(2, n, audio.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3); }
  hall = audio.createConvolver(); hall.buffer = b;
  const g = audio.createGain(); g.gain.value = .55; hall.connect(g); g.connect(audio.destination);
  return hall;
}
function voice(type, from, to, delay, rise, fall, level) {
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + rise + fall);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + rise);
  g.gain.exponentialRampToValueAtTime(.0001, t + rise + fall);
  o.connect(g); g.connect(audio.destination); g.connect(space()); o.start(t); o.stop(t + rise + fall + .1);
}
function wind(delay, length, from, to, level) {
  const n = audio.sampleRate * length, b = audio.createBuffer(1, n, audio.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), t = audio.currentTime + delay;
  s.buffer = b; f.type = "bandpass"; f.Q.value = 3;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(level, t + length * .7);
  g.gain.exponentialRampToValueAtTime(.0001, t + length);
  s.connect(f); f.connect(g); g.connect(audio.destination); g.connect(space()); s.start(t);
}
function awaken() {                      // the horizon opens
  if (!audio || muted) return;
  voice("sine", 70, 36, 0, .05, 2.6, .5); wind(0, 1.8, 120, 900, .12);
}
function portal() {                      // riser, impact, ghost choir
  if (!audio || muted) return;
  wind(0, 2.4, 90, 3200, .35); voice("sawtooth", 36, 110, 0, 2.3, .2, .08);
  voice("sine", 95, 28, 2.4, .02, 3.5, .7);
  [73.4, 110, 146.8, 174.6, 220, 329.6].forEach((f, i) => [-.6, .6].forEach(dt =>
    voice(i < 2 ? "sawtooth" : "triangle", f + dt, f + dt * 3, 2.4 + i * .18, 2.2, 5, i < 2 ? .025 : .05)));
}

/* ---------- Living world + planet flight ---------- */
const PLANETS = [
  { name: "Code Lab", sub: "scripts and source", c: ["#9fe8ff", "#1667a8", "#031425"] },
  { name: "Workshop", sub: "project files", c: ["#ffd8a0", "#b5561d", "#230a02"], ring: true },
  { name: "Forge", sub: "3D print files", c: ["#ffb09a", "#a81f14", "#1c0201"] },
  { name: "App Bay", sub: "apks", c: ["#c9ffd2", "#1f8a58", "#021a0f"] },
  { name: "Cargo", sub: "everything else", c: ["#e6d4ff", "#5b3aa6", "#0d0520"], ring: true },
  { name: "Guest Dock", sub: "shared with friends", c: ["#fff3cf", "#b8913a", "#1c1302"] }
];
let rooms = PLANETS, at = 0, pos = 0, lock = 0;
const stars3d = Array.from({ length: laptop ? 260 : 130 }, () => ({ x: Math.random() - .5, y: Math.random() - .5, z: Math.random() }));
let comet = null;
function setRooms(name) { rooms = name === "gozt" ? PLANETS : PLANETS.slice(-1); go(0, true); }
function go(i, instant) {
  i = Math.max(0, Math.min(rooms.length, i));
  if (!instant && (i === at || performance.now() < lock)) return;
  lock = performance.now() + 650;
  if (i !== at && !instant && audio && !muted) wind(0, 1.1, 200, 1400, .16);
  at = i; if (instant) pos = i;
  const r = rooms[i - 1], card = $("room");
  inside.classList.toggle("travel", !!r);
  card.classList.remove("show");
  if (r) { $("count").textContent = String(i).padStart(2, "0") + " / " + String(rooms.length).padStart(2, "0");
    $("rname").textContent = r.name; $("rsub").textContent = r.sub;
    void card.offsetWidth; card.classList.add("show"); }
  if (token) view.goal = r ? 60 : 26;
}
function planet(p, x, y, R, alpha, t) {
  const [lit, mid, dark] = p.c;
  ctx.save(); ctx.globalAlpha = alpha; ctx.translate(x, y);
  const halo = ctx.createRadialGradient(0, 0, R * .9, 0, 0, R * 1.5);
  halo.addColorStop(0, mid + "88"); halo.addColorStop(1, mid + "00");
  ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, R * 1.5, 0, 6.29); ctx.fill();
  const ring = (a, b) => { if (!p.ring) return; ctx.save(); ctx.rotate(-.35);
    for (let i = 0; i < 6; i++) { ctx.strokeStyle = lit + (i % 2 ? "33" : "77"); ctx.lineWidth = R * .03;
      ctx.beginPath(); ctx.ellipse(0, 0, R * (1.4 + i * .08), R * (.36 + i * .02), 0, a, b); ctx.stroke(); }
    ctx.restore(); };
  ring(Math.PI, Math.PI * 2);
  ctx.save(); ctx.beginPath(); ctx.arc(0, 0, R, 0, 6.29); ctx.clip();
  ctx.fillStyle = mid; ctx.fillRect(-R, -R, R * 2, R * 2);
  for (let i = 0; i < 26; i++) {          // turning surface
    const a = i * 2.4 + t / 9000, lat = Math.sin(i * 7.7) * .85, w = Math.cos(a);
    if (w < 0) continue;
    ctx.fillStyle = i % 2 ? lit + "3a" : dark + "66"; ctx.beginPath();
    ctx.ellipse(Math.sin(a) * R * Math.cos(lat), lat * R, R * (.1 + (i % 5) * .07) * w, R * (.04 + (i % 3) * .03), 0, 0, 6.29); ctx.fill();
  }
  const shade = ctx.createRadialGradient(-R * .45, -R * .5, R * .05, -R * .1, -R * .1, R * 1.35);
  shade.addColorStop(0, lit + "cc"); shade.addColorStop(.35, lit + "00"); shade.addColorStop(.62, dark + "99"); shade.addColorStop(1, "#000000f2");
  ctx.fillStyle = shade; ctx.fillRect(-R, -R, R * 2, R * 2); ctx.restore();
  ring(0, Math.PI);
  const m = t / 2600;                      // little moon
  if (Math.sin(m) > -.3) { ctx.fillStyle = lit; ctx.beginPath(); ctx.arc(Math.cos(m) * R * 1.7, Math.sin(m) * R * .45, R * .045, 0, 6.29); ctx.fill(); }
  ctx.restore();
}
function world(t, k) {
  const before = pos; pos += (at - pos) * Math.min(1, k * 2.6);
  const boost = Math.min(1, Math.abs(pos - before) * 18);
  ctx.lineCap = "round";                   // stars rushing past
  stars3d.forEach(s => {
    const z0 = s.z; s.z -= k * (.035 + boost * .9);
    if (s.z <= .02) { s.z = 1; s.x = Math.random() - .5; s.y = Math.random() - .5; return; }
    const z1 = Math.min(1, z0 + boost * .12);
    ctx.strokeStyle = `rgba(255,236,210,${(1 - s.z) * .85})`; ctx.lineWidth = (1 - s.z) * 2.4;
    ctx.beginPath(); ctx.moveTo(W / 2 + s.x / z1 * W * .5, H / 2 + s.y / z1 * H * .5);
    ctx.lineTo(W / 2 + s.x / s.z * W * .5 + .1, H / 2 + s.y / s.z * H * .5); ctx.stroke();
  });
  if (!comet && Math.random() < k * .35) comet = { x: Math.random() * W, y: Math.random() * H * .5, v: 1 };
  if (comet) { const c = comet, g = ctx.createLinearGradient(c.x, c.y, c.x - 170, c.y - 70);
    g.addColorStop(0, `rgba(255,220,170,${c.v})`); g.addColorStop(1, "rgba(255,160,60,0)");
    ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x - 170, c.y - 70); ctx.stroke();
    c.x += 900 * k; c.y += 370 * k; c.v -= k * .9; if (c.v <= 0) comet = null; }
  const wide = W > H;
  for (let i = rooms.length; i >= 1; i--) {          // far planets first
    const d = i - pos; if (d > 1.6 || d < -.9) continue;
    const s = 1 / Math.max(.12, 1 + d * 1.7), side = i % 2 ? 1 : -1;
    const x = W * (wide ? .66 : .5) + side * d * W * .45;
    const y = H * (wide ? .52 : .4) + d * H * .1 + Math.sin(t / 1800 + i) * 8;
    planet(rooms[i - 1], x, y, Math.min(W, H) * (wide ? .27 : .25) * s,
      Math.max(0, Math.min(1, d < 0 ? 1 + d * 1.2 : (1.6 - d) / 1.2)), t);
  }
}
addEventListener("wheel", e => { if (token && Math.abs(e.deltaY) > 8) go(at + Math.sign(e.deltaY)); }, { passive: true });
$("next").onclick = () => go(at + 1);
$("back").onclick = () => go(at - 1);
