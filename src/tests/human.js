// Human-likeness check: a bot plays the real hexa module at human pace to measure gold/sec,
// then every stage is checked: can a player with that income build each pipe before the water gets there?
global.window=global;global.localStorage={getItem(){return null},setItem(){}};global.addEventListener=()=>{};global.navigator={language:'ko'};
for (const f of ['core.js','save.js','economy.js','pipeboard.js']) require(''+__dirname+'/../js/'+f);
HP.audio={play(){},vibrate(){}};HP.ui={};HP.fx={};
require(''+__dirname+'/../js/hexa.js');
function botRate(colors, stones, level, think, skill, seed){
  let gold=0;const h=new HP.HexaPuzzle({rng:HP.RNG(seed),colors,stones,level,priceMult:1,firstAssist:true,onPop:i=>gold+=i.gold});
  h.pixel=()=>({x:0,y:0});
  const T=180;let t=0;
  while(t<T){h.update(think);t+=think;if(h.lockout>0)continue;
    const col=h.queue[0];const empt=h.cells.filter(c=>c.color<0&&!c.stone);if(!empt.length)continue;
    let scored=empt.map(c=>{c.color=col<0?0:col;const g=h.group(c,c.color).length;c.color=-1;return [g+Math.random()*0.5,c]}).sort((a,b)=>b[0]-a[0]);
    const pick=Math.random()<skill?scored[0][1]:scored[Math.floor(Math.random()*Math.min(4,scored.length))][1];
    h.place(pick);}
  return gold/T;
}
const R={};
for(const colors of [3,4,5,6]){const r=[];const rc=[];for(let s=0;s<6;s++){r.push(botRate(colors,2,1,1.6,0.9,s+1));rc.push(botRate(colors,2,1,2.4,0.6,s+11));}
 R[colors]={avg:r.reduce((a,b)=>a+b)/r.length,casual:rc.reduce((a,b)=>a+b)/rc.length,model:HP.StageGen.goldRate(colors,1)};}
console.log('gold/sec at level 1 (hexMult=1):');for(const c in R)console.log(' colors',c,'avg',R[c].avg.toFixed(2),'casual',R[c].casual.toFixed(2),'model',R[c].model.toFixed(2));
const WM=1+0.15*(+process.env.WL||0),POFF=+process.env.PO||0;const MAXL=+process.env.MAXL||80;console.log('waterLv',process.env.WL||0,'priceLv',POFF);
// per-stage feasibility
function feasible(st,rate){
  const sol=st.solution.slice().sort((a,b)=>a.dist-b.dist);const mult=1;
  let cum=0,acts=0,worst=1e9;
  for(const s of sol){const c=st.cells[s.y][s.x];
    if(!s.fixed){cum+=Math.max(1,Math.round(HP.CATALOG[s.type].price*mult)+POFF);acts+=1.2}
    if(c.kind==='ice'){cum+=c.iceCost;acts+=1}
    if(c.kind==='lock')acts+=1;
    let deadline=10+((s.tdist!=null?s.tdist:s.dist)-0.5)/(st.flowSpeed*WM)+st.grace*0.5;
    if(c.kind==='gate')deadline=Math.min(deadline,c.closeAt);
    const need=cum/rate+acts;worst=Math.min(worst,deadline-need);}
  return worst;
}
const bands=[[1,5],[6,15],[16,30],[31,50],[51,64],[65,69],[70,74],[75,75],[76,79],[80,80]];
let fails={avg:[],casual:[],verify:[],keys:[]};const rows=[];
for(const [a,b] of bands){let agg={len:0,turns:0,locks:0,colors:0,obst:0,spd:0,est:0,slackA:0,slackC:0,n:0,minA:1e9,minC:1e9};
 for(let L=a;L<=b;L++){const st=HP.StageGen.generate(L,L*101+7);
  if(!HP.StageGen.verify(st))fails.verify.push(L);
  const lk={},ky={};st.cells.flat().forEach(c=>{if(c.kind==='lock')lk[c.lockColor]=(lk[c.lockColor]||0)+1;if(c.kind==='key')ky[c.keyColor]=(ky[c.keyColor]||0)+1});
  for(const k in lk)if(!(ky[k]>=lk[k]))fails.keys.push(L);
  const P=HP.StageGen.params(L);const hm=HP.StageGen.hexMult(L);
  const bx=st.bonus?2:1;const sA=feasible(st,R[P.colors].avg*hm*bx*(+process.env.RS||1)), sC=feasible(st,R[P.colors].casual*hm*bx);
  if(sA<0)fails.avg.push(L); if(sC<0)fails.casual.push(L);
  agg.n++;agg.len+=st.solution.length;agg.turns+=st.turns;agg.locks+=Object.values(lk).reduce((x,y)=>x+y,0);agg.colors=Math.max(agg.colors,Object.keys(lk).length);
  agg.obst+=st.cells.flat().filter(c=>!['empty','source','sink','key'].includes(c.kind)).length;agg.spd+=st.flowSpeed;agg.est+=st.estTime;agg.slackA+=sA;agg.slackC+=sC;agg.minA=Math.min(agg.minA,sA);agg.minC=Math.min(agg.minC,sC);}
 const n=agg.n;rows.push([`${a}-${b}`,(agg.len/n).toFixed(1),(agg.turns/n).toFixed(1),(agg.locks/n).toFixed(1),agg.colors,(agg.obst/n).toFixed(1),(agg.spd/n).toFixed(3),(agg.est/n).toFixed(0)+'s',(agg.slackA/n).toFixed(1)+'s',agg.minA.toFixed(1),(agg.slackC/n).toFixed(1)+'s',agg.minC.toFixed(1)]);}
console.log('band | len | turns | locks | lockColors | obstacles | speed | estTime | avgPlayer slack(mean,min) | casual slack(mean,min)');
rows.forEach(r=>console.log(r.join(' | ')));
console.log('verify fails',fails.verify.length,fails.verify.slice(0,10),'key/lock mismatch',fails.keys.length);
console.log('avg player infeasible',fails.avg.length,fails.avg.slice(0,20));
console.log('casual player infeasible',fails.casual.length,fails.casual.slice(0,30));
// every lock must be a chokepoint: blocking it cuts at least one sink off from the sources
{let bad=[];const {DIRS}=HP;
for(let L=1;L<=MAXL;L++){const st=HP.StageGen.generate(L,L*101+7);const w=st.w,h=st.h,C=st.cells;
 const pass=(x,y,b)=>x>=0&&y>=0&&x<w&&y<h&&!(b&&b[0]===x&&b[1]===y)&&!['rock','blocked','trap','source','sink'].includes(C[y][x].kind);
 const reach=(b)=>{const seen=new Set(),q=[];for(const s of st.sources){const nx=s.x+DIRS[s.dir][0],ny=s.y+DIRS[s.dir][1];if(pass(nx,ny,b)){seen.add(nx+','+ny);q.push([nx,ny])}}
  while(q.length){const[x,y]=q.shift();for(let d=0;d<4;d++){const nx=x+DIRS[d][0],ny=y+DIRS[d][1];if(!seen.has(nx+','+ny)&&pass(nx,ny,b)){seen.add(nx+','+ny);q.push([nx,ny])}}}
  return st.sinks.filter(t=>seen.has((t.x+DIRS[t.dir][0])+','+(t.y+DIRS[t.dir][1]))).length};
 const base=reach(null);C.forEach((r,y)=>r.forEach((c,x)=>{if(c.kind==='lock'&&reach([x,y])>=base)bad.push(L)}));}
console.log('locks that can be bypassed:',bad.length,bad.slice(0,10));
const intro={};for(let L=1;L<=60;L++){const st=HP.StageGen.generate(L,L*101+7);const k=new Set(st.cells.flat().map(c=>c.kind));const lk=st.cells.flat().filter(c=>c.kind==='lock');
 for(const x of k)if(!intro[x])intro[x]=L; if(lk.length&&!intro['locks'+lk.length])intro['locks'+lk.length]=L;const cs=new Set(lk.map(c=>c.lockColor)).size;if(cs&&!intro['colors'+cs])intro['colors'+cs]=L;}
console.log('first appearance:',JSON.stringify(intro));}
