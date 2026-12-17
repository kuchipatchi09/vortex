import fs from 'node:fs';
import {areas} from '../src/query.js';
import {field,xy} from '../src/engine/interpolation';
import {safe} from '../src/engine/physics';
import {graph} from '../src/algorithms/qlearning';
import {astar} from '../src/algorithms/astar';
for(const a of areas){const path='public/data/regions/'+a.id+'.json';if(!fs.existsSync(path))continue;let data=JSON.parse(fs.readFileSync(path,'utf8')),flow=field(data),points=a.places.map(p=>[Number(p[1]),Number(p[2])] as [number,number]);let env={flow,start:xy(points[0]),end:xy(points[1]),hour:9,weight:35,speedKnots:30};let g=graph(env),max=Math.max(...data.rows.flatMap(r=>r.hourly.ocean_current_velocity));let route=astar(g,max)(env);console.log(a.id,points.map(p=>safe(xy(p),xy(p),flow)),route.ok,route.path.length)}
