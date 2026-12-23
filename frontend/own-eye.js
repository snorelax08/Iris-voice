/**
 * Iris — the person's own eye (flag: welcome). Same interface as eye.js, so stage.js can use
 * either; eye.js is what runs with the flag off.
 *
 * In eye.js every song has its own iris. Here the iris belongs to the person:
 *  - TISSUE draws radial fibres that part around crypts, a zigzag collarette, furrows and
 *    freckles. Everyone gets their own mix of those, decided once (birth).
 *  - What they pick in the welcome matures the tissue (develop), and the pictures' colours soak
 *    in like dye along the fibres (DYE, a small diffusion simulation).
 *  - Lids, pupil and gaze move on springs.
 *  - A song changes the colours of the eye and the page (paint). The pattern stays.
 *  - With no song, the page is black and the eye has the person's own colours.
 *
 * stage.js writes .state, .goal and .look and calls cut() and paint(), as with eye.js.
 * welcome.js calls birth(), develop(), see() and wake(), and holds the lids through .guide.
 */
window.IrisOwnEye = (() => {
const TRI = `#version 300 es
out vec2 vUv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);vUv=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;

// Unrolled iris: x = angle (wraps), y = pupil edge -> white. R height, G crypts, B zone inside the collarette, A pigment clouds (freckles near 1).
const TISSUE = `#version 300 es
precision highp float;uniform vec2 uSize;uniform vec3 uBorn;
uniform float uGrow,uCollar,uZig,uCrypt,uFurrow,uWavy,uFreck,uCoarse,uFlow;out vec4 o;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n(vec2 p,float per){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=mod(i.x,per),b=mod(i.x+1.,per);vec2 s=uBorn.xy*37.;
return mix(mix(h(vec2(a,i.y)+s),h(vec2(b,i.y)+s),f.x),mix(h(vec2(a,i.y+1.)+s),h(vec2(b,i.y+1.)+s),f.x),f.y);}
float fbm(vec2 p,float per){float s=0.,a=.5;for(int k=0;k<4;k++){s+=a*n(p,per);p*=2.;per*=2.;a*=.5;}return s/.9375;}
float cord(vec2 p,float per,float sharp){return pow(1.-abs(n(p,per)*2.-1.),sharp);}
// Lens-shaped openings. x: how deep inside, y: raised lip, z: sideways push so the fibres part around it.
vec3 crypts(vec2 p,float N,float vc,float spread,float amt,float size,float salt){vec3 r=vec3(0.);
 float id=floor(p.x*N);for(float k=-1.;k<=1.;k++){float c=mod(id+k+N,N);vec2 a=vec2(c,salt);
  float on=step(h(a+uBorn.xy*91.),amt);float cx=(id+k+.5+(h(a+3.7+uBorn.xy*11.)-.5)*.7)/N,cy=vc+(h(a+8.1+uBorn.yx*23.)-.5)*spread;
  float big=h(a+5.3+uBorn.xy*7.);big*=big;float w=size*(.12+.24*big)/N,hh=(.050+.125*big)*size;
  float dx=(p.x-cx)/w,dy=(p.y-cy)/hh,sk=dx+.35*sin(dy*2.2+c*1.7),d=abs(sk)+dy*dy;
  r.x=max(r.x,on*(1.-smoothstep(.35,1.05,d)));r.y+=on*size*size*exp(-pow((d-1.2)/.30,2.));r.z+=on*(p.x-cx)*exp(-dx*dx*.30-dy*dy*.45);}
 return r;}
void main(){vec2 uv=gl_FragCoord.xy/uSize;float t=uv.x,v=uv.y,y=v-uFlow;
 float rc=uCollar+uZig*((fbm(vec2(t*7.,2.5),7.)-.5)*.26+(abs(n(vec2(t*38.,9.5),38.)*2.-1.)-.5)*.055);
 vec3 k1=crypts(vec2(t,v),17.,uCollar+.13,.09,uCrypt,1.,1.),k2=crypts(vec2(t,v),31.,uCollar+.30,.26,uCrypt*.7,.72,2.),k3=crypts(vec2(t,v),52.,.78,.18,uCrypt*.45,.55,3.);
 float K=max(k1.x,max(k2.x,k3.x)),lip=min(1.,k1.y+k2.y+k3.y);
 float tp=t-(k1.z*.60+k2.z*.50+k3.z*.28);
 float outer=smoothstep(rc-.02,rc+.05,v);
 float w1=(fbm(vec2(t*9.,y*2.1+4.),9.)-.5)*.026*uWavy*outer,w2=(fbm(vec2(t*13.,y*2.7+21.),13.)-.5)*.034*uWavy*outer,w3=(n(vec2(t*70.,y*9.+50.),70.)-.5)*.0016;
 float N1=floor(mix(112.,68.,uCoarse)),N2=floor(mix(236.,164.,uCoarse));
 float A=cord(vec2(fract(tp+w1+w3+1.)*N1,y*1.0+3.),N1,2.6),B=cord(vec2(fract(tp+w2-w3+1.)*N2,y*1.6+13.),N2,2.2);
 float C=cord(vec2(fract(tp+w1*.6-w2*.4+1.)*460.,y*2.6+31.),460.,1.4),D=cord(vec2(fract(t+w3+1.)*210.,y*1.4+71.),210.,1.6);
 // threads lie over each other instead of adding up
 float thr=max(A*(.62+.38*n(vec2(t*31.,y*5.),31.)),max(B*.80,C*.46));
 float H=mix(.20+.62*D*(.55+.45*C),.10+.90*thr,outer);
 H=mix(H,H*.5+.42,exp(-pow((v-rc)/.028,2.))*.85);
 H*=1.-.30*exp(-pow((v-rc-.065)/.028,2.));
 for(float i=0.;i<4.;i++){float vi=.50+i*.115+(fbm(vec2(t*5.,40.+i*7.),5.)-.5)*.10,on=smoothstep(.42,.62,n(vec2(t*6.,60.+i*3.),6.));
  float d=(v-vi)/.010;H+=uFurrow*on*(-.24*exp(-d*d)+.13*exp(-pow(d-1.9,2.)*.6));}
 H=H*(1.-.82*K)+lip*.16*(1.-K);
 float cl=fbm(vec2(t*6.,v*2.6+80.),6.)*.65+fbm(vec2(t*26.,v*5.+90.),26.)*.35;
 H=mix(.30+.30*cl+.10*(D-.5)*v,H,uGrow);K*=smoothstep(.15,.8,uGrow);
 float fr=0.;{float id=floor(t*11.);for(float k=-1.;k<=1.;k++){float c=mod(id+k+11.,11.);vec2 a=vec2(c,7.)+uBorn.xy*53.;vec2 ce=vec2((id+k+.5+(h(a)-.5)*.8)/11.,.38+.5*h(a+4.));
  vec2 d=(vec2(t,v)-ce)*vec2(5.2,1.)/(.018+.030*h(a+9.));fr=max(fr,step(h(a+2.),uFreck)*(1.-smoothstep(.5,1.2,length(d)+(cl-.5)*1.1)));}}
 float zone=1.-smoothstep(rc-.10,rc+.30,v+(cl-.5)*.30-(H-.5)*.22);
 o=vec4(clamp(H,0.,1.),K,zone,min(cl*.86,.80)+fr*.2*smoothstep(.3,.9,uGrow));}`;

// Dye in the tissue. R = how much of the new colour has arrived. It seeps fast along the threads, slowly across, and hardly into crypts.
const DYE = `#version 300 es
precision highp float;uniform sampler2D uS,uMap;uniform vec2 uSize;uniform float uPour,uDrops,uSalt;out vec4 o;
float h(float a){return fract(sin(a*127.1+uSalt*311.7)*43758.5453);}
void main(){vec2 e=1./uSize,uv=gl_FragCoord.xy*e;vec4 m=textureLod(uMap,uv,3.);
 float k=texture(uS,uv).r,L=texture(uS,uv-vec2(e.x,0.)).r,R=texture(uS,uv+vec2(e.x,0.)).r,U=texture(uS,uv+vec2(0.,e.y)).r,D=texture(uS,uv-vec2(0.,e.y)).r;
 float open=(1.-.85*m.g),along=(.06+.18*smoothstep(.2,.7,m.r))*open;
 k+=along*(U+D-2.*k)+.055*open*(L+R-2.*k)+.042*open*(.55+.9*m.a)*k*(1.-k);
 for(float i=0.;i<16.;i++){if(i>=uDrops)break;vec2 d=uv-vec2((i+.15+.7*h(i+1.))/uDrops,.24+.16*h(i+20.));d.x-=floor(d.x+.5);
  k+=uPour*(.3+.7*h(i+40.))*(.15+1.3*smoothstep(.25,.65,m.r))*exp(-d.x*d.x*6000.-d.y*d.y*70.)*.45;}
 k+=uPour*.16*smoothstep(.30,.75,m.r)*exp(-pow((uv.y-.26)/.13,2.));
 o=vec4(min(k,1.));}`;

const SCENE = `#version 300 es
precision highp float;uniform sampler2D uMap,uDye;uniform vec2 uC,uGaze,uWob;
uniform float uR,uPupil,uOpen,uT,uRing,uFront,uBreath,uTint,uWave,uWinK,uLive,uTexW,uSlack,uSim,uSweep;
uniform vec3 uBase,uFib,uIn,uRim,uBase0,uFib0,uIn0,uRim0,uBg,uBgP,uW0,uW1,uW2,uW3,uW4;out vec4 o;
const float RS=1.72,RC=1.28,TAU=6.2831853;
float bar(vec2 p,vec2 c,vec2 s){float r=min(s.x,s.y)*.8;vec2 d=abs(p-c)-s+r;return 1.-smoothstep(-.005,.005,length(max(d,0.))+min(max(d.x,d.y),0.)-r);}
vec3 tone(vec3 b,vec3 f,float H,float soft){
 vec3 c=mix(b*.13,b*.92,smoothstep(.08,.60,H));c=mix(c,f,smoothstep(.46,1.,H)*.62);return c+b*.15*soft;}
float sag(float t,float v){return uSlack*sin(v*21.+4.*sin(t*TAU*9.))*v*(1.-v);} // threads go slack and wavy when the pupil widens
vec3 iris(vec2 q,vec2 par,out float pm){
 q-=uWob*max(0.,1.-dot(q,q));                                          // tissue swings after the eye stops
 float r=length(q),t=atan(q.y,q.x)/TAU+.5,p=uPupil,v=clamp((r-p)/(1.-p),0.,1.);t+=sag(t,v);
 float lod=max(0.,log2(uTexW/(TAU*max(r,.05)*uR)));
 vec4 m=textureLod(uMap,vec2(t,v),lod+1.);
 vec2 q2=q+par*(m.r-.45-.5*m.g)*.16;                                   // openings sit deeper than the threads
 t=atan(q2.y,q2.x)/TAU+.5;float v2=clamp((length(q2)-p)/(1.-p),0.,1.);t+=sag(t,v2);m=textureLod(uMap,vec2(t,v2),lod);
 float soft=textureLod(uMap,vec2(t,v2),lod+3.5).r,e=max(.0008,.75/uTexW*exp2(lod));
 float dt=textureLod(uMap,vec2(t+e,v2),lod).r-textureLod(uMap,vec2(t-e,v2),lod).r,dr=textureLod(uMap,vec2(t,v2+.010),lod).r-textureLod(uMap,vec2(t,v2-.010),lod).r;
 vec2 rad=normalize(q+1e-5),tan_=vec2(-rad.y,rad.x);
 float slope=dot(tan_*dt+rad*dr*.8,vec2(.62,-.78));
 // pigment soaks outwards from the collarette, a little ahead along the threads
 float reach=abs(v-.28)*1.15+(.5-m.a)*.75-(m.r-.5)*.16+.10,k=1.-smoothstep(uFront-.30,uFront,reach);
 if(uSim>.5)k=max(smoothstep(.12,1.05,textureLod(uDye,vec2(t,v2),0.).r+(m.r-.5)*.40),smoothstep(4.2,5.4,uFront));
 vec3 B=mix(uBase0,uBase,k),F=mix(uFib0,uFib,k),I=mix(uIn0,uIn,k),R=mix(uRim0,uRim,k);
 vec3 c=mix(tone(B,F,m.r,soft),tone(I,mix(I*1.25,F,.35),m.r,soft),m.b*.85);
 c*=.74+.52*smoothstep(.25,.75,m.a);                                   // uneven pigment
 c*=1.+clamp(slope*1.55,-.6,.9);
 c=mix(c,B*.085,m.g*.66);
 c=mix(c,mix(vec3(.13,.075,.04),B*.25,.35),smoothstep(.83,.95,m.a)*.80);
 float edge=smoothstep(.66,1.,v+(m.a-.5)*.10);c=mix(c,R*.13,edge*edge*.96);
 c=mix(c,R*(.35+.5*m.r),.42*smoothstep(.55,.80,v)*(1.-edge));
 float ruff=1.-smoothstep(.0,.055+.02*sin(t*TAU*58.),v);c=mix(c,vec3(.045,.028,.018),ruff*.85);
 float px=1.5/uR;pm=1.-smoothstep(p-px,p+px*2.,r+(m.r-.5)*.008);
 return c*(1.-pm);}
void main(){
 vec2 s=(gl_FragCoord.xy-uC)/uR;float px=1.3/uR,dd=length(s);
 vec3 bg=mix(uBg,uBgP,smoothstep(uWave-.5,uWave,dd));
 vec2 l=s;l.y+=s.x*.045;float k=clamp(1.-pow(abs(l.x)/1.72,2.),0.,1.);
 float shut=-.50*k,op=clamp(uOpen,0.,1.3);
 float top=mix(shut,.90*pow(k,.72)+uGaze.y*.07*k,op),bot=mix(shut,-.86*pow(k,.86)+uGaze.y*.04*k,min(op,1.12));
 float dT=top-l.y,dB=l.y-bot,ins=min(dT,dB),gap=smoothstep(0.,.02,uOpen);
 // lids, coloured page: the skin swells over the eyeball, as in the app
 vec2 b=l-uGaze*.16;float hgt=exp(-(b.x*b.x*.42+b.y*b.y*.80));vec2 g=vec2(-.84*b.x,-1.6*b.y)*hgt;
 vec3 c=bg*(1.+dot(g,vec2(-.38,.62))*.62);
 float cr=l.y-(top+.17+.05*k),fold=k*smoothstep(.15,.7,op);
 c*=1.-.42*fold*exp(-pow(cr/.030,2.));c+=bg*.30*fold*exp(-pow((cr-.055)/.05,2.));
 float seam=(1.-gap)+smoothstep(.25,0.,op);c*=1.-.75*clamp(seam,0.,1.)*k*exp(-pow((l.y-shut)/.016,2.));
 float rim=smoothstep(-.050,-.004,ins)*smoothstep(0.,.12,k)*smoothstep(.02,.3,op);
 c=mix(c,mix(bg*1.9+.02*uTint,uFib*.5,.18*uTint),rim*.75*uTint);
 // lids, black page: only grazing light, in grey
 float dark=1.-uTint;
 float graze=max(0.,dot(vec2(-1.1*b.x,-2.3*b.y)*exp(-(b.x*b.x*.55+b.y*b.y*1.15)),vec2(.30,-.70)));
 c+=dark*vec3(.048)*graze*graze*smoothstep(0.,.35,k);
 float cd=l.y-(top+.15+.05*k);
 c+=dark*vec3(.080)*k*smoothstep(.10,.6,op)*exp(-pow(cd/.018,2.))*(.55+.45*smoothstep(1.2,-1.2,l.x));
 c+=dark*vec3(.21)*exp(-pow((ins+.016)/.011,2.))*smoothstep(0.,.22,k)*(dT<dB?.55:1.)*smoothstep(.0,.25,op);
 float ln=l.y-shut;
 c+=dark*vec3(.34+.16*uBreath)*(1.-smoothstep(0.,.22,op))*exp(-pow(ln/.0075,2.))*pow(k,.8);
 c+=dark*vec3(.045+.03*uBreath)*(1.-smoothstep(0.,.3,op))*exp(-max(ln,0.)*9.)*smoothstep(-.004,.004,ln)*k;
 float in_=smoothstep(-px,px,ins)*gap*smoothstep(0.,px*3.,top-bot);
 if(in_>0.){
  float ya=uGaze.x*.34,pi_=uGaze.y*.26;
  mat3 Ry=mat3(cos(ya),0,-sin(ya),0,1,0,sin(ya),0,cos(ya)),Rx=mat3(1,0,0,0,cos(pi_),sin(pi_),0,-sin(pi_),cos(pi_)),M=Ry*Rx,Mt=transpose(M);
  float zs=-sqrt(RS*RS-1.),zc=-sqrt(RC*RC-1.);vec3 piv=vec3(0,0,zs);
  vec3 ro=Mt*(vec3(s,4.)-piv)+piv,rd=Mt*vec3(0,0,-1);
  vec3 oc=ro-piv;float B=dot(oc,rd),D=B*B-(dot(oc,oc)-RS*RS);
  vec3 e=uBg*.12*uTint,N=vec3(0,0,1);
  if(D>0.){vec3 hp=ro+rd*(-B-sqrt(D));N=normalize(hp-piv);vec3 Nw=M*N;
   float lam=clamp(dot(Nw,normalize(vec3(-.45,.55,.8))),0.,1.),rr=length(hp.xy);
   e=mix(vec3(.115)*lam*lam*lam,mix(uBg,uBase,.10)*(.16+.62*lam*lam),uTint)*mix(.30,1.,smoothstep(.96,1.32,rr));}
  vec3 cc=vec3(0,0,zc);oc=ro-cc;B=dot(oc,rd);D=B*B-(dot(oc,oc)-RC*RC);
  if(D>0.){vec3 hp=ro+rd*(-B-sqrt(D));
   if(hp.z>-.03){N=normalize(hp-cc);vec3 T=refract(rd,N,1./1.376);
    vec3 q=hp+T*((-.10-hp.z)/T.z);q.xy*=1.03;float r=length(q.xy),pm;
    vec3 i=iris(q.xy,T.xy/T.z,pm);
    i*=mix(1.+.30*dot(q.xy,vec2(.70,-.71)),1.,pm)*uLive;
    i+=i*exp(-dot(q.xy-vec2(.36,-.44),q.xy-vec2(.36,-.44))*3.2)*.62;   // light the cornea gathers on the far side
    i+=mix(uFib,vec3(.6),.3)*(exp(-pow((r-uPupil-.07-.02*sin(uT*3.))/.014,2.))*.55*uRing+exp(-pow((r-uPupil-.18-.05*sin(uT*3.-1.))/.05,2.))*.12*uRing);
    i+=uFib*pow(.5+.5*cos(atan(q.y,q.x)+uT*4.2),12.)*.55*uSweep*smoothstep(uPupil,uPupil+.1,r)*smoothstep(1.,.7,r); // thinking
    e=mix(i,e,smoothstep(.95,1.035,length(hp.xy)));}}
  vec3 Nw=M*N,Rf=reflect(vec3(0,0,-1),Nw);vec2 f=Rf.xy/(1.+Rf.z);
  float cor=1.-smoothstep(1.,1.35,length(s-uGaze*.4));
  vec2 w=mat2(.985,.17,-.17,.985)*(f-vec2(-.232,.222))/1.42;w.y+=w.x*w.x*.9;
  float hs[5]=float[5](.040,.078,.104,.064,.034);vec3 wc[5]=vec3[5](uW0,uW1,uW2,uW3,uW4);
  float sh=clamp(.66+3.*(w.y-w.x*.8),.26,1.);
  for(int i=0;i<5;i++)e+=mix(vec3(1.,.985,.96)*mix(.40,.80,max(uTint,.0)),wc[i]*1.15+.06,uWinK)*bar(w,vec2((float(i)-2.)*.041,0.),vec2(.0150,hs[i]))*sh*cor;
  e+=(uW1+uW2+uW3)*.33*uWinK*exp(-dot(w,w)*22.)*.30*cor;                // the picture's light on the wet surface
  e+=(1.-smoothstep(0.,.10,abs(length(f-vec2(0.,-.05))-.52)))*smoothstep(-.1,-.5,f.y)*.07*cor;
  e+=mix(vec3(.45),uFib,.5)*exp(-pow((dB-.045)/.016,2.))*.15*k;
  e*=mix(.12,1.,smoothstep(0.,.42,dT))*mix(.45,1.,smoothstep(0.,.12,dB));
  c=mix(c,e,in_);}
 o=vec4(c,1.);}`;

const DOWN = `#version 300 es
precision highp float;uniform sampler2D uS;uniform vec2 uPx;uniform float uCut;in vec2 vUv;out vec4 o;
void main(){vec3 c=(texture(uS,vUv+uPx*vec2(-1,-1)).rgb+texture(uS,vUv+uPx*vec2(1,-1)).rgb+texture(uS,vUv+uPx*vec2(-1,1)).rgb+texture(uS,vUv+uPx).rgb)*.25;
 float m=max(c.r,max(c.g,c.b));c*=max(0.,m-uCut)/max(m,1e-4);o=vec4(min(c,vec3(12.)),1.);}`;
const UP = `#version 300 es
precision highp float;uniform sampler2D uS;uniform vec2 uPx;in vec2 vUv;out vec4 o;
void main(){vec3 c=texture(uS,vUv).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2(i==0?1:i==1?-1:0,i==2?1:i==3?-1:0);c+=texture(uS,vUv+d*uPx).rgb*2.;}
 c+=texture(uS,vUv+uPx).rgb+texture(uS,vUv-uPx).rgb+texture(uS,vUv+uPx*vec2(1,-1)).rgb+texture(uS,vUv+uPx*vec2(-1,1)).rgb;o=vec4(c/16.,1.);}`;
const OUT = `#version 300 es
precision highp float;uniform sampler2D uS,uBl;uniform float uK;in vec2 vUv;out vec4 o;
float h2(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec3 c=texture(uS,vUv).rgb+texture(uBl,vUv).rgb*uK;float m=max(c.r,max(c.g,c.b));
 if(m>.8){float t=.8+.2*(1.-exp(-(m-.8)/.35));c=mix(c/m,vec3(1.),smoothstep(1.4,4.5,m)*.6)*t;}
 c+=(h2(gl_FragCoord.xy)-.5)/255.*step(.004,m);                       // no dither on true black
 o=vec4(max(c-.0015,0.),1.);}`;

const TEX_W = 3072, TEX_H = 640;
const calm = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const DYE_W = 384, DYE_H = 96;
let gl, P = {}, tissue, dye = [], chain = [], half, canvas, W = 1, H = 1, scale = 1, dead = false, clock0 = 0;
const T = () => (performance.now() - clock0) / 1000;

// ------------------------------------------------------------ the person's tissue
const TRAITS = { // smallest and largest value found in people's eyes, more or less
  uCollar: [0.17, 0.29], uZig: [0.35, 1.0], uCrypt: [0.10, 0.80], uFurrow: [0.15, 1.0], uWavy: [0.35, 1.0], uFreck: [0, 0.30], uCoarse: [0, 1]
};
const NAMES = Object.keys(TRAITS);
let born = [0, 0, 0], own = {}; // decided at birth
const now_ = { uGrow: 0, uFlow: 0 }, want = { uGrow: 0, uFlow: 0 };
let bakeNext = true, lastBake = -9;
const NEWBORN = { base: [0.155, 0.165, 0.18], fib: [0.33, 0.34, 0.36], in: [0.13, 0.135, 0.145], rim: [0.12, 0.125, 0.135] };
let shown = NEWBORN, soak = NEWBORN, nextColours = null, front = 9, song = null;

function birth(seed) {
  let s = seed >>> 0;
  const r = () => { s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; };
  born = [r(), r(), r()];
  for (const k of NAMES) own[k] = r();
  for (const k of NAMES) now_[k] = want[k] = TRAITS[k][0] + own[k] * (TRAITS[k][1] - TRAITS[k][0]);
  now_.uGrow = want.uGrow = 0.10; now_.uFlow = want.uFlow = 0;
  shown = soak = NEWBORN; nextColours = null; front = 9; song = null; bakeNext = true;
}
/**
 * grow 0..1: how mature the tissue is. colours: {base, fib, in, rim}. nudges: numbers 0..1, one per pick;
 * each moves one inherited trait a little, so what you like leaves a mark on the pattern too.
 */
function develop({ grow, colours = NEWBORN, nudges, at }, instant) {
  want.uGrow = grow;
  want.uFlow = nudges.length * 0.05;
  NAMES.forEach((k, i) => {
    let x = own[k];
    nudges.forEach((n, j) => { if (j % NAMES.length === i) x += (n - 0.5) * 0.5; });
    want[k] = TRAITS[k][0] + Math.min(1, Math.max(0, x)) * (TRAITS[k][1] - TRAITS[k][0]);
  });
  if (instant || calm.matches) { Object.assign(now_, want); shown = soak = colours; front = 9; bakeNext = true; return; }
  nextColours = colours;
  if (at) { glance = { x: at.x, y: at.y, until: T() + 1.1 }; delight = T() + 0.15; }
  busyUntil = T() + 8;
}
let windowColours = null, windowAt = -9;
/** Five colours of the picture being looked at, shown as light in the reflection. */
function see(five) { windowColours = five; windowAt = T(); }

// ------------------------------------------------------------ GL
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader failed');
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link failed');
  const u = {};
  for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i--;) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
  return { p, u };
}
function use(prog, vals, texs = {}) {
  gl.useProgram(prog.p);
  let unit = 0;
  for (const [k, t] of Object.entries(texs)) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(prog.u[k], unit++); }
  for (const [k, x] of Object.entries(vals)) {
    const loc = prog.u[k];
    if (!loc) continue;
    if (typeof x === 'number') gl.uniform1f(loc, x); else if (x.length === 2) gl.uniform2fv(loc, x); else gl.uniform3fv(loc, x);
  }
}
function target(w, h, float) {
  const t = gl.createTexture(), f = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (float) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  return { t, f, w, h };
}
const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
function into(t) { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height); }

function start(el, onLost) {
  canvas = el;
  clock0 = performance.now();
  try {
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); // no graphics card: the 2D eye is kinder to speech and playback
    if (!gl) return false;
    half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    P = { tissue: program(TRI, TISSUE), dye: program(TRI, DYE), scene: program(TRI, SCENE), down: program(TRI, DOWN), up: program(TRI, UP), out: program(TRI, OUT) };
  } catch (err) { console.warn('[Iris eye] 3D eye failed, using the 2D one:', err.message); gl = null; return false; }
  canvas.addEventListener('webglcontextlost', () => { dead = true; if (onLost) onLost(); }, { once: true });
  window.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY, at: performance.now() }; }, { passive: true });
  gl.bindVertexArray(gl.createVertexArray());
  tissue = target(TEX_W, TEX_H, false);
  gl.bindTexture(gl.TEXTURE_2D, tissue.t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  if (half) {
    dye = [target(DYE_W, DYE_H, true), target(DYE_W, DYE_H, true)];
    for (const d of dye) { gl.bindTexture(gl.TEXTURE_2D, d.t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
  }
  resize();
  requestAnimationFrame(frame);
  return true;
}
function resize() {
  if (!gl) return;
  W = innerWidth; H = innerHeight;
  const d = Math.min(devicePixelRatio || 1, 1.5) * scale, w = Math.max(2, Math.round(W * d)), h = Math.max(2, Math.round(H * d));
  if (chain.length && canvas.width === w && canvas.height === h) return;
  canvas.width = w; canvas.height = h;
  for (const c of chain) { gl.deleteTexture(c.t); gl.deleteFramebuffer(c.f); }
  chain = [target(w, h, half)];
  for (let i = 1; i < 6; i++) chain.push(target(Math.max(2, w >> i), Math.max(2, h >> i), half));
}

// ------------------------------------------------------------ life
const state = { mode: 'idle', hasSong: false, playing: false, shut: false }; // mode: idle | listening | thinking | choosing
const goal = { x: 0, y: 0, R: 0 }; // where the eye should be, in CSS px
// guide: the welcome holds the lids, { open, drowsy }. look: an element, 'left', 'right', { x, y } or null (the pointer).
const api = { state, goal, guide: null, look: null, start, resize, birth, develop, see, wake, cut, paint, blink() { blinkAt = T(); } };
const cur = { x: 0, y: 0, R: 0, open: 0, gx: 0, gy: 0, pupil: 0.3, ring: 0, sweep: 0, live: 0.98, tint: 0, wave: 9, win: 0, wx: 0, wy: 0 };
const vel = {};
let bg = [0, 0, 0], bgBefore = [0, 0, 0], held = null, cuts = 0;
let pointer = null, glance = null, delight = -9, last = 0, slow = 0, busyUntil = 0, blinkAt = 8, fix = { x: 0, y: 0, until: 0 }, dyeSteps = 0, pour = 0, salt = 1;
const ease = (k, to, tau, dt) => { cur[k] += (to - cur[k]) * (1 - Math.exp(-dt / tau)); };
/** A damped spring: hz = how stiff, damp 1 = no overshoot. */
function spring(k, to, hz, damp, dt, push = 0) {
  const w = hz * 6.2832, n = Math.max(1, Math.ceil(dt * w * 3)), h = dt / n;
  let v = vel[k] || 0;
  for (let i = 0; i < n; i++) { v += ((to - cur[k]) * w * w - 2 * damp * w * v) * h + push / n; cur[k] += v * h; }
  vel[k] = v;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** The drowsy lids fall shut, a second of black, then the eye opens all the way in the person's own colours. */
async function wake(swap) {
  const id = ++cuts, blink = gl && !calm.matches;
  busyUntil = T() + 6;
  if (blink) { held = 0; await wait(1450); }
  if (id !== cuts) return;
  if (swap) swap();
  held = null; fix.until = 0; blinkAt = T() + 6; busyUntil = T() + 5;
  if (blink) { cur.pupil = 0.52; vel.pupil = 0; } // wide from the dark; the light then makes it snap small
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** The colours of a song's cover, spreading over the page from the eye. null = black, and the person's own colours. */
function paint(palette) {
  bgBefore = bg;
  bg = palette ? rgb(palette.bg) : [0, 0, 0];
  song = palette ? { base: rgb(palette.outer), fib: rgb(palette.hi), in: rgb(palette.inner), rim: rgb(palette.outer) } : null;
  cur.wave = calm.matches || bg.every((v, i) => v === bgBefore[i]) ? 9 : 0;
  busyUntil = T() + 5;
}
// A blink is the cut between two songs: shut on one, open on the next. `ready` is a promise for
// the new cover's colours, `swap` changes the page while the eye is shut. Only the newest cut
// swaps, so skipping quickly never shows a song that is already gone.
async function cut(ready, swap) {
  const id = ++cuts, blink = gl && !calm.matches && !state.shut && !document.hidden;
  busyUntil = T() + 6;
  if (blink) held = 0;
  await Promise.all([ready, blink ? wait(170) : null]);
  if (id !== cuts) return;
  try { swap(); } finally {
    if (blink) await wait(90);
    if (id === cuts) {
      held = null; fix.until = 0; blinkAt = T() + 6;
      if (blink) { cur.pupil = 0.40; vel.pupil = 0; } // wide from the dark; the light then makes it snap small
    }
  }
}

function frame(ms) {
  if (dead) return;
  requestAnimationFrame(frame);
  if (document.hidden || !goal.R) return;
  const { mode, hasSong, playing } = state, guide = api.guide, drowsy = !!(guide && guide.drowsy), listening = mode === 'listening' && !drowsy;
  // Also while listening: 60 full-page frames a second would compete with the speech recognizer.
  const t = T(), quiet = (t > busyUntil || listening) && held === null && Math.abs(vel.open || 0) < 0.12 && t < blinkAt - 0.1;
  if (quiet && ms - last < 30 && (window.IRIS_FLAGS || {}).eyeThrottle !== false) return; // about 30 frames a second at rest
  if (ms - last > 45 && ms - last < 400) { if (++slow > 14 && scale > 0.45) { scale *= 0.8; slow = 0; resize(); } } else if (slow) slow -= 0.25; // weak graphics card: fewer pixels, not fewer frames
  const dt = Math.min(0.05, (ms - last) / 1000);
  last = ms;
  const still = calm.matches;

  // tissue: redrawn only while it is changing
  let moving = 0;
  for (const k in want) { const d = want[k] - now_[k]; moving = Math.max(moving, Math.abs(d)); now_[k] += d * (1 - Math.exp(-dt / 1.5)); }
  if (bakeNext || (moving > 0.0015 && t - lastBake > 0.045)) { bakeNext = false; lastBake = t; bake(); }
  // pigment: one soak at a time; if another pick is waiting, the current one hurries up
  const sim = dye.length > 0, end = sim ? 5.5 : 1.5;
  if (front < end) {
    front += sim ? dt * (nextColours ? 2.6 : 1) : dt * (nextColours ? 1.1 : 0.42) * (0.35 + front);
    if (sim) { pour = front < 0.9 ? 0.022 : 0; dyeSteps = Math.min(16, dyeSteps + dt * 120 * (nextColours ? 2.6 : 1)); while (dyeSteps >= 1) { dyeSteps--; seep(); } }
  } else if (nextColours) { shown = soak; soak = nextColours; nextColours = null; front = 0.02; if (sim) { salt = Math.random(); for (const d of dye) { into(d); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } } }

  // Lids. Half asleep they sink for some seconds, then catch themselves; a pick rouses the eye for a moment.
  const since = t - delight;
  let open = drowsy ? guide.open : { listening: 1.17, thinking: 0.8, choosing: 1.04 }[mode] || (guide ? guide.open : !hasSong ? 0.92 : playing ? 1 : 0.5);
  if (state.shut && !guide) open = 0; // microphone off
  if (drowsy && !still) {
    const c = (t % 6.4) / 6.4, sink = c < 0.84 ? (c / 0.84) ** 2 : 1 - (c - 0.84) / 0.16;
    open -= open * 0.36 * sink * (since > 0 && since < 4 ? 0.25 : 1);
    if (since > 0 && since < 3) open += 0.13 * Math.exp(-Math.max(0, since - 0.6) * 1.6);
  }
  const lazy = drowsy ? 0.30 : 0.11;
  if (since > 0 && since < 4.5) blinkAt = Math.max(blinkAt, t + 1.5); // nobody blinks while watching something change
  if (held !== null) open = held;
  else if (open > 0.2 && t > blinkAt && !still) { if (t < blinkAt + lazy) open = 0; else blinkAt = t + (drowsy ? 4 : 5) + Math.random() * 6; }
  if (!cur.R || still) { cur.x = goal.x; cur.y = goal.y; cur.R = goal.R; }
  if (still) { cur.open = open; vel.open = 0; }
  else if (open < cur.open - 0.02 && open === 0) spring('open', open, drowsy || (state.shut && held === null) ? 1.7 : 5, 1, dt);
  else spring('open', open, drowsy ? 0.75 : 1.9, drowsy ? 0.8 : 0.62, dt);
  if (cur.open < 0.003) { cur.open = 0; vel.open = Math.max(0, vel.open || 0); }
  for (const k of ['x', 'y', 'R']) if (!still) spring(k, goal[k], 0.9, 0.85, dt);

  // Pupils really do widen when people see something they love; in sudden light they snap small, overshoot and settle.
  const joy = since > 0 && since < 5 ? 0.15 * Math.min(1, since * 1.8) * Math.exp(-Math.max(0, since - 0.8) * 1.0) : 0;
  const hippus = still ? 0 : 0.008 * Math.sin(t * 0.9) + 0.005 * Math.sin(t * 2.3 + 1);
  const size = (drowsy ? 0.34 : { listening: 0.42, thinking: 0.21, choosing: 0.34 }[mode] || (hasSong && !playing ? 0.27 : 0.30)) + joy + hippus;
  if (still) cur.pupil = size; else spring('pupil', size, 0.85, 0.42, dt);
  cur.pupil = Math.min(0.6, Math.max(0.14, cur.pupil));
  ease('ring', listening ? 1 : 0, 0.18, dt);
  ease('sweep', mode === 'thinking' && !drowsy ? 1 : 0, 0.2, dt);
  ease('live', listening ? 1.08 : hasSong && !playing && mode === 'idle' ? 0.75 : 0.98, 0.22, dt);
  ease('tint', song ? 1 : 0, still ? 0.01 : 0.10, dt);
  ease('win', windowColours && t - windowAt < 2.2 ? 1 : 0, t - windowAt < 2.2 ? 0.12 : 0.7, dt);
  if (cur.wave < 8) cur.wave += dt * (1.2 + cur.wave * 2.6);

  // Gaze. Eyes don't glide: they jump to a spot, rest there, and jump again.
  let gx = 0, gy = 0;
  const look = api.look, box = look && look.getBoundingClientRect ? look.getBoundingClientRect() : null;
  if (look === 'right') gx = 0.8; else if (look === 'left') gx = -0.8;
  const at = glance && t < glance.until ? glance : box ? { x: box.left + Math.min(box.width, 300) / 2, y: box.top + box.height / 2 }
    : look ? (look.x === undefined ? null : look) : pointer && ms - pointer.at < 3500 ? pointer : null;
  if (at && !listening) {
    const dx = at.x - cur.x, dy = cur.y - at.y, l = Math.hypot(dx, dy) || 1, m = Math.min(0.8, l / (l + W * 0.25));
    gx = dx / l * m; gy = dy / l * m;
  }
  if (Math.hypot(gx - fix.gx, gy - fix.gy) > 0.05 || !(t < fix.until)) {
    const j = still ? 0 : 0.10;
    fix = { gx, gy, x: gx + (Math.random() - 0.5) * j, y: gy + (Math.random() - 0.5) * j, until: t + 0.8 + Math.random() * 2.2 };
    busyUntil = Math.max(busyUntil, t + 0.6);
  }
  const vx = vel.gx || 0, vy = vel.gy || 0;
  if (still) { cur.gx = gx; cur.gy = gy; } else for (const k of ['x', 'y']) spring('g' + k, fix[k], drowsy ? 1.6 : 4.2, 0.9, dt);
  if (!still) { spring('wx', 0, 8, 0.13, dt, -((vel.gx || 0) - vx) * 0.10); spring('wy', 0, 8, 0.13, dt, ((vel.gy || 0) - vy) * -0.10); }
  cur.wx = Math.max(-0.03, Math.min(0.03, cur.wx)); cur.wy = Math.max(-0.03, Math.min(0.03, cur.wy));
  draw(t, still);
}

function seep() {
  into(dye[1]);
  use(P.dye, { uSize: [DYE_W, DYE_H], uPour: pour, uDrops: 13, uSalt: salt }, { uS: dye[0].t, uMap: tissue.t });
  full();
  dye.reverse();
}
function bake() {
  into(tissue);
  use(P.tissue, { uSize: [TEX_W, TEX_H], uBorn: born, ...now_ });
  full();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tissue.t);
  gl.generateMipmap(gl.TEXTURE_2D);
}
function draw(t, still) {
  const d = canvas.width / W, a = song || soak, b = song || shown, w = windowColours || [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1], [1, 1, 1]];
  into(chain[0]);
  use(P.scene, {
    uC: [cur.x * d, (H - cur.y) * d], uGaze: [cur.gx, cur.gy], uR: cur.R * d, uPupil: cur.pupil, uOpen: cur.open, uT: still ? 0 : t, uRing: cur.ring,
    uFront: song ? 9 : front, uBreath: still ? 0.5 : 0.5 + 0.5 * Math.sin(t * 1.25), uTint: cur.tint, uWave: cur.wave, uWinK: cur.win, uLive: cur.live, uSweep: cur.sweep, uTexW: TEX_W,
    uWob: [cur.wx, cur.wy], uSlack: Math.max(0, cur.pupil - 0.30) * 0.055, uSim: dye.length && !song ? 1 : 0,
    uBase: a.base, uFib: a.fib, uIn: a.in, uRim: a.rim, uBase0: b.base, uFib0: b.fib, uIn0: b.in, uRim0: b.rim,
    uBg: bg, uBgP: bgBefore, uW0: w[0], uW1: w[1], uW2: w[2], uW3: w[3], uW4: w[4]
  }, dye.length ? { uMap: tissue.t, uDye: dye[0].t } : { uMap: tissue.t });
  full();
  for (let i = 1; i < chain.length; i++) {
    into(chain[i]); use(P.down, { uPx: [1 / chain[i - 1].w, 1 / chain[i - 1].h], uCut: i === 1 ? 0.62 : 0 }, { uS: chain[i - 1].t }); full();
  }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (let i = chain.length - 1; i > 1; i--) {
    into(chain[i - 1]); use(P.up, { uPx: [1 / chain[i].w, 1 / chain[i].h] }, { uS: chain[i].t }); full();
  }
  gl.disable(gl.BLEND);
  into(null); use(P.out, { uK: 0.16 }, { uS: chain[0].t, uBl: chain[1].t }); full();
}

return api;
})();
