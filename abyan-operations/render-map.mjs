import { createReadStream, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createCanvas } from '@napi-rs/canvas';

const [source, output, dataDate, firstZoom = 8, lastZoom = 15, part = 0, parts = 1] = process.argv.slice(2);
if (!source || !output || !/^\d{4}-\d\d-\d\d$/.test(dataDate ?? '')) {
  throw new Error('Usage: node render-map.mjs <source directory> <new output directory> <OSM date>');
}
const { default: parsePbf } = await import('./.data/map-sources/tools/node_modules/osm-pbf-parser/index.js');
const { fromFile } = await import('./.data/map-sources/tools/node_modules/geotiff/dist-module/geotiff.js');
const west = 44.65, south = 12.60, east = 47.55, north = 15.05;
const inArea = (lon, lat) => lon >= west - .05 && lon <= east + .05 && lat >= south - .05 && lat <= north + .05;
const mainRoad = /^(motorway|trunk|primary|secondary)$/;
const minorRoad = /^(tertiary|unclassified|residential|track|service)$/;
const places = /^(city|town|village|hamlet)$/;
const nodes = new Map();
const lines = [], labels = [];
const pbf = join(source, 'yemen-complete.pbf');
if (readFileSync(pbf).length !== 43517628) throw new Error('Yemen extract is incomplete');
for await (const batch of Readable.wrap(createReadStream(pbf).pipe(parsePbf()))) {
  for (const item of batch) {
    const tags = item.tags ?? {};
    const label = tags['name:ar'] || tags.name || tags.ref;
    const valley = tags.natural === 'valley';
    if (item.type === 'node' && inArea(item.lon, item.lat)) {
      const point = [item.lon, item.lat];
      nodes.set(item.id, point);
      if (label && (places.test(tags.place) || valley)) labels.push({ point, label, zoom: valley ? 10 : /city|town/.test(tags.place) ? 8 : tags.place === 'village' ? 10 : 12, water: valley, kind: valley ? 'water' : 'place' });
    }
    if (item.type !== 'way') continue;
    const water = valley || /^(river|stream|wadi)$/.test(tags.waterway);
    const major = mainRoad.test(tags.highway);
    if (!water && !major && !minorRoad.test(tags.highway)) continue;
    const points = item.refs.map(id => nodes.get(id));
    if (!points.some((point, i) => point && points[i + 1])) continue;
    const visible = points.filter(Boolean);
    lines.push({ points, major, water, dashed: valley || tags.waterway === 'wadi' || tags.intermittent === 'yes' || tags.seasonal === 'yes',
      zoom: major ? 8 : water && label ? 9 : water ? 11 : 12,
      bounds: visible.reduce(([left, bottom, right, top], [x, y]) => [Math.min(left,x), Math.min(bottom,y), Math.max(right,x), Math.max(top,y)], [180,90,-180,-90]) });
    if (label) labels.push({ point: visible[Math.floor(visible.length / 2)], label, zoom: water ? 10 : 13, water, kind: water ? 'water' : 'road' });
  }
}
if (!lines.some(line => line.water) || !lines.some(line => line.major) || labels.length < 50) {
  throw new Error('Expected populated road, waterway and place layers');
}
console.log(`Loaded ${lines.length} lines and ${labels.length} label candidates`);
if (process.env.ABYAN_LABELS_ONLY === '1') {
  const features = labels.map(({ point: [lon, lat], label, kind, zoom }) => ({
    point: [+lat.toFixed(6), +lon.toFixed(6)], label, kind, priority: zoom,
  }));
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, 'satellite-labels.json'), JSON.stringify(features));
  console.log('Exported ' + features.length + ' labels');
  process.exit(0);
}
const terrain = new Map();
for (const name of readdirSync(source).filter(name => /DEM\.overview$/.test(name))) {
  const [, lat, lon] = name.match(/N(\d+)_00_E(\d+)_00/);
  const file = await fromFile(join(source, name));
  try {
    const image = await file.getImage((await file.getImageCount()) - 1);
    const width = image.getWidth();
    const [data] = await image.readRasters({ samples: [0], width, height: width, resampleMethod: 'bilinear' });
    terrain.set(`${+lon},${+lat}`, { width, data });
  } finally { await file.close(); }
}
for (const lat of [13,14,15]) {
  for (const lon of [44,45,46,47]) if (!terrain.has(`${lon},${lat}`)) throw new Error(`Missing elevations for ${lon},${lat}`);
}
function elevation(lon, lat) {
  const x = Math.floor(lon), y = Math.floor(lat);
  const raster = terrain.get(`${x},${y}`);
  if (!raster) return 0;
  const col = Math.min(raster.width - 1, Math.floor((lon - x) * raster.width));
  const row = Math.min(raster.width - 1, Math.floor((y + 1 - lat) * raster.width));
  return Math.max(0, raster.data[row * raster.width + col]);
}
const radians = Math.PI / 180;
const projectX = (lon, size) => (lon + 180) * size / 360;
const projectY = (lat, size) => (.5 - Math.asinh(Math.tan(lat * radians)) / (2 * Math.PI)) * size;
const longitude = (x, size) => x / size * 360 - 180;
const latitude = (y, size) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / size))) / radians;
const canvas = createCanvas(256, 256);
const context = canvas.getContext('2d');
const samples = Number(firstZoom) >= 14 ? 32 : 128;
const shade = createCanvas(samples, samples);
const shadeContext = shade.getContext('2d');
const pixels = shadeContext.createImageData(samples,samples);
const minZoom = 8;
const maxZoom = Number(lastZoom);
mkdirSync(output, { recursive: true });
for (let zoom = Number(firstZoom); zoom <= maxZoom; zoom++) {
  const size = 256 * 2 ** zoom;
  const xMin = Math.floor(projectX(west, size) / 256);
  const xMax = Math.floor(projectX(east, size) / 256);
  const yMin = Math.floor(projectY(north, size) / 256);
  const yMax = Math.floor(projectY(south, size) / 256);
  const indexed = new Map();
  function index(bounds, item, key) {
    const [w,s,e,n] = bounds;
    for (let x = Math.max(xMin, Math.floor(projectX(w,size)/256)); x <= Math.min(xMax,Math.floor(projectX(e,size)/256)); x++) {
      for (let y = Math.max(yMin, Math.floor(projectY(n,size)/256)); y <= Math.min(yMax,Math.floor(projectY(s,size)/256)); y++) {
        const id = `${x}/${y}`;
        if (!indexed.has(id)) indexed.set(id,{ lines: [], labels: [] });
        indexed.get(id)[key].push(item);
      }
    }
  }
  for (const line of lines) if (line.zoom <= zoom) index(line.bounds,line,'lines');
  const used = new Set();
  for (const item of labels.sort((a,b)=>a.zoom-b.zoom)) {
    if (item.zoom > zoom) continue;
    const [lon,lat] = item.point;
    const id = `${Math.floor(projectX(lon,size)/92)}/${Math.floor(projectY(lat,size)/37)}`;
    if (used.has(id)) continue;
    used.add(id);
    const margin = 150 * 360 / size;
    index([lon-margin,lat-margin,lon+margin,lat+margin],item,'labels');
  }
  for (let x=xMin+Number(part); x<=xMax; x+=Number(parts)) {
    const folder = join(output,'tiles',String(zoom),String(x));
    mkdirSync(folder,{ recursive:true });
    const longitudes = Array.from({ length:samples },(_,col)=>longitude(x*256+(col+.5)*256/samples,size));
    for (let y=yMin; y<=yMax; y++) {
      for (let row=0;row<samples;row++) {
        const lat=latitude(y*256+(row+.5)*256/samples,size);
        for(let col=0;col<samples;col++) {
          const lon=longitudes[col], height=elevation(lon,lat), step=.001;
          const slopeX=(elevation(lon+step,lat)-elevation(lon-step,lat))/216;
          const slopeY=(elevation(lon,lat+step)-elevation(lon,lat-step))/222;
          const light=Math.max(-30,Math.min(32,25*(slopeX-slopeY)));
          const tint=Math.min(48,height/45);
          const offset=(row*samples+col)*4;
          pixels.data[offset] = 235-tint+light; pixels.data[offset+1] = 230-tint+light;
          pixels.data[offset+2] = 202-tint+light; pixels.data[offset+3] = 255;
        }
      }
      shadeContext.putImageData(pixels,0,0);
      context.drawImage(shade,0,0,256,256);
      const data=indexed.get(`${x}/${y}`);
      for(const line of data?.lines ?? []) {
        context.beginPath();
        let drawing=false;
        for(const point of line.points) {
          if(!point) { drawing=false; continue; }
          const px=projectX(point[0],size)-x*256, py=projectY(point[1],size)-y*256;
          if(drawing) context.lineTo(px,py);
          else context.moveTo(px,py);
          drawing=true;
        }
        context.strokeStyle=line.water ? '#267da5' : line.major ? '#a55722' : '#826c49';
        context.lineWidth=line.major ? 1.8 : 1;
        context.setLineDash(line.dashed ? [4,3] : []);
        context.stroke();
      }
      context.setLineDash([]);
      context.textAlign='center';
      context.font='bold 12px Arial';
      for(const item of data?.labels ?? []) {
        const px=projectX(item.point[0],size)-x*256, py=projectY(item.point[1],size)-y*256;
        context.lineWidth=3;
        context.strokeStyle='#fff9ed';
        context.fillStyle=item.water ? '#175576' : '#263124';
        context.strokeText(item.label,px,py,200);
        context.fillText(item.label,px,py,200);
      }
      writeFileSync(join(folder,y+'.png'),canvas.toBuffer('image/png'));
    }
  }
  console.log('Rendered zoom '+zoom);
}
if (Number(parts) === 1) writeFileSync(join(output,'manifest.json'),JSON.stringify({
  bounds:[[south,west],[north,east]], minZoom,maxZoom:15,maxNativeZoom:maxZoom,dataDate,
  sources:['© OpenStreetMap contributors (ODbL), Geofabrik','Contains modified Copernicus DEM GLO-30 data'],
},null,2));







