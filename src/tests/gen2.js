global.window=global;global.localStorage={getItem(){return null},setItem(){}};global.addEventListener=()=>{};
for (const f of ['core.js','save.js','economy.js','pipeboard.js']) require(''+__dirname+'/../js/'+f);
const HP=window.HP;let fails=0;const t0=Date.now();const seen={};
for(let lv=1;lv<=150;lv++){const st=HP.StageGen.generate(lv,lv*101+7);
 if(!HP.StageGen.verify(st)){fails++;console.log('FAIL',lv)}
 const k={};st.cells.flat().forEach(c=>k[c.kind]=(k[c.kind]||0)+1);
 const ty={};st.solution.forEach(s=>ty[s.type]=(ty[s.type]||0)+1);
 for(const x in k)seen[x]=1;for(const x in ty)seen[x]=1;
 const S=st.sources[0],K=st.sinks[0];
 if([1,2,3,5,6,10,15,16,20,25,30,31,40,45,50,60,80,100,150].includes(lv))
  console.log(lv,st.w+'x'+st.h,'len',st.solution.length,'turns',st.turns,'dist',st.maxDist,'gold',st.minGold,'spd',st.flowSpeed.toFixed(3),'est',st.estTime+'s','srcs',st.sources.length,'sinks',st.sinks.length,'sameLine',S.x===K.x||S.y===K.y,JSON.stringify(k).replace(/"/g,''));}
console.log('kinds/types seen',Object.keys(seen).join(','));console.log('fails',fails,'ms',Date.now()-t0);
