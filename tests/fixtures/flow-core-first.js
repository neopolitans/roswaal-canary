// The geometry of the flow tools, with no page in it: lines and outlines in, pieces out.
// A piece is { p, x, y, z, s, c, g }: middle, three axes (right-handed), size, colour, and g: 0 a block, 1 a wedge.
// A wedge is Roblox's: full height at +z, falling to nothing at -z, its right angle at -y +z.
(root=>{
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=a=>Math.hypot(a[0],a[1],a[2]),unit=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]},mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const turn=(v,k,a)=>{const c=Math.cos(a),s=Math.sin(a);return add(add(mul(v,c),mul(cross(k,v),s)),mul(k,dot(k,v)*(1-c)))};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),rad=Math.PI/180,rnd=(i,k=0)=>{const x=Math.sin(i*12.9898+k*78.233+4.1)*43758.5453;return x-Math.floor(x)};
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const ease=(L,t)=>{const x=clamp(t,0,1)*(L.length-1),i=Math.min(Math.floor(x),L.length-2);return L[i]+(L[i+1]-L[i])*(x-i)};

// A smooth line through points. `sharp`, a flag for each point, stops the smoothing there: the line turns a corner.
function curve(P,t,sharp){const n=P.length-1,x=clamp(t,0,1)*n,i=Math.min(Math.floor(x),n-1),k=x-i,b=P[i],c=P[i+1],a=i>0&&!sharp?.[i]?P[i-1]:sharp?.[i]?b:P[0],d=i<n-1&&!sharp?.[i+1]?P[i+2]:c;
 return b.map((_,q)=>.5*(2*b[q]+(c[q]-a[q])*k+(2*a[q]-5*b[q]+4*c[q]-d[q])*k*k+(3*b[q]-a[q]-3*c[q]+d[q])*k*k*k))}
// The same line by distance along it.
function even(P,sharp){const N=Math.max(24,P.length*12),T=[0],p=[curve(P,0,sharp)];for(let i=1;i<=N;i++){p.push(curve(P,i/N,sharp));T.push(T[i-1]+len(sub(p[i],p[i-1])))}
 const L=T[N];return{L,at:s=>{const d=clamp(s,0,1)*L;let a=1,b=N;while(a<b){const m=(a+b)>>1;if(T[m]<d)a=m+1;else b=m}const k=(d-T[a-1])/((T[a]-T[a-1])||1);return{p:mix(p[a-1],p[a],k),t:(a-1+k)/N}}}}

// A triangle as two wedges, `t` thick about its own plane, or one where it has a right angle.
function triangle(A,B,C,t,c,out,f){let E=[[A,B,C],[B,C,A],[C,A,B]].sort((q,r)=>len(sub(r[2],r[1]))-len(sub(q[2],q[1])))[0];const[a,b,d]=E,ab=sub(b,a),ad=sub(d,a),bd=sub(d,b),R=cross(ad,ab),l=len(R);if(l<1e-6)return;
 const x=mul(R,1/l),y=unit(cross(bd,x)),z=unit(bd),h=Math.abs(dot(ab,y)),w1=Math.abs(dot(ab,z)),w2=Math.abs(dot(ad,z));if(h<.004)return;
 if(w1>.004)out.push({p:mul(add(a,b),.5),x,y,z,s:[t,h,w1],c,g:1,...f});
 if(w2>.004)out.push({p:mul(add(a,d),.5),x:mul(x,-1),y,z:mul(z,-1),s:[t,h,w2],c,g:1,...f})}

// ---- outlines: closed shapes about 0, 0, about 1 across the middle to the edge. Points are { x, z, sharp }.
const circle=(n,f)=>Array.from({length:n},(_,i)=>f(i/n*2*Math.PI,i));
const OUTLINES={
 round:()=>circle(8,a=>({x:Math.sin(a),z:Math.cos(a)})),
 square:o=>{const r=clamp(o.corner??0,0,.95),P=[];if(r<.02)return[[1,1],[1,-1],[-1,-1],[-1,1]].map(([x,z])=>({x,z,sharp:true}));for(const[x,z]of[[1,1],[1,-1],[-1,-1],[-1,1]]){const s=x*z>0;P.push({x:s?x*(1-r):x,z:s?z:z*(1-r)},{x:x*(1-r*.29),z:z*(1-r*.29)},{x:s?x:x*(1-r),z:s?z*(1-r):z})}return P},
 polygon:o=>circle(Math.round(o.points??6),a=>({x:Math.sin(a),z:Math.cos(a),sharp:true})),
 star:o=>circle(Math.round(o.points??5)*2,(a,i)=>{const r=i%2?o.inner??.45:1;return{x:Math.sin(a)*r,z:Math.cos(a)*r,sharp:true}}),
 flower:o=>circle(Math.round(o.points??6)*2,(a,i)=>{const r=i%2?o.inner??.7:1;return{x:Math.sin(a)*r,z:Math.cos(a)*r,sharp:!!(i%2)}}),
 leaf:()=>[{x:0,z:1.25,sharp:true},{x:.62,z:.45},{x:.7,z:-.25},{x:0,z:-1.05,sharp:true},{x:-.7,z:-.25},{x:-.62,z:.45}],
 heart:()=>[{x:0,z:.55,sharp:true},{x:.5,z:1},{x:1,z:.55},{x:.8,z:-.15},{x:0,z:-1.05,sharp:true},{x:-.8,z:-.15},{x:-1,z:.55},{x:-.5,z:1}],
};
const pointsOf=o=>o?.kind==='own'?o.pts:(OUTLINES[o?.kind]||OUTLINES.round)(o||{});
// `u` from 0 to 1 round an outline, its points at even steps, so that points of one ring lead to points of the next.
function outlineAt(P,u){const n=P.length,x=((u%1)+1)%1*n,i=Math.floor(x)%n,k=x-Math.floor(x),g=j=>P[(j%n+n)%n],b=g(i),c=g(i+1),a=b.sharp?b:g(i-1),d=c.sharp?c:g(i+2),
 f=q=>.5*(2*b[q]+(c[q]-a[q])*k+(2*a[q]-5*b[q]+4*c[q]-d[q])*k*k+(3*b[q]-a[q]-3*c[q]+d[q])*k*k*k);if(b.sharp&&c.sharp)return[b.x+(c.x-b.x)*k,b.z+(c.z-b.z)*k];return[f('x'),f('z')]}
// where round an outline its front is, to the nearest point or half way between two, so that rings line up without a twist
// (`front`, kept by an outline of one's own, says which point, so that moving points never slides the cloth round)
function startOf(P,front){if(front!=null)return front/P.length;const m=P.length*2;let best=0,least=9;for(let i=0;i<m;i++){const[x,z]=outlineAt(P,i/m),a=Math.abs(Math.atan2(x,z));if(a<least-1e-6){least=a;best=i}}return best/m}
const plain=o=>!o||!o.kind||o.kind==='round';
// An outline laid out as { at(u) } where every ring of a stack turns the same way round from its front.
function ringShape(o){if(plain(o))return u=>[Math.sin(u*2*Math.PI),Math.cos(u*2*Math.PI)];const P=pointsOf(o),r=(o.rot||0)*rad,c=Math.cos(r),s=Math.sin(r),u0=startOf(P,o.front);return u=>{const[x,z]=outlineAt(P,u+u0);return[x*c+z*s,z*c-x*s]}}

function pathPieces(f){
 const o=f.s,out=[],A=hex(o.c1),B=hex(o.c2),K=Math.max(1,Math.round(o.locks)),close=o.close!==false;
 if(f.pts.length<2)return out;
 const sharp=f.pts.map(q=>!!q.sharp),base=even(f.pts.map(q=>q.p),sharp),press=f.pts.map(q=>q.w??1),leans=f.pts.map(q=>q.t??0);
 if(base.L<.2)return out;
 // a frame carried along the line, so nothing spins that was not asked to
 const M=80,F=[];let n=f.face||[0,0,1],pt=null;
 for(let i=0;i<=M;i++){const a=base.at(Math.max(0,i/M-.008)).p,b=base.at(Math.min(1,i/M+.008)).p,t=unit(sub(b,a));if(pt){const ax=cross(pt,t),l=len(ax);if(l>1e-5)n=turn(n,mul(ax,1/l),Math.atan2(l,dot(pt,t)))}n=sub(n,mul(t,dot(n,t)));if(len(n)<1e-3)n=cross(t,Math.abs(t[1])<.9?[0,1,0]:[1,0,0]);n=unit(n);pt=t;F.push(n)}
 const frameAt=s=>{const x=clamp(s,0,1)*M,i=Math.min(M-1,Math.floor(x));return unit(mix(F[i],F[i+1],x-i))};
 for(let k=0;k<K;k++){
  const u=K>1?k/(K-1)-.5:0,j=K>1?rnd(k,1)-.5:0,short=K>1?1-.34*rnd(k,2):1;
  let e=base;
  if(K>1){const P=[],m=Math.max(8,Math.min(30,Math.round(base.L/1.2)));
   for(let i=0;i<=m;i++){const s=i/m*short,b=base.at(s),N=frameAt(s),T=unit(sub(base.at(Math.min(1,s+.01)).p,base.at(Math.max(0,s-.01)).p)),S=cross(T,N),g=.22+1.5*s**1.7,curl=o.curl*s**3*2.2;
    P.push(add(b.p,add(mul(S,o.spread*(u*g+.25*j*s)),add(mul(N,o.spread*.55*j*g),mul(S,Math.sin(s*7+k)*curl*.5*(u<0?-1:1))))))}
   e=even(P)}
  const step=Math.max(.12,o.piece*(1-o.overlap)),cnt=clamp(Math.round(e.L/step),2,260),J=[];
  for(let i=0;i<=cnt;i++)J.push(e.at(i/cnt).p);
  const D=[];for(let i=0;i<cnt;i++)D.push(sub(J[i+1],J[i]));
  for(let i=0;i<cnt;i++){
   const s=(i+.5)/cnt,g=s*short,l=len(D[i]);if(l<1e-4)continue;
   const T=mul(D[i],1/l);let N=frameAt(g);N=unit(sub(N,mul(T,dot(N,T))));
   N=turn(N,T,(o.twist*(o.wavy?Math.sin(s*9)*.35:s)+(K>1?j*30:0))*rad);
   let X=unit(cross(T,N));const tip=(o.tip+ease(leans,g)*35)*rad;let Y=turn(T,X,-tip),Z=turn(N,X,-tip);
   const w=Math.max(.06,ease([o.w0,o.w1,o.w1*.92+o.w2*.08,o.w2],s)*ease(press,g));
   // on a bend the outside edge is longer than the line: each piece reaches far enough to meet the next there
   let a0=0,a1=0;if(close){const side=q=>{if(!q||len(q)<1e-4)return 0;const v=unit(q);return Math.min(1.2,Math.abs(Math.atan2(dot(v,X),dot(v,T))))};a0=side(D[i-1])/2;a1=side(D[i+1])/2}
   const more=w/2*(Math.tan(a0)+Math.tan(a1)),L=Math.max(l/(1-o.overlap),l+more+(close?.04:0)),slide=w/4*(Math.tan(a1)-Math.tan(a0));
   let size=[w,L,o.thick];if(o.shape==='rope')size=[w,l/(1-o.overlap),w];
   if(o.shape==='scale'){const q=turn(X,Z,45*rad),r=turn(Y,Z,45*rad);X=q;Y=r;const d=Math.max(w*.76,close?l*1.02:0);size=[d,d,o.thick]}
   const c=mix(A,B,s),sh=(i+k)%2?1:.88;
   out.push({p:add(add(mul(add(J[i],J[i+1]),.5),mul(T,o.shape==='plate'?slide:0)),mul(N,.012*(i%2))),x:X,y:Y,z:Z,s:size,c:c.map(v=>v*sh),g:0});
  }}
 return out}

// The net a stack of rings makes: rows + 1 rings of n points, and how many rows and points it takes to keep its corners.
function net(f){
 const o=f.s,R=[...f.rings].sort((a,b)=>b.y-a.y),most=Math.max(...R.map(r=>{if(plain(r.o))return 1;const P=pointsOf(r.o);return Math.round(startOf(P,r.o.front)*P.length*2)%2?P.length*2:P.length})),want=Math.max(3,Math.round(o.sides)*2),n=most>1?most*Math.max(1,Math.round(want/most)):want,even2=n%2?n+1:n;
 const N=most>1?n:even2,rows=Math.max(1,Math.round(o.rows)),S=R.map(r=>ringShape(r.o)),top=R[0].y,H=(top-R[R.length-1].y)||1,bend=R.map(r=>!!r.sharp),G=[];
 const mids=R.map(r=>[r.x,r.y,r.z]);
 for(let i=0;i<=rows;i++){const t=i/rows,row=[],c=curve(mids,t,bend),h=clamp((top-c[1])/H,0,1),tw=o.turn*rad*h*h,ct=Math.cos(tw),st=Math.sin(tw);
  for(let k=0;k<N;k++){const Q=R.map((r,q)=>{const[x,z]=S[q](k/N);return[x*r.rx,z*r.rz]}),v=curve(Q,t,bend),m=1-(k%2)*o.fold*(.3+.7*h);row.push([c[0]+(v[0]*ct+v[1]*st)*m,c[1],c[2]+(v[1]*ct-v[0]*st)*m])}
  G.push(row)}
 return{G,n:N,rows}}
// Three ways to fill it. 'plates': a flat plate wherever one fits, and where the cloth turns or flares too much for a
// flat plate, wedges cut to it. 'fitted': wedges everywhere. 'loose': plates everywhere, corners flying.
function ringPieces(f){
 const o=f.s,out=[],A=hex(o.c1),B=hex(o.c2),{G,n,rows}=net(f),close=o.close!==false,skin=o.skin||'plates',tip=o.tip*rad,Q=[];
 for(let i=0;i<rows;i++)for(let k=0;k<n;k++){
  const a=G[i+1][k],b=G[i+1][(k+1)%n],c=G[i][(k+1)%n],d=G[i][k],t=rows>1?i/(rows-1):0,q={a,b,c,d,col:mix(A,B,t).map(v=>v*(k%2?1:.86)),plate:null,cut:skin==='fitted'};Q.push(q);
  let X=add(sub(b,a),sub(c,d)),y=add(sub(d,a),sub(c,b));if(len(X)<1e-4||len(y)<1e-4){q.cut=true;continue}X=unit(X);const slant=Math.abs(dot(X,unit(y)));y=unit(sub(y,mul(X,dot(y,X))));const Z=unit(cross(X,y));
  const m=mul(add(add(a,b),add(c,d)),.25),C=[a,b,c,d].map(v=>sub(v,m)),wb=len(sub(b,a)),wt=len(sub(c,d)),w=Math.max(wb,wt),h=(len(sub(d,a))+len(sub(c,b)))/2,warp=Math.max(...C.map(v=>Math.abs(dot(v,Z))));
  if(skin==='plates'&&(warp>o.thick*.45||slant*h>w*.3||(w-Math.min(wb,wt))/2>Math.max(.12,o.thick*.8)))q.cut=true;
  if(!q.cut)q.plate={p:m,x:X,y:turn(y,X,tip),z:turn(Z,X,tip),s:[w*1.03+.03,h*(1+o.overlap),o.thick],c:q.col,g:0}}
 const split=(q,th,cc,x)=>{const{a,b,c,d}=q;if(len(sub(c,a))<=len(sub(d,b))){triangle(a,b,c,th,cc,out,x);triangle(a,c,d,th,cc,out,x)}else{triangle(a,b,d,th,cc,out,x);triangle(b,c,d,th,cc,out,x)}};
 // is this point of the surface behind one of the plates round it?
 const near=(i,k,p)=>{for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){const r=i+u;if(r<0||r>=rows)continue;const e=Q[r*n+(k+v+n)%n].plate;if(!e)continue;const w=sub(p,e.p);if(Math.abs(dot(w,e.x))<=e.s[0]/2+.001&&Math.abs(dot(w,e.y))<=e.s[1]/2+.001&&Math.abs(dot(w,e.z))<=Math.max(.16,o.thick*.75))return true}return false};
 const S=[[0,0],[.5,0],[1,0],[0,.5],[.5,.5],[1,.5],[0,1],[.5,1],[1,1],[.25,.25],[.75,.75]];
 Q.forEach((q,z)=>{const i=Math.floor(z/n),k=z%n;if(q.cut){split(q,o.thick,q.col);return}out.push(q.plate);
  if(close&&S.some(([u,v])=>!near(i,k,mix(mix(q.a,q.b,u),mix(q.d,q.c,u),v))))split(q,Math.max(.05,Math.min(.16,o.thick*.6)),q.col.map(v=>v*.93),{under:1})});
 return out}
const blockPieces=f=>f.blocks.map(b=>({p:b.p,x:[1,0,0],y:turn([0,1,0],[1,0,0],(b.a||0)*rad),z:turn([0,0,1],[1,0,0],(b.a||0)*rad),s:b.s,c:hex(b.c),g:0}));
const pieces=f=>f.type==='path'?pathPieces(f):f.type==='rings'?ringPieces(f):blockPieces(f);

// Where a ray first meets a piece: { t, n } or nothing.
function meet(q,eye,d){const o=sub(eye,q.p);let a=-1e9,b=1e9,N=null;const cut=(e,g,h,n)=>{if(Math.abs(g)<1e-9)return e<=h;const t=(h-e)/g;if(g<0){if(t>a){a=t;N=n}}else if(t<b)b=t;return true};
 const O=[dot(o,q.x),dot(o,q.y),dot(o,q.z)],V=[dot(d,q.x),dot(d,q.y),dot(d,q.z)];
 for(let i=0;i<3;i++)for(const s of[1,-1])if(!cut(O[i]*s,V[i]*s,q.s[i]/2,mul(q['xyz'[i]],s)))return null;
 if(q.g===1){const h=q.s[1],w=q.s[2];if(!cut(O[1]/h-O[2]/w,V[1]/h-V[2]/w,0,unit(add(mul(q.y,1/h),mul(q.z,-1/w)))))return null}
 return a<=b&&b>0&&a>0&&N?{t:a,n:N}:null}

const api={add,sub,mul,dot,cross,len,unit,mix,turn,clamp,rad,rnd,hex,ease,curve,even,triangle,OUTLINES,pointsOf,outlineAt,ringShape,plain,net,startOf,pathPieces,ringPieces,pieces,meet};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Flow=api;
})(typeof self!=='undefined'?self:globalThis);
