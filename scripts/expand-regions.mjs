import fs from "node:fs";
const {areas}=await import("../src/query.js");
for(const a of areas){
 if(a.id==="haenam"){fs.copyFileSync("public/data/current.json","public/data/regions/haenam.json");continue}
 process.env.VORTEX_AREA=a.id;
 const {url}=await import("../src/query.js?area="+a.id);
 for(let attempt=0;attempt<4;attempt++){
 try{
 const r=await fetch(url,{signal:AbortSignal.timeout(45000)});
 if(!r.ok)throw Error(r.status+" "+(await r.text()).slice(0,120));
 const rows=await r.json();
 if(!Array.isArray(rows)||rows.length!==150||!rows.some(x=>x.hourly.ocean_current_velocity.some(Number.isFinite)))throw Error("Invalid current");
 fs.writeFileSync("public/data/regions/"+a.id+".json",JSON.stringify({saved:Date.now(),rows}));
 console.log(a.id,rows.length,rows[0].hourly.time[0]);break;
 }catch(e){console.log(a.id,attempt,String(e));if(attempt===3)process.exitCode=1;else await new Promise(r=>setTimeout(r,15000))}
 }
}
