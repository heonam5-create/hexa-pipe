global.window=global;global.localStorage={getItem(){return null},setItem(){}};global.addEventListener=()=>{};
for (const f of ['core.js','save.js','economy.js','pipeboard.js']) require(''+__dirname+'/../js/'+f);
const HP=window.HP; const assert=(c,m)=>{if(!c){console.log('FAIL',m);process.exitCode=1}else console.log('ok',m)};
function mk(w,h,src,sinks){const cells=[];for(let y=0;y<h;y++){const r=[];for(let x=0;x<w;x++)r.push({kind:'empty',pipe:null});cells.push(r)}
 const st={w,h,cells,sources:[src],sinks};cells[src.y][src.x]=Object.assign({kind:'source',pipe:null},src);sinks.forEach(s=>cells[s.y][s.x]=Object.assign({kind:'sink',pipe:null},s));return new HP.Board(st);}
function run(b){let r;const f=new HP.Flow(b,3,(e,d)=>{if(e==='done')r=d});f.start();for(let i=0;i<500&&!f.done;i++)f.update(0.05);return r;}
// straight line source(0,1)->E ... sink(4,1) dir W
let b=mk(5,3,{x:0,y:1,dir:1,id:0},[{x:4,y:1,dir:3,id:0}]);
[1,2,3].forEach(x=>b.place(x,1,'straight',1)); assert(b.traverse().complete,'straight line preview'); assert(run(b)==='win','straight line flow');
// rotate one wrong -> leak
b=mk(5,3,{x:0,y:1,dir:1,id:0},[{x:4,y:1,dir:3,id:0}]); [1,2,3].forEach(x=>b.place(x,1,'straight',1)); b.rotate(2,1); assert(run(b)==='leak','wrong rotation leaks');
// golden auto-connect in middle
b=mk(5,3,{x:0,y:1,dir:1,id:0},[{x:4,y:1,dir:3,id:0}]); b.place(1,1,'straight',1); b.place(2,1,'golden',0); b.place(3,1,'straight',1); assert(run(b)==='win','golden auto connects');
// tee leak then cap fixes
b=mk(5,3,{x:0,y:1,dir:1,id:0},[{x:4,y:1,dir:3,id:0}]); b.place(1,1,'straight',1); b.place(2,1,'tee',0); b.place(3,1,'straight',1);
// tee rot0 = W|E|S -> S leaks
assert(b.traverse().leaks.length===1,'tee shows 1 leak'); assert(b.applyCap(2,1),'cap applied'); assert(run(b)==='win','capped tee wins');
// bridge: two crossing flows don't mix
b=mk(5,5,{x:0,y:2,dir:1,id:0},[{x:4,y:2,dir:3,id:0}]); b.sources.push({x:2,y:0,dir:2,id:1}); b.cells[0][2]={kind:'source',dir:2,id:1,pipe:null}; b.sinks.push({x:2,y:4,dir:0,id:1}); b.cells[4][2]={kind:'sink',dir:0,id:1,pipe:null};
b.place(1,2,'straight',1); b.place(3,2,'straight',1); b.place(2,1,'straight',0); b.place(2,3,'straight',0); b.place(2,2,'bridge',0); assert(run(b)==='win','bridge two flows');
// unreached sink with T split to dead branch capped
b=mk(5,3,{x:0,y:1,dir:1,id:0},[{x:4,y:1,dir:3,id:0},{x:2,y:2,dir:0,id:1}]); [1,3].forEach(x=>b.place(x,1,'straight',1)); b.place(2,1,'tee',0); assert(run(b)==='win','tee splits to 2 sinks');
// economy
const e=new HP.Economy({gold:30}); e.level=1; assert(e.buy('straight')&&e.gold===12,'buy deducts'); assert(!e.buy('golden'),'cannot buy without gold');
assert(e.sell('straight')===9&&e.gold===21,'sell refunds 50%'); e.addInv('tee',1); e.couponActive=true; assert(e.sell('tee')===26,'coupon refunds 100%');
e.discount={type:'straight',t:5}; assert(e.price('straight')===11,'discount 40%');
