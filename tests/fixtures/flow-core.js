// The geometry of the flow tools, with no page in it: lines and outlines in, pieces out.
// A piece is { p, x, y, z, s, c, g }: middle, three axes (right-handed), size, colour, and g: 0 a block, 1 a wedge,
// 2 a cylinder, 3 a ball.
// A wedge is Roblox's: full height at +z, falling to nothing at -z, its right angle at -y +z. A cylinder lies along its x.
(root=>{
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len=a=>Math.hypot(a[0],a[1],a[2]),unit=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]},mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
const turn=(v,k,a)=>{const c=Math.cos(a),s=Math.sin(a);return add(add(mul(v,c),mul(cross(k,v),s)),mul(k,dot(k,v)*(1-c)))};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),rad=Math.PI/180,rnd=(i,k=0)=>{const x=Math.sin(i*12.9898+k*78.233+4.1)*43758.5453;return x-Math.floor(x)};
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const ease=(L,t)=>{const x=clamp(t,0,1)*(L.length-1),i=Math.min(Math.floor(x),L.length-2);return L[i]+(L[i+1]-L[i])*(x-i)};

// ---- what changes along a shape: `colours`, [{ t, c }], in place of c1 and c2, and `curves`, by name [{ t, v, e }],
// in place of a number. Straight between points; `e` is how far either way each piece may stray, by its own fixed chance.
// Round a loop t 1 is t 0, so the last point takes the first one's value; two colours go there and back.
const gap=(L,t)=>{let i=0;while(i<L.length-2&&L[i+1].t<t)i++;const a=L[i],b=L[i+1];return[a,b,clamp((t-a.t)/((b.t-a.t)||1),0,1)]};
const met=L=>[...L.slice(0,-1),{...L[0],t:1}];
const colourAt=(s,loop)=>{let L=(s.colours||[{t:0,c:s.c1},{t:1,c:s.c2}]).map(q=>({t:q.t,c:hex(q.c)}));if(loop)L=L.length>2?met(L):[L[0],{t:.5,c:L[1].c},{t:1,c:L[0].c}];return t=>{const[a,b,k]=gap(L,t);return mix(a.c,b.c,k)}};
const valueAt=(L,t,chance)=>{const[a,b,k]=gap(L,t),e=(a.e||0)+((b.e||0)-(a.e||0))*k;return a.v+(b.v-a.v)*k+(e?(chance*2-1)*e:0)};

// A smooth line through points. `sharp`, a flag for each point, stops the smoothing there: the line turns a corner.
// `loop`: it runs on from the last point into the first, and t 1 is t 0.
function curve(P,t,sharp,loop){const m=P.length,n=loop?m:m-1,x=loop?(t-Math.floor(t))*n:clamp(t,0,1)*n,i=Math.min(Math.floor(x),n-1),k=x-i,j=loop?(i+1)%m:i+1,b=P[i],c=P[j],a=sharp?.[i]?b:loop?P[(i+m-1)%m]:i>0?P[i-1]:P[0],d=sharp?.[j]?c:loop?P[(i+2)%m]:i<n-1?P[i+2]:c;
 return b.map((_,q)=>.5*(2*b[q]+(c[q]-a[q])*k+(2*a[q]-5*b[q]+4*c[q]-d[q])*k*k+(3*b[q]-a[q]-3*c[q]+d[q])*k*k*k))}
// `n` steps from 0 to 1, even but that each of `marks` is one of them, so that a corner has a piece's end on it.
function stepsOn(marks,n){n=Math.max(n,marks.length+1);const out=[0];let from=0,was=0;[...marks,1].forEach((mark,j)=>{const at=j===marks.length?n:clamp(Math.round(mark*n),from+1,n-(marks.length-j));for(let i=from+1;i<=at;i++)out.push(was+(mark-was)*(i-from)/(at-from));from=at;was=mark});return out}
// Points met by distance along them; `t` is how far through them that is.
function measured(p,loop){const N=p.length-1,T=[0];for(let i=1;i<=N;i++)T.push(T[i-1]+len(sub(p[i],p[i-1])));
 const L=T[N];return{L,T,corners:[],at:s=>{const d=(loop?s-Math.floor(s):clamp(s,0,1))*L;let a=1,b=N;while(a<b){const m=(a+b)>>1;if(T[m]<d)a=m+1;else b=m}const k=(d-T[a-1])/((T[a]-T[a-1])||1);return{p:mix(p[a-1],p[a],k),t:(a-1+k)/N}}}}
// The same line by distance along it.
function even(P,sharp,loop){const spans=loop?P.length:P.length-1,on=P.map((_,i)=>i).filter(i=>i&&i<spans&&sharp?.[i]),M=Math.max(24,P.length*12),N=on.length?spans*Math.ceil(M/spans):M;
 const e=measured(Array.from({length:N+1},(_,i)=>curve(P,i/N,sharp,loop)),loop);e.corners=on.map(i=>e.T[i*N/spans]/(e.L||1));return e}

// ---- cutting: every piece here is flat, `t` thick about its own plane, and may stand out by a quarter of that,
// where it saves one.
const LEAST=.004,slack=t=>Math.min(.1,t*.25);
// A triangle as one wedge where it has a right angle or nearly, else as two.
function triangle(A,B,C,t,c,out,f){
 const e=[len(sub(C,B)),len(sub(A,C)),len(sub(B,A))],TIE=1e-7,i=e[0]>=e[1]-TIE&&e[0]>=e[2]-TIE?0:e[1]>=e[2]-TIE?1:2,[a,p,q]=[[A,B,C],[B,C,A],[C,A,B]][i];
 // a: the widest corner; b: the further of the other two
 const far=len(sub(p,a))>=len(sub(q,a))-TIE,b=far?p:q,d=far?q:p,ab=sub(b,a),ad=sub(d,a),R=cross(ad,ab),l=len(R);if(l<1e-6)return;
 const most=slack(t),w=len(ab),u=mul(ab,1/w),dx=dot(ad,u),dy=l/w,v=mul(sub(ad,mul(u,dx)),1/dy);
 if(Math.abs(dx)<=most){if(dy<LEAST)return;
  const h=dx>0?dy*w/(w-dx):dy,top=dx>0?add(a,mul(v,h)):d,z=mul(u,-1);
  out.push({p:mul(add(b,top),.5),x:cross(v,z),y:v,z,s:[t,h,dx>0?w:w-dx],c,g:1,...f});return}
 const bd=sub(d,b),k=len(bd),h=l/k;if(h<LEAST)return;
 const x=mul(R,1/l),z=mul(bd,1/k),y=cross(z,x),w1=Math.abs(dot(ab,z)),w2=Math.abs(dot(ad,z));
 if(w1>LEAST)out.push({p:mul(add(a,b),.5),x,y,z,s:[t,h,w1],c,g:1,...f});
 if(w2>LEAST)out.push({p:mul(add(a,d),.5),x:mul(x,-1),y,z:mul(z,-1),s:[t,h,w2],c,g:1,...f})}
// A flat shape with two sides along U, `h` apart along V about `m`: from l0 to r0 on the lower, l1 to r1 on the upper.
// A block, and a wedge at each end that slants: 1 the block, 2 the left end, 4 the right, added up in `what`.
// False where no block fits between the ends.
function trapezoid(m,U,V,h,l0,r0,l1,r1,t,c,out,f,what=7){
 let l=Math.max(l0,l1),r=Math.min(r0,r1);const most=slack(t),L=Math.abs(l0-l1),R=Math.abs(r0-r1);if(r-l<-1e-6||h<LEAST)return false;
 const end=(at,w,low,z)=>{const y=low?V:mul(V,-1);out.push({p:add(m,mul(U,at)),x:cross(y,z),y,z,s:[t,h,w],c,g:1,...f})};
 if(L>most){if(what&2)end(l-L/2,L,l0<l1,U)}else l-=L;
 if(R>most){if(what&4)end(r+R/2,R,r0>r1,mul(U,-1))}else r+=R;
 if(what&1&&r-l>LEAST)out.push({p:add(m,mul(U,(l+r)/2)),x:U,y:V,z:cross(U,V),s:[r-l,h,t],c,g:0,...f});
 return true}
// Is this point inside the plate, and is the whole of a triangle inside one or another of them? A plate has no hollows,
// so three corners in one say it of all between them. What is not settled so is halved and asked again, `deep` times.
const inside=(e,p)=>{const w=sub(p,e.p);return Math.abs(dot(w,e.x))<=e.s[0]/2+.001&&Math.abs(dot(w,e.y))<=e.s[1]/2+.001&&Math.abs(dot(w,e.z))<=e.s[2]/2+.001};
function covered(A,B,C,L,deep=3){for(const e of L)if(inside(e,A)&&inside(e,B)&&inside(e,C))return true;if(!deep)return false;
 for(const p of[A,B,C])if(!L.some(e=>inside(e,p)))return false;
 const a=mix(B,C,.5),b=mix(C,A,.5),c=mix(A,B,.5);return covered(a,b,c,L,deep-1)&&covered(A,b,c,L,deep-1)&&covered(a,B,c,L,deep-1)&&covered(a,b,C,L,deep-1)}
// Four corners in order, parted along the shorter way across.
const halves=(a,b,c,d)=>len(sub(c,a))<=len(sub(d,b))+1e-7?[[a,b,c],[a,c,d]]:[[a,b,d],[b,c,d]];
// how thick what shows between plates is
const thin=(t,warp)=>Math.max(.05,Math.min(.16,t*.6),2*warp+.01);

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

// `n` strands laid round each other in a rope 1 across: how thick each is, how far out its middle is, and how thick a
// heart it takes to fill the hollow in the middle. They press into each other a little, as straw does.
function laid(n){if(n<2)return{thick:1,out:0,heart:0};const k=.935/Math.sin(Math.PI/n),r=.5/(1+k);return{thick:2*r,out:k*r,heart:k>1.15?2*(k-1)*r*1.25:0}}
// The pieces a path is made of, before any is made: for each strand of each lock its joints J, and between each two a
// piece's length l, width w, thickness th, and axes T along, X across and N out. E: the two edges of the ribbon at each
// joint, where the pieces each side of it should meet.
function strands(f){
 const o=f.s,V={...o.curves},K=Math.max(1,Math.round(o.locks)),all=[],loop=!!f.closed&&f.pts.length>2,shape=o.shape||'plate',R=clamp(Math.round(o.strands||1),1,6);
 if(f.pts.length<2)return all;
 const ends=L=>loop?[...L,L[0]]:L,sharp=f.pts.map(q=>!!q.sharp),base=even(f.pts.map(q=>q.p),sharp,loop),press=ends(f.pts.map(q=>q.w??1)),leans=ends(f.pts.map(q=>q.t??0));
 if(base.L<.2)return all;
 // where along the line is among its points: at one of them, what that has is had whole
 const spot=g=>g>=1?1:base.at(g).t;
 if(loop)for(const k of['width','tip','thick'])if(V[k])V[k]=met(V[k]);
 const wide=loop?[o.w0,o.w1,o.w1*.92+o.w0*.08,o.w0]:[o.w0,o.w1,o.w1*.92+o.w2*.08,o.w2],W=(s,g,luck)=>Math.max(.06,(V.width?valueAt(V.width,s,luck):ease(wide,s))*ease(press,spot(g)));
 // round a loop the twist comes to whole turns, a quarter for a square rope, so that its end is as its start
 const wind=(s,luck)=>V.twist?valueAt(V.twist,s,luck):o.twist*(o.wavy?Math.sin(s*9)*.35:s),whole=shape==='rope'?90:360,over=loop?wind(1,.5)-wind(0,.5):0,mend=loop?Math.round(over/whole)*whole-over:0;
 // a frame carried along the line, so nothing spins that was not asked to; what a loop is left with is spread along it
 const M=loop?Math.max(80,f.pts.length*8):80,F=[],A=[],in1=x=>loop?x:clamp(x,0,1);let n=f.face||[0,0,1],pt=null;
 for(let i=0;i<=M;i++){const a=base.at(in1(i/M-.008)).p,b=base.at(in1(i/M+.008)).p,t=unit(sub(b,a));if(pt){const ax=cross(pt,t),l=len(ax);if(l>1e-5)n=turn(n,mul(ax,1/l),Math.atan2(l,dot(pt,t)))}n=sub(n,mul(t,dot(n,t)));if(len(n)<1e-3)n=cross(t,Math.abs(t[1])<.9?[0,1,0]:[1,0,0]);n=unit(n);pt=t;F.push(n);A.push(t)}
 if(loop){const off=Math.atan2(dot(cross(F[M],F[0]),A[0]),dot(F[M],F[0]));for(let i=0;i<=M;i++)F[i]=turn(F[i],A[i],off*i/M)}
 const frameAt=s=>{const x=clamp(s,0,1)*M,i=Math.min(M-1,Math.floor(x));return unit(mix(F[i],F[i+1],x-i))};
 const way=(e,s,d=.01)=>unit(sub(e.at(in1(s+d)).p,e.at(in1(s-d)).p));
 for(let k=0;k<K;k++){
  const u=K>1?k/(K-1)-.5:0,j=K>1?rnd(k,1)-.5:0,short=K>1&&!loop?1-.34*rnd(k,2):1;
  let e=base;
  if(K>1){const P=[],m=Math.max(8,Math.min(30,Math.round(base.L/1.2)));
   for(let i=0;i<=m-(loop?1:0);i++){const at=i/m*short,s=loop?Math.sin(at*Math.PI)**2:at,b=base.at(at),N=frameAt(at),T=way(base,at),S=cross(T,N),g=.22+1.5*s**1.7,curl=o.curl*s**3*2.2;
    P.push(add(b.p,add(mul(S,o.spread*(u*g+.25*j*s)),add(mul(N,o.spread*.55*j*g),mul(S,Math.sin(s*7+k)*curl*.5*(u<0?-1:1))))))}
   e=even(P,null,loop)}
  const lay=laid(R),turns=R>1?(loop?Math.round((o.wind??2)*e.L/10):(o.wind??2)*e.L/10):0,step=Math.max(.12,o.piece*(1-o.overlap));
  for(let r=0;r<R+(lay.heart?1:0);r++){
   const heart=r===R,part=heart?lay.heart:lay.thick;let line=e;
   if(R>1&&!heart){const m=Math.min(4000,Math.max(48,Math.ceil(24*Math.abs(turns)),Math.round(e.L/step)*2)),P=[];
    for(let i=0;i<=m;i++){const s=i/m,T=way(e,s),N=unit(sub(frameAt(s*short),mul(T,dot(frameAt(s*short),T)))),a=(turns*s+r/R)*2*Math.PI;P.push(add(e.at(s).p,mul(add(mul(N,Math.cos(a)),mul(cross(T,N),Math.sin(a))),W(s,s*short,.5)*lay.out)))}
    line=measured(P,loop)}
   const L=line.L,z0=k*(R+1)+r,J=[],S=[];let cnt=clamp(Math.round(L/step),2,260);
   if(R>1&&!heart)cnt=Math.max(cnt,Math.min(2000,Math.ceil(12*Math.abs(turns))));
   cnt=Math.max(cnt,line.corners.length+1);if(loop)cnt=Math.max(4,2*Math.round(cnt/2));const at0=stepsOn(line.corners,cnt);
   if(shape==='bead'){
    // each as wide as the line says there, and touching the next: as many as come nearest to filling it, then all of
    // them made a little larger or smaller to fill it exactly
    const D=[],reach=[0];let x=0;while(D.length<4000){const s=x/L,d=W(s,s*short,rnd(z0*4096+D.length,33))*part;D.push(d);const q=D.length;reach.push(loop?reach[q-1]+d:q>1?reach[q-1]+(D[q-2]+d)/2:0);x+=d;if(reach[q]>=L&&(!loop||q%2===0)&&q>=(loop?4:2))break}
    let q=D.length;const s2=loop?2:1;if(q-s2>=(loop?4:2)&&L-reach[q-s2]<reach[q]-L)q-=s2;const g=L/reach[q];
    let at=0;for(let i=0;i<q;i++){if(i)at+=(D[i-1]+D[i])/2*g;const s=at/L;S.push({s,w:D[i]*g,T:way(line,s),N:frameAt(s*short),p:line.at(s).p})}
    for(const b of S){b.N=unit(sub(b.N,mul(b.T,dot(b.N,b.T))));b.X=unit(cross(b.T,b.N))}
    all.push({k,r,heart,loop,J,S,E:[]});continue}
   for(let i=0;i<=cnt;i++)J.push(line.at(loop&&i===cnt?0:at0[i]).p);
   for(let i=0;i<cnt;i++){
    const s=(at0[i]+at0[i+1])/2,g=s*short,z=R>1?z0*4096+i:k*cnt+i,D=sub(J[i+1],J[i]),l=len(D);if(l<1e-4){S.push(null);continue}
    const T=mul(D,1/l);let N=frameAt(g);N=unit(sub(N,mul(T,dot(N,T))));
    N=turn(N,T,(wind(s,rnd(z,31))+mend*s+(K>1?j*30:0))*rad);
    S.push({s,l,T,N,X:unit(cross(T,N)),tip:((V.tip?valueAt(V.tip,s,rnd(z,32)):o.tip)+ease(leans,spot(g))*35)*rad,
     w:W(s,g,rnd(z,33))*part,th:V.thick?Math.max(.05,valueAt(V.thick,s,rnd(z,34))):o.thick})}
   // Across a joint the edge runs half way between the two pieces' own. It reaches out to where their sides would cross
   // on the outside of a bend, though never far, and on the inside stops before the edge would turn back on itself.
   const at=j=>{const a=S[j-1]||(loop&&j===0?S[cnt-1]:null),b=S[j]||(loop&&j===cnt?S[0]:null),p=a||b,q=b||a,c=J[j];if(!p)return[c,c];const h=Math.min(p.w,q.w)/2;let B=add(p.X,q.X);if(len(B)<.2)B=q.X;B=unit(B);const m=Math.min(Math.abs(dot(B,q.T)),.999),out=h*Math.min(2,1/Math.sqrt(1-m*m)),room=m>1e-6?Math.min(out,Math.min(p.l,q.l)*.5/m):out,
     // which side of the bend is its inside
     s=dot(B,sub(q.T,p.T));return[sub(c,mul(B,s<0?room:out)),add(c,mul(B,s>0?room:out))]};
   all.push({k,r,heart,loop,J,S,E:shape==='plate'?J.map((_,j)=>at(j)):[]})}}
 return all}
// The ribbon a path of plates fills, as corners in order: what its holes are counted against.
const strip=f=>strands(f).flatMap(({S,E})=>E.length?S.flatMap((q,i)=>q?[[E[i][0],E[i][1],E[i+1][1],E[i+1][0]]]:[]):[]);
// A bend a round piece may turn by reaching into the next: past this a ball fills the corner.
const ELBOW=50*rad;
function pathPieces(f){
 const o=f.s,out=[],close=o.close!==false,shape=o.shape||'plate';
 for(const{k,r,heart,loop,J,S,E}of strands(f)){const n=S.length,P=[],colour=colourAt(o,loop),by=heart?.8:[1,.95,.88][r%3],next=j=>loop?S[(j+n)%n]:S[j],
   // how sharply the line bends into another piece
   bend=(q,m)=>m?Math.acos(clamp(dot(q.T,m.T),-1,1)):0;
  S.forEach((q,i)=>{if(!q){P.push(null);return}
   const dye=v=>colour(q.s).map(x=>x*v*by),{w,T,X}=q;
   if(shape==='bead'){P.push({p:q.p,x:T,y:q.N,z:X,s:[w,w,w],c:dye(1),g:3});return}
   const{l,N,th}=q,middle=mul(add(J[i],J[i+1]),.5);
   if(shape==='round'){const e=m=>{const h=bend(q,m);return close&&h<=ELBOW?Math.max(w*.08,w/2*Math.tan(h/2)*1.03):close&&m?0:w*.08},a0=e(next(i-1)),a1=e(next(i+1));
    P.push({p:add(middle,mul(T,(a1-a0)/2)),x:T,y:N,z:X,s:[l+a0+a1,w,w],c:dye(1),g:2});return}
   const Y=turn(T,X,-q.tip),Z=turn(N,X,-q.tip),c=dye((i+k)%2?1:.88),mid=add(middle,mul(N,.012*(i%2)));
   // standing on the line, its tall end behind
   if(shape==='fin'){P.push({p:add(middle,mul(Z,w/2)),x:X,y:Z,z:mul(Y,-1),s:[th,w,l*(close?1.02:1)],c,g:1});return}
   if(shape==='rope'){const e=m=>{const t=Math.tan(Math.max(bend(q,m)/2,.01));return m?w*.71*Math.min(t,1/t):0};P.push({p:mid,x:X,y:Y,z:Z,s:[w,Math.max(l/(1-o.overlap),close?l+2*Math.max(e(next(i-1)),e(next(i+1))):0),w],c,g:0});return}
   if(shape==='scale'){const a=turn(X,Z,45*rad),b=turn(Y,Z,45*rad),d=Math.max(w*.76,close?l*1.02:0);P.push({p:mid,x:a,y:b,z:Z,s:[d,d,th],c,g:0});return}
   let a0=0,a1=0;
   if(close){const C=[...E[i],...E[i+1]].map(p=>sub(p,mid));
    // where the ribbon turns too much within one piece for a flat one, it is cut to it
    if(Math.max(...C.map(p=>Math.abs(dot(p,N))))>th*.45){P.push({cut:true,c,th});return}
    // on a bend the outside edge is longer than the line: a piece reaches far enough to meet the next there, but not
    // so far that its inside corner comes out past the next one's outside
    const reach=(a,b,s,m)=>{const e=Math.max(dot(a,T)*s,dot(b,T)*s)-l/2;return!m||e<=0?0:Math.min(e,w/2*Math.min(1,1/Math.tan(Math.max(bend(q,m)/2,.01))))};
    a0=reach(C[0],C[1],-1,next(i-1));a1=reach(C[2],C[3],1,next(i+1))}
   P.push({p:add(mid,mul(T,(a1-a0)/2)),x:X,y:Y,z:Z,s:[w,Math.max(l/(1-o.overlap),l+a0+a1+(close?.04:0)),th],c,g:0})});
  P.forEach((e,i)=>{if(!e)return;const q=S[i];if(!e.cut)out.push(e);if(!close)return;
   if(shape==='round'){const m=next(i+1);if(m&&bend(q,m)>ELBOW){const d=Math.max(q.w,m.w);out.push({p:J[i+1],x:q.T,y:q.N,z:q.X,s:[d,d,d],c:e.c,g:3})}return}
   if(shape!=='plate')return;
   const[a,b]=E[i],[d,c]=E[i+1],parts=halves(a,b,c,d);
   if(e.cut){for(const[a,b,c]of parts)triangle(a,b,c,q.th,e.c,out);return}
   if([a,b,c,d].every(p=>inside(e,p)))return;
   const L=[e];for(const j of[i-1,i+1,i-2,i+2]){const g=P[loop?(j+n)%n:j];if(g&&!g.cut)L.push(g)}
   if(parts.every(([a,b,c])=>covered(a,b,c,L)))return;
   // seen along the piece, as wide as it: a block and what slants at its ends
   const m=mul(add(J[i],J[i+1]),.5),C=[a,b,c,d].map(p=>sub(p,m)),y=C.map(p=>dot(p,q.T)),x=C.map(p=>dot(p,q.X)),h=q.w/2,warp=Math.max(...C.map(p=>Math.abs(dot(p,q.N)))),on=(p,q,v)=>y[p]+(y[q]-y[p])*(v-x[p])/((x[q]-x[p])||1),
    col=e.c.map(v=>v*.93),t=thin(q.th,warp),under={under:1},Y=[on(0,1,-h),on(3,2,-h),on(0,1,h),on(3,2,h)];
   if(Math.max(...Y.map(Math.abs))<=q.l/2+2*h&&trapezoid(m,q.T,mul(q.X,-1),2*h,Y[2],Y[3],Y[0],Y[1],t,col,out,under))return;
   for(const[a,b,c]of parts)triangle(a,b,c,t,col,out,under)})}
 return out}

// The net a stack of rings makes: rows + 1 rings of n points, and how many rows and points it takes to keep its corners.
// `down`: how far down the stack each row is, 0 to 1. Chance belongs to the points, so what they bound still meets.
function net(f){
 const o=f.s,V=o.curves||{},R=[...f.rings].sort((a,b)=>b.y-a.y),most=Math.max(...R.map(r=>{if(plain(r.o))return 1;const P=pointsOf(r.o);return Math.round(startOf(P,r.o.front)*P.length*2)%2?P.length*2:P.length})),want=Math.max(3,Math.round(o.sides)*2),n=most>1?most*Math.max(1,Math.round(want/most)):want,even2=n%2?n+1:n;
 const N=most>1?n:even2,on=R.map((r,i)=>i/(R.length-1)).filter((_,i)=>i&&i<R.length-1&&R[i].sharp),rows=Math.max(Math.round(o.rows),on.length+1),at=stepsOn(on,rows),S=R.map(r=>ringShape(r.o)),top=R[0].y,H=(top-R[R.length-1].y)||1,bend=R.map(r=>!!r.sharp),G=[],down=[];
 const mids=R.map(r=>[r.x,r.y,r.z]);
 for(let i=0;i<=rows;i++){const t=at[i],row=[],c=curve(mids,t,bend),h=clamp((top-c[1])/H,0,1),tw=(V.twist?valueAt(V.twist,h,rnd(i,21)):o.turn*h*h)*rad,ct=Math.cos(tw),st=Math.sin(tw);down.push(h);
  for(let k=0;k<N;k++){const Q=R.map((r,q)=>{const[x,z]=S[q](k/N);return[x*r.rx,z*r.rz]}),v=curve(Q,t,bend),z=i*N+k,
    m=(1-(k%2)*(V.fold?clamp(valueAt(V.fold,h,rnd(z,22)),0,.95):o.fold*(.3+.7*h)))*(V.width?Math.max(0,valueAt(V.width,h,rnd(z,23))):1);row.push([c[0]+(v[0]*ct+v[1]*st)*m,c[1],c[2]+(v[1]*ct-v[0]*st)*m])}
  G.push(row)}
 return{G,n:N,rows,down}}
// Three ways to fill it. 'plates': a flat plate wherever one fits, and where the cloth turns or flares too much for a
// flat plate, blocks and wedges cut to it. 'fitted': cut everywhere. 'loose': plates everywhere, corners flying.
function ringPieces(f){
 const o=f.s,V=o.curves||{},out=[],colour=colourAt(o),{G,n,rows,down}=net(f),close=o.close!==false,skin=o.skin||'plates',Q=[];
 for(let i=0;i<rows;i++)for(let k=0;k<n;k++){const h=(down[i]+down[i+1])/2,z=i*n+k,tip=(V.tip?valueAt(V.tip,h,rnd(z,24)):o.tip)*rad,th=V.thick?Math.max(.05,valueAt(V.thick,h,rnd(z,25))):o.thick;
  const a=G[i+1][k],b=G[i+1][(k+1)%n],c=G[i][(k+1)%n],d=G[i][k],t=rows>1?i/(rows-1):0,q={a,b,c,d,th,col:colour(t).map(v=>v*(k%2?1:.86)),plate:null,cut:skin==='fitted',flat:null};Q.push(q);
  let X=add(sub(b,a),sub(c,d)),y=add(sub(d,a),sub(c,b));if(len(X)<1e-4||len(y)<1e-4){q.cut=true;continue}X=unit(X);const slant=Math.abs(dot(X,unit(y)));y=unit(sub(y,mul(X,dot(y,X))));const Z=unit(cross(X,y));
  const m=mul(add(add(a,b),add(c,d)),.25),C=[a,b,c,d].map(v=>sub(v,m)),wb=len(sub(b,a)),wt=len(sub(c,d)),w=Math.max(wb,wt),h2=(len(sub(d,a))+len(sub(c,b)))/2,warp=Math.max(...C.map(v=>Math.abs(dot(v,Z))));
  const x=C.map(v=>dot(v,X)),v=C.map(p=>dot(p,y)),most=slack(th);
  // flat enough, its rings side by side: where its two ends start and stop along them
  if(warp<=th*.45){const v0=Math.min(v[0],v[1]),v1=Math.max(v[2],v[3]);
   if(Math.abs(v[0]-v[1])<=most&&Math.abs(v[2]-v[3])<=most&&v[3]-v[0]>LEAST&&v[2]-v[1]>LEAST){const gl=(x[3]-x[0])/(v[3]-v[0]),gr=(x[2]-x[1])/(v[2]-v[1]);
    q.flat={m:add(m,mul(y,(v0+v1)/2)),X,y,h:v1-v0,l0:x[0]+(v0-v[0])*gl,r0:x[1]+(v0-v[1])*gr,l1:x[3]+(v1-v[3])*gl,r1:x[2]+(v1-v[2])*gr,warp}}}
  const lean=Math.max(Math.abs(x[0]-x[3]),Math.abs(x[1]-x[2]))/2;
  if(skin==='plates'&&(warp>th*.45||slant*h2>w*.3||lean>Math.max(.25,th*.8)||(w-Math.min(wb,wt))/2>Math.max(.12,th*.8)))q.cut=true;
  // a plate, made a little larger where that is enough to reach its corners
  const reach=(s,L)=>{const w=2*Math.max(...L.map(Math.abs))+.002;return close&&w>s&&w-s<=2*most?w:s};
  if(!q.cut)q.plate={p:m,x:X,y:turn(y,X,tip),z:turn(Z,X,tip),s:[reach(w*1.03+.03,x),reach(h2*(1+o.overlap),v),th],c:q.col,g:0}}
 const fill=(q,t,c,f,what)=>{const e=q.flat;if(e&&trapezoid(e.m,e.X,e.y,e.h,e.l0,e.r0,e.l1,e.r1,t,c,out,f,what))return;for(const[a,b,c2]of halves(q.a,q.b,q.c,q.d))triangle(a,b,c2,t,c,out,f)};
 Q.forEach((q,z)=>{const i=Math.floor(z/n),k=z%n,e=q.plate,th=q.th;if(q.cut){fill(q,th,q.col);return}out.push(e);if(!close)return;
  // whatever of the cloth is not in this plate or one beside it shows through: fill that, and no more
  const{a,b,c,d}=q,own=[a,b,c,d].map(p=>inside(e,p));if(own.every(v=>v))return;
  const L=[e];for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++){const r=i+u;if((!u&&!v)||r<0||r>=rows)continue;const g=Q[r*n+(k+v+n)%n].plate;if(g&&!L.includes(g))L.push(g)}
  if(halves(a,b,c,d).every(([a,b,c])=>covered(a,b,c,L)))return;
  const g=q.flat,under={under:1},col=q.col.map(v=>v*.93);let what=7;
  // the plate holds all but the ends that slant past it
  if(g&&[a,b,c,d].every(p=>{const w=sub(p,e.p);return Math.abs(dot(w,e.y))<=e.s[1]/2&&Math.abs(dot(w,e.z))<=th/2})){what=0;
   const at=(p,q,x0,x1,x)=>mix(p,q,clamp((x-x0)/((x1-x0)||1),0,1)),l=Math.max(g.l0,g.l1),r=Math.min(g.r0,g.r1);
   if(!(own[0]&&own[3])&&!covered(a,d,g.l0<g.l1?at(a,b,g.l0,g.r0,l):at(d,c,g.l1,g.r1,l),L))what|=2;
   if(!(own[1]&&own[2])&&!covered(b,c,g.r0>g.r1?at(a,b,g.l0,g.r0,r):at(d,c,g.l1,g.r1,r),L))what|=4;
   if(!what)return}
  fill(q,thin(th,g?g.warp:0),col,under,what)});
 return out}
const blockPieces=f=>f.blocks.map(b=>({p:b.p,x:[1,0,0],y:turn([0,1,0],[1,0,0],(b.a||0)*rad),z:turn([0,0,1],[1,0,0],(b.a||0)*rad),s:b.s,c:hex(b.c),g:0}));
const pieces=f=>f.type==='path'?pathPieces(f):f.type==='rings'?ringPieces(f):blockPieces(f);

// Where a ray first meets a piece: { t, n } or nothing.
function meet(q,eye,d){const o=sub(eye,q.p);
 if(q.g===3){const r=q.s[0]/2,b=dot(o,d),k=dot(d,d),h=b*b-k*(dot(o,o)-r*r);if(h<0)return null;const t=(-b-Math.sqrt(h))/k;return t>0?{t,n:unit(add(o,mul(d,t)))}:null}
 let a=-1e9,b=1e9,N=null;const cut=(e,g,h,n)=>{if(Math.abs(g)<1e-9)return e<=h;const t=(h-e)/g;if(g<0){if(t>a){a=t;N=n}}else if(t<b)b=t;return true};
 const O=[dot(o,q.x),dot(o,q.y),dot(o,q.z)],V=[dot(d,q.x),dot(d,q.y),dot(d,q.z)];
 for(let i=0;i<(q.g===2?1:3);i++)for(const s of[1,-1])if(!cut(O[i]*s,V[i]*s,q.s[i]/2,mul(q['xyz'[i]],s)))return null;
 if(q.g===1){const h=q.s[1],w=q.s[2];if(!cut(O[1]/h-O[2]/w,V[1]/h-V[2]/w,0,unit(add(mul(q.y,1/h),mul(q.z,-1/w)))))return null}
 if(q.g===2){const r=q.s[1]/2,k=V[1]*V[1]+V[2]*V[2],m=O[1]*V[1]+O[2]*V[2],c=O[1]*O[1]+O[2]*O[2]-r*r;
  if(k<1e-12){if(c>0)return null}else{const h=m*m-k*c;if(h<0)return null;const g=Math.sqrt(h),t=(-m-g)/k;if(t>a){a=t;N=unit(add(mul(q.y,O[1]+V[1]*t),mul(q.z,O[2]+V[2]*t)))}b=Math.min(b,(-m+g)/k)}}
 return a<=b&&b>0&&a>0&&N?{t:a,n:N}:null}
// Where a piece is cut by the level `y`: the corners of that, X and Z of each. Round ones are taken as 24-sided.
function level(q,y,H){
 if(q.g===3){const r=q.s[0]/2,h=r*r-(y-q.p[1])**2;if(h>0)for(let i=0;i<24;i++){const a=i/12*Math.PI,k=Math.sqrt(h);H.push([q.p[0]+Math.cos(a)*k,q.p[2]+Math.sin(a)*k])}return}
 const at=(x,v,z)=>add(q.p,add(mul(q.x,x*q.s[0]/2),add(mul(q.y,v*q.s[1]/2),mul(q.z,z*q.s[2]/2)))),E=q.g===2?Array.from({length:24},(_,i)=>[Math.cos(i/12*Math.PI),Math.sin(i/12*Math.PI)]):q.g===1?[[-1,-1],[-1,1],[1,1]]:[[-1,-1],[-1,1],[1,1],[1,-1]],n=E.length;
 const edge=(a,b)=>{if((a[1]-y)*(b[1]-y)<=0){const k=Math.abs(b[1]-a[1])<1e-9?0:(y-a[1])/(b[1]-a[1]),p=mix(a,b,k);H.push([p[0],p[2]]);if(Math.abs(b[1]-a[1])<1e-9)H.push([b[0],b[2]])}};
 for(let i=0;i<n;i++){const e=E[i],g=E[(i+1)%n];edge(at(-1,...e),at(1,...e));for(const x of[-1,1])edge(at(x,...e),at(x,...g))}}
// The points of a closed path that lies round what stands at height `y`, `gap` off it, `n` of them: for tying a rope.
// It is drawn tight, so that it lies on what stands out and passes over what is hollow.
function loopRound(P,y,gap,n=16){
 const H=[];for(const q of P)level(q,y,H);
 if(H.length<3)return[];
 H.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const half=L=>{const h=[];for(const p of L){while(h.length>1){const a=h[h.length-2],b=h[h.length-1];if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])<=1e-9)h.pop();else break}h.push(p)}h.pop();return h},hull=[...half(H),...half([...H].reverse())];
 // the hull moved out by `gap`, its corners round, and points at even steps along that
 const lie=g=>{const Q=[];hull.forEach((p,i)=>{const a=hull[(i+hull.length-1)%hull.length],b=hull[(i+1)%hull.length],n0=Math.atan2(-(p[0]-a[0]),p[1]-a[1]);let s=Math.atan2(-(b[0]-p[0]),b[1]-p[1])-n0;while(s<0)s+=2*Math.PI;const m=Math.max(1,Math.ceil(s/.2));for(let k=0;k<=m;k++){const t=n0+s*k/m;Q.push([p[0]+Math.cos(t)*g,y,p[1]+Math.sin(t)*g])}});Q.push(Q[0]);const L=measured(Q,true);return Array.from({length:n},(_,i)=>L.at(i/n).p)};
 // a smooth line through a few points cuts inside a corner: out until all of it is clear
 const clear=p=>{let m=-1e9;hull.forEach((a,i)=>{const b=hull[(i+1)%hull.length],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;m=Math.max(m,((p[0]-a[0])*(b[1]-a[1])-(p[2]-a[1])*(b[0]-a[0]))/l)});return m};
 let g=gap,Q=lie(g);for(let k=0;k<12;k++){const L=even(Q,null,true);let least=1e9;for(let i=0;i<n*8;i++)least=Math.min(least,clear(L.at(i/(n*8)).p));if(least>=gap-.005)break;g+=gap-least;Q=lie(g)}
 return Q.map(p=>({p}))}

const api={add,sub,mul,dot,cross,len,unit,mix,turn,clamp,rad,rnd,hex,ease,curve,even,triangle,trapezoid,covered,halves,colourAt,valueAt,OUTLINES,pointsOf,outlineAt,ringShape,plain,net,startOf,laid,strands,strip,measured,pathPieces,ringPieces,pieces,meet,loopRound};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Flow=api;
})(typeof self!=='undefined'?self:globalThis);
