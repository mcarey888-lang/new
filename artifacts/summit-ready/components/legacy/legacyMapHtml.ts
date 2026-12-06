import type { LegacyPeak } from "@workspace/mountain-legacy";

export interface MapPin { id: string; name: string; latitude: number; longitude: number; ascents: number; elevationM: number | null }

export function mappablePeaks(peaks: ReadonlyArray<LegacyPeak & { ascents: number }>): MapPin[] {
  return peaks.flatMap(p => p.latitude !== null && p.longitude !== null &&
    Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180
    ? [{ id: p.id, name: p.name, latitude: p.latitude, longitude: p.longitude, ascents: p.ascents, elevationM: p.elevationM }]
    : []);
}

/** JSON safe to embed inside a <script> element. */
export const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028|\u2029/g, "");

/** Self-contained Leaflet page. No geolocation calls; pins post their id back. */
export function legacyMapHtml(pins: readonly MapPin[], accent: string): string {
  const colour = /^#[0-9a-f]{3,8}$/i.test(accent) ? accent : "#4CAF74";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;font-family:-apple-system,sans-serif}.pin{width:14px;height:14px;border-radius:50%;background:${colour};border:2px solid #fff;box-shadow:0 1px 3px rgba(0,0,0,.4)}</style>
</head><body><div id="m"></div><script>
var pins=${scriptJson(pins)};
try {
var map=L.map('m',{zoomControl:true,attributionControl:true});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:17,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
var b=[];
pins.forEach(function(p){
  var s=Math.min(26,12+p.ascents*3);
  var icon=L.divIcon({className:'',html:'<div class="pin" style="width:'+s+'px;height:'+s+'px"></div>',iconSize:[s,s],iconAnchor:[s/2,s/2]});
  var m=L.marker([p.latitude,p.longitude],{icon:icon,title:p.name}).addTo(map);
  var label=document.createElement('div');label.textContent=p.name+(p.elevationM!==null?' · '+Math.round(p.elevationM)+' m':'')+' · '+p.ascents+(p.ascents===1?' ascent':' ascents');
  m.bindTooltip(label);
  m.on('click',function(){
    if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(p.id);
    else window.parent.postMessage({type:'legacy-summit',id:p.id},'*');
  });
  b.push([p.latitude,p.longitude]);
});
if(b.length===1)map.setView(b[0],11);else map.fitBounds(b,{padding:[28,28],maxZoom:12});
} catch(error) { document.getElementById('m').textContent='Map unavailable offline. Use the summit links below to open your maps app.'; }
</script></body></html>`;
}
