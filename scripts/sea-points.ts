import fs from 'node:fs';import {field,xy} from '../src/engine/interpolation';import {safe} from '../src/engine/physics';
let flow=field(JSON.parse(fs.readFileSync('public/data/regions/mokpo.json','utf8')));
for(let lat of [34.7,34.65,34.6,34.55])for(let lon of [125.8,125.85,125.9,125.95,126,126.05,126.1,126.15])if(safe(xy([lon,lat]),xy([lon,lat]),flow))console.log(lon,lat)
