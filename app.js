'use strict';
const $=i=>document.getElementById(i),HR=36e5,rad=Math.PI/180;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// ---------- geometry and sun ----------
const mi=(a,b,c,d)=>Math.hypot((d-b)*Math.cos((a+c)/2*rad),c-a)*69.05;
const brg=(a,b,c,d)=>(Math.atan2(Math.sin((d-b)*rad)*Math.cos(c*rad),Math.cos(a*rad)*Math.sin(c*rad)-Math.sin(a*rad)*Math.cos(c*rad)*Math.cos((d-b)*rad))/rad+360)%360;
const dest=(a,o,b,m)=>[a+m*Math.cos(b*rad)/69.05,o+m*Math.sin(b*rad)/(69.05*Math.cos(a*rad))];
const card=b=>['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'][Math.round(b/22.5)%16];
const sun=(t,a,o)=>{const d=t/864e5-10957.5,g=(357.529+.98560028*d)*rad,q=280.459+.98564736*d,L=(q+1.915*Math.sin(g)+.02*Math.sin(2*g))*rad,e=23.439*rad,ra=Math.atan2(Math.cos(e)*Math.sin(L),Math.cos(L)),de=Math.asin(Math.sin(e)*Math.sin(L)),H=((18.697374558+24.06570982441908*d)*15+o)*rad-ra,h=Math.asin(Math.sin(a*rad)*Math.sin(de)+Math.cos(a*rad)*Math.cos(de)*Math.cos(H)),az=Math.atan2(-Math.sin(H),Math.tan(de)*Math.cos(a*rad)-Math.sin(a*rad)*Math.cos(H));return{h:h/rad,az:(az/rad+360)%360}};
const inRing=(a,o,p)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][0]>a)!==(p[j][0]>a)&&o<(p[j][1]-p[i][1])*(a-p[i][0])/(p[j][0]-p[i][0])+p[i][1])c=!c;return c};
const inPoly=(a,o,rings)=>rings.reduce((c,r)=>c!==inRing(a,o,r),false); // even-odd, so holes work
// ---------- state ----------
let view=['all','rise','set','city','mtn','beach','stream','pano'].includes(store.get('view'))?store.get('view'):'all',me=null,place=null,tz=Intl.DateTimeFormat().resolvedOptions().timeZone,wx=null,wxErr='',ix=0,kp=null,tfr=null,tfrErr=false,saved=null,wxToken=0,ltg=null,ltgToken=0,alerts;
const fmt=(t,o)=>new Intl.DateTimeFormat('en-US',{timeZone:tz,...o}).format(t),tm=t=>fmt(t,{hour:'numeric',minute:'2-digit'}),hh=t=>fmt(t,{hour:'numeric'}),dayKey=t=>fmt(t,{year:'numeric',month:'2-digit',day:'2-digit'});
// ---------- FAA data, loaded in 1-degree blocks ----------
const FAA='https://services6.arcgis.com/ssFJjBXIUyZDrSYZ/arcgis/rest/services/';
async function faa(layer,params){
  const u=FAA+layer+'/FeatureServer/0/query?'+new URLSearchParams({where:'1=1',outSR:'4326',f:'json',...params});
  for(let i=0;;i++){let j;try{const r=await fetch(u);j=await r.json()}catch(e){j={error:{message:String(e)}}}
    if(!j.error)return j;if(i>=11||(j.error.code&&j.error.code!==429&&j.error.code<500))throw new Error(j.error.message);await wait(4000+Math.random()*8000)} // the FAA service often says "too many requests"
}
async function all(layer,p){let out=[],off=0;for(;;){const j=await faa(layer,{...p,resultOffset:off});out=out.concat(j.features);if(!j.exceededTransferLimit||!j.features.length)return out;off+=j.features.length}}
const blocks=new Map(),cells=new Map(),AGE=24*HR;
const rings=g=>(g?.rings||[]).map(r=>r.map(([x,y])=>[+y.toFixed(5),+x.toFixed(5)]));
const bk=(a,o)=>Math.floor(a)+','+Math.floor(o);
async function loadBlock(k){
  if(blocks.has(k)&&blocks.get(k).state!=='error')return;const b={state:'loading'};blocks.set(k,b);status();
  const c=store.get('faa:'+k);if(c&&Date.now()-c.at<AGE){b.data=c;b.state='ok';redraw();status();draw();return}
  const[la,lo]=k.split(',').map(Number),env={geometry:[lo,la,lo+1,la+1].join(),geometryType:'esriGeometryEnvelope',inSR:'4326'};
  try{
    const grid=await all('FAA_UAS_FacilityMap_Data',{where:`LATITUDE>=${la} AND LATITUDE<${la+1} AND LONGITUDE>=${lo} AND LONGITUDE<${lo+1}`,outFields:'LATITUDE,LONGITUDE,CEILING',returnGeometry:'false',resultType:'standard',orderByFields:'OBJECTID'});
    const sec=await all('DoD_Mar_13',{...env,outFields:'Base,Facility',maxAllowableOffset:'0.0001'});
    const part=await all('Part_Time_National_Security_UAS_Flight_Restrictions',{...env,outFields:'*',maxAllowableOffset:'0.0001'});
    const cls=await all('Class_Airspace',{...env,where:"LOWER_VAL=0 AND CLASS IN ('B','C','D','E')",outFields:'NAME,CLASS',maxAllowableOffset:'0.0005'});
    const std=await all('Stadiums',{...env,geometry:[lo-.1,la-.1,lo+1.1,la+1.1].join(),outFields:'NAME'});
    const fld=await all('Recreational_Flyer_Fixed_Sites',{...env,outFields:'SITE_NAME,LATITUDE,LONGITUDE,CEILING',returnGeometry:'false'});
    b.data={at:Date.now(),
      cells:grid.map(f=>[Math.floor(f.attributes.LATITUDE*120),Math.floor(f.attributes.LONGITUDE*120),f.attributes.CEILING]),
      security:sec.map(f=>({n:f.attributes.Base||f.attributes.Facility||'Security site',p:rings(f.geometry)})).concat(part.map(f=>({n:(f.attributes.Base||f.attributes.Facility||'Security site')+' (part-time)',p:rings(f.geometry)}))),
      classes:cls.map(f=>({n:f.attributes.NAME,k:f.attributes.CLASS,p:rings(f.geometry)})),
      stadiums:std.map(f=>[f.attributes.NAME,f.geometry.y,f.geometry.x]),
      fields:fld.map(f=>[f.attributes.SITE_NAME,f.attributes.LATITUDE,f.attributes.LONGITUDE,f.attributes.CEILING])};
    b.state='ok';
    if(!store.set('faa:'+k,b.data)){Object.keys(localStorage).filter(x=>x.startsWith('faa:')).forEach(x=>localStorage.removeItem(x));store.set('faa:'+k,b.data)}
    redraw();
  }catch(e){b.state='error';b.at=Date.now()}
  status();draw();
}
// The bundled San Antonio copy shows at once and steps aside when the live block arrives.
const useSaved=()=>!!saved&&blocks.get('29,-99')?.state!=='ok';
const live=(a,o)=>blocks.get(bk(a,o))?.state==='ok';
const known=(a,o)=>live(a,o)||(useSaved()&&a>=saved.bbox[0]&&o>=saved.bbox[1]&&a<=saved.bbox[2]&&o<=saved.bbox[3]);
const sets=()=>[...[...blocks.values()].filter(b=>b.state==='ok').map(b=>b.data),...(useSaved()?[saved]:[])];
const ceil=(a,o)=>cells.get(Math.floor(a*120)+','+Math.floor(o*120));
const secAt=(a,o)=>{for(const d of sets())for(const s of d.security)if(inPoly(a,o,s.p))return s.n;return''};
const clsAt=(a,o)=>{for(const d of sets())for(const s of d.classes)if(inPoly(a,o,s.p))return s;return null};
const stdAt=(a,o)=>{for(const d of sets())for(const s of d.stadiums)if(mi(a,o,s[1],s[2])<3.452)return s[0];return''};
const tfrAt=(a,o)=>(tfr||[]).find(t=>inPoly(a,o,t.p));
// One answer about a point, used by the tap popup, the card and the list.
function air(a,o){
  const ab=abroad(a,o);if(ab)return{c:'wait',s:'Outside US',t:'This app only has US airspace. Check the local aviation authority before flying here.'};
  if(ab===null)return{c:'wait',s:'Not checked',t:'Still loading the US border, so this spot isn\'t checked yet.'};
  const t=tfrAt(a,o),s=secAt(a,o),c=ceil(a,o),k=clsAt(a,o);
  if(t)return{c:'no',s:"Don't fly",t:'Temporary restriction here: '+t.n+'. Read the FAA notice before flying.'};
  if(s)return{c:'no',s:"Don't fly",t:'Security restriction: '+s+". Surface to 400 ft. LAANC can't approve it."};
  if(c===0)return{c:'no',s:"Don't fly",t:"0 ft zone. LAANC won't approve any altitude here."};
  const nt=tfr&&!tfrErr?'':" Temporary restrictions haven't been checked.";
  if(!known(a,o))return{c:'wait',s:'Not checked',t:"FAA data hasn't loaded for this spot. Check your LAANC app instead."};
  if(c>0)return{c:'wait',s:'Approval, '+c+' ft',t:'Controlled airspace. Get LAANC approval first. The limit is '+c+' ft.'+nt};
  if(k)return{c:'wait',s:'Approval',t:'Controlled airspace with no published limit in this square. Check your LAANC app.'+nt};
  if(nearBorder(a,o))return{c:'wait',s:'Near border',t:'Very close to the US border. Make sure you and the drone stay on the US side.'+nt};
  return{c:'go',s:'400 ft',t:'No FAA approval needed. Stay at or below 400 ft.'+nt};
}
// ---------- map ----------
const map=L.map('map',{zoomControl:true,maxZoom:16,minZoom:4}).setView(store.get('at',[hub.a,hub.o]),store.get('z',10));
map.attributionControl.setPrefix('');
L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',{maxNativeZoom:16,maxZoom:16,attribution:'USGS · FAA · NWS · search © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
const cv=L.canvas({padding:.3}),G=['Altitude limits','Security restrictions','Temporary restrictions','Controlled airspace','Stadiums','Club fields','Lightning','Radar','No-launch land'].map(n=>({n,g:L.layerGroup()}));
const off=store.get('off',['Radar']);G.forEach(x=>{if(!off.includes(x.n)&&x.n!=='Radar')x.g.addTo(map)});
const[gAlt,gSec,gTfr,gCls,gStd,gFld]=G.map(x=>x.g),gLand=G[8].g,lbls=L.layerGroup().addTo(gAlt);
const NC='https://nowcoast.noaa.gov/geoserver/observations/lightning_detection/ows',LL='ldn_lightning_strike_density';
const ltgTiles=L.tileLayer.wms(NC,{layers:LL,format:'image/png',transparent:true,opacity:.75,maxZoom:16,zIndex:6}).addTo(G[6].g);
const col=c=>c===0?'#cf2e25':c<200?'#f08a24':c<400?'#f2c230':'#3b8fd0',drawn=new Map();
const ic=(c,h,s)=>L.divIcon({className:'',html:`<div class="${c}">${h}</div>`,iconSize:[s,s],iconAnchor:c.startsWith('pin')?[s/2,s+6]:[s/2,s/2]});
function drawBlock({data:d}){
  for(const[r,c,v]of d.cells){const k=r+','+c,old=cells.get(k);if(old!==undefined&&old<=v)continue;cells.set(k,v);if(drawn.has(k))gAlt.removeLayer(drawn.get(k));
    const q=L.rectangle([[r/120,c/120],[(r+1)/120,(c+1)/120]],{renderer:cv,color:'#1f6fb5',weight:.6,opacity:.45,fillColor:col(v),fillOpacity:.38,interactive:false});drawn.set(k,q);gAlt.addLayer(q)}
  d.security.forEach(s=>L.polygon(s.p,{renderer:cv,color:'#b0124f',weight:3,fillColor:'#b0124f',fillOpacity:.35,interactive:false}).addTo(gSec));
  d.classes.forEach(s=>L.polygon(s.p,{renderer:cv,color:'#1f6fb5',weight:3,fill:false,interactive:false}).addTo(gCls));
  d.stadiums.forEach(s=>L.circle([s[1],s[2]],{renderer:cv,radius:5556,color:'#6b2fa0',weight:3,dashArray:'8 7',fill:false,interactive:false}).addTo(gStd));
  d.fields.forEach(s=>L.marker([s[1],s[2]],{icon:ic('rc','RC',26),alt:'Club field: '+s[0]}).bindPopup(`<b>${esc(s[0])}</b><p>Model aircraft club field. FAA-listed ceiling for the site: ${+s[3]} ft. Ask the club about guests, drones and limits first.</p><p><a href="https://www.modelaircraft.org/club-finder">Find the club</a></p>`).addTo(gFld));
  relabel();
}
function redraw(){cells.clear();drawn.clear();[gAlt,gSec,gCls,gStd,gFld].forEach(g=>g.clearLayers());gAlt.addLayer(lbls);sets().forEach(d=>drawBlock({data:d}))}
function relabel(){lbls.clearLayers();if(map.getZoom()<13)return;const b=map.getBounds();for(let r=Math.floor(b.getSouth()*120);r<=b.getNorth()*120;r++)for(let c=Math.floor(b.getWest()*120);c<=b.getEast()*120;c++){const v=cells.get(r+','+c);if(v!==undefined)L.marker([(r+.5)/120,(c+.5)/120],{icon:L.divIcon({className:'cl',html:v+"'"}),interactive:false,keyboard:false,zIndexOffset:-1000}).addTo(lbls)}}
function loadView(){const b=map.getBounds(),c=map.getCenter();store.set('at',[c.lat,c.lng]);store.set('z',map.getZoom());relabel();if(map.getZoom()<8){spotBlocks();return status()}
  const ks=[];for(let a=Math.floor(b.getSouth());a<=b.getNorth();a++)for(let o=Math.floor(b.getWest());o<=b.getEast();o++)ks.push(a+','+o);
  ks.sort((x,y)=>{const d=k=>{const[a,o]=k.split(',').map(Number);return Math.hypot(a+.5-c.lat,o+.5-c.lng)};return d(x)-d(y)});ks.slice(0,6).concat(bk(hub.a,hub.o)).forEach(loadLand);queue([...new Set(ks.slice(0,6).concat(ranked().map(s=>bk(s.a,s.o))))])}
let q=[],busy=false;async function queue(ks){q=ks.filter(k=>{const b=blocks.get(k);return!b||b.state==='error'&&Date.now()-b.at>3e4});if(busy)return;busy=true;while(q.length)await loadBlock(q.shift());busy=false}
let mt;map.on('moveend',()=>{clearTimeout(mt);mt=setTimeout(loadView,350)});
map.on('click',e=>{if(!$('pick').hidden){sheet(false);return}const{lat:a,lng:o}=e.latlng,r=air(a,o),k=clsAt(a,o),d=stdAt(a,o),el=document.createElement('div');
  el.innerHTML=`<b class="${r.c==='no'?'bad':''}">${esc(r.s==='400 ft'?'No FAA approval needed':r.s)}</b><p>${esc(r.t)}</p>${k?`<p>${esc(k.n)}, Class ${esc(k.k)}</p>`:''}${d?`<p>Inside the ${esc(d)} ring. Closed around NFL, major league baseball and major college football games.</p>`:''}${banAt(a,o)?`<p class="bad"><b>No launching here.</b> ${esc(banAt(a,o))}</p>`:"<p>You still need the landowner's okay to launch.</p>"}`;
  const b=document.createElement('button');b.textContent='Plan a shot from here';b.onclick=()=>{map.closePopup();choose({n:'Your chosen point',a,o})};el.append(b);
  L.popup({maxWidth:270}).setLatLng(e.latlng).setContent(el).openOn(map)});
$('lay').innerHTML='<h3>Map layers</h3>'+G.map((x,i)=>`<label><input type="checkbox" data-l="${i}" ${x.n!=='Radar'&&!off.includes(x.n)?'checked':''}><span>${x.n}</span></label>`).join('');
$('lay').onchange=e=>{const x=G[e.target.dataset.l],on=e.target.checked;if(x.n==='Radar')radar(on);else on?x.g.addTo(map):x.g.remove();store.set('off',G.filter((y,i)=>!$('lay').querySelector(`[data-l="${i}"]`).checked).map(y=>y.n))};
function pop(id){for(const b of document.querySelectorAll('[data-pop]')){const on=b.dataset.pop===id&&$(id).hidden;$(b.dataset.pop).hidden=!on;b.setAttribute('aria-expanded',on)}}
document.querySelectorAll('[data-pop]').forEach(b=>b.onclick=()=>pop(b.dataset.pop));
document.addEventListener('click',e=>{if(($('lay').hidden&&$('leg').hidden)||e.target.closest('.pop,[data-pop]'))return;pop();if(e.target.closest('#map')){e.stopPropagation();e.preventDefault()}},true);
// Radar: last 50 minutes, looping.
let rl=[],rt;function radar(on){clearInterval(rt);rl.forEach(l=>l.remove());rl=[];$('rad').style.display=on?'block':'none';if(!on)return;
  const ago=[50,40,30,20,10,0];rl=ago.map(m=>L.tileLayer(`https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913${m?'-m'+m+'m':''}/{z}/{x}/{y}.png?${Math.floor(Date.now()/3e5)}`,{opacity:0,maxZoom:16,maxNativeZoom:10,zIndex:5}).addTo(map));
  let i=5;const show=()=>{rl.forEach((l,j)=>l.setOpacity(j===i?.65:0));$('rad').textContent=ago[i]?'Radar, '+ago[i]+' min ago':'Radar, latest';i=(i+1)%6};show();rt=setInterval(show,900)}
// ---------- temporary flight restrictions ----------
// The FAA site blocks direct reads from web pages. Our own /api/tfr on Cloudflare passes the list along; on GitHub Pages a GitHub job saves it.
const TFRS=(/github\.io$|githack\.com$/.test(location.hostname)?[]:['/api/tfr']).concat('https://raw.githubusercontent.com/RobbyRash/drone-map/data/tfr.json?'+Math.floor(Date.now()/3e5));
async function loadTfr(){try{let r;for(const u of TFRS){r=await fetch(u).catch(()=>null);if(r?.ok)break}if(!r?.ok)throw 0;const j=await r.json();
  const fix=([x,y])=>Math.abs(x)<=90&&Math.abs(y)>90?[x,y]:[y,x];
  tfr=j.features.filter(f=>f.geometry).flatMap(f=>(f.geometry.type==='MultiPolygon'?f.geometry.coordinates:[f.geometry.coordinates]).map(p=>({n:f.properties.TITLE,k:f.properties.LEGAL,id:String(f.properties.NOTAM_KEY||'').split('-')[0],p:p.map(r=>r.map(fix))})));tfr.at=j.at;tfrErr=!(Date.now()-j.at<3*HR);gTfr.clearLayers();
  tfr.forEach(t=>L.polygon(t.p,{renderer:cv,color:'#e00000',weight:3,dashArray:'6 5',fillColor:'#f00',fillOpacity:.18,interactive:false}).addTo(gTfr))}catch{tfrErr=true}status();draw()}
// ---------- weather ----------
async function getJson(u){for(let i=0;;i++){try{const r=await fetch(u,{headers:{Accept:'application/geo+json'}});if(r.ok)return await r.json();if(r.status===404||i>=3)throw new Error(r.status)}catch(e){if(i>=3||e.message==='404')throw e}await wait(1200*(i+1))}}
function hours(p,conv){const m=new Map();for(const v of p?.values||[]){const[s,d]=v.validTime.split('/'),x=/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(d)||[],n=(+x[1]||0)*24+(+x[2]||0)||1,t=Math.floor(Date.parse(s)/HR);for(let i=0;i<n;i++)m.set(t+i,v.value==null?null:conv(v.value,p.uom||''))}return m}
const mph=(v,u)=>Math.round(/km_h/.test(u)?v*.621371:/m_s/.test(u)?v*2.23694:/kn/.test(u)?v*1.15078:v);
// 0 none, 1 slight chance, 2 more than that
const storm=v=>Math.max(0,...(Array.isArray(v)?v:[]).filter(w=>w.weather==='thunderstorms').map(w=>/slight|isolated/.test(w.coverage||'')?1:2));
async function loadAlerts(p,tk){try{const j=await getJson(`https://api.weather.gov/alerts/active?point=${p.a.toFixed(4)},${p.o.toFixed(4)}`);if(tk!==wxToken)return;
  alerts=j.features.map(f=>f.properties).filter(x=>/thunder|tornado|wind|hurricane|tropical|dust|squall|ice|blizzard|winter|fog|special weather/i.test(x.event)).map(x=>({n:x.event,a:Date.parse(x.onset||x.effective),b:Date.parse(x.ends||x.expires)}))}catch{if(tk===wxToken)alerts=null}draw()}
// Lightning: NOAA's 15-minute strike grid (5-mile squares). Reads the last three maps around the spot and measures to the nearest square with a strike.
async function loadLtg(){const p=place,tk=++ltgToken;
  try{const cap=await fetch(NC+'?service=WMS&version=1.3.0&request=GetCapabilities');if(!cap.ok)throw 0;
    const at=Date.parse((/name="time"[^>]*default="([^"]+)"/.exec(await cap.text())||[])[1]);if(!(Date.now()-at<HR))throw 0;
    const N=120,R=30,k=1609.34/Math.cos(p.a*rad),c=L.CRS.EPSG3857.project(L.latLng(p.a,p.o)),half=R*k;let best=Infinity;
    await Promise.all([0,1,2].map(async i=>{const q=new URLSearchParams({service:'WMS',version:'1.1.1',request:'GetMap',layers:LL,styles:'',format:'image/png',transparent:'true',srs:'EPSG:3857',width:N,height:N,bbox:[c.x-half,c.y-half,c.x+half,c.y+half].join(),time:new Date(at-i*9e5).toISOString()});
      const res=await fetch(NC+'?'+q);if(!res.ok||!/png/.test(res.headers.get('content-type')))throw 0;const bm=await createImageBitmap(await res.blob()),cv2=document.createElement('canvas');cv2.width=cv2.height=N;const x=cv2.getContext('2d',{willReadFrequently:true});x.drawImage(bm,0,0);const d=x.getImageData(0,0,N,N).data;
      for(let j=0;j<N*N;j++)if(d[j*4+3]>30)best=Math.min(best,Math.hypot(j%N+.5-N/2,Math.floor(j/N)+.5-N/2)*2*R/N)}));
    if(tk!==ltgToken)return;ltg={at,mi:best};ltgTiles.setParams({time:new Date(at).toISOString()})}catch{if(tk!==ltgToken)return;ltg={err:true}}draw()}
async function loadWx(keep){const p=place,tk=++wxToken;alerts=undefined;ltg=null;loadAlerts(p,tk);loadLtg();wx=null;wxErr='';draw();
  try{const pt=(await getJson(`https://api.weather.gov/points/${p.a.toFixed(4)},${p.o.toFixed(4)}`)).properties,g=(await getJson(pt.forecastGridData)).properties;if(tk!==wxToken)return;
    tz=pt.timeZone||tz;const id=(v)=>Math.round(v),W=hours(g.windSpeed,mph),Gu=hours(g.windGust,mph),D=hours(g.windDirection,id),S=hours(g.skyCover,id),P=hours(g.probabilityOfPrecipitation,id),V=hours(g.visibility,v=>v/1609.34),T=hours(g.temperature,(v,u)=>Math.round(/degC/.test(u)?v*1.8+32:v));
    const TH=hours(g.probabilityOfThunder,id),TS=hours(g.weather,storm);const h0=Math.floor(Date.now()/HR),h=[];for(let t=h0;W.has(t)&&h.length<156;t++)h.push({t:t*HR,w:W.get(t),g:Gu.get(t),d:D.get(t),s:S.get(t),p:P.get(t),v:V.get(t),c:T.get(t),th:TH.get(t),ts:TS.size?TS.get(t)||0:null});
    if(!h.length)throw new Error('empty');wx={h,up:Date.parse(g.updateTime)};if(keep){const i=h.findIndex(x=>x.t===keep);ix=i<0?0:i}else snap()}
  catch(e){if(tk!==wxToken)return;wxErr=e.message==='404'?'The National Weather Service only covers the US.':"Couldn't load the forecast. Check your signal and tap a day or spot to retry."}
  draw()}
async function loadKp(){try{kp=(await(await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json')).json()).map(x=>Array.isArray(x)?[Date.parse(x[0].replace(' ','T')+'Z'),+x[1]]:[Date.parse(x.time_tag+'Z'),+x.kp]).filter(x=>x[0]&&!isNaN(x[1]))}catch{kp=null}draw()}
const kpAt=t=>{const x=kp?.filter(k=>k[0]<=t&&t<k[0]+3*HR).pop();return x?x[1]:null};
// Each factor: name, value, status (go, wait, no, ask = couldn't check, '' = information only), and the reason used in the summary.
const lv=(v,w,n)=>v==null?'ask':n(v)?'no':w(v)?'wait':'go';
function factors(x){const out=[],add=(n,v,s,why)=>out.push({n,v,s,why}),k=kpAt(x.t),a=air(place.a,place.o),h=sun(Math.max(x.t,x.t===wx.h[0].t?Date.now():0)+(x.t===wx.h[0].t?0:18e5),place.a,place.o).h,soon=x.t<Date.now()+HR,u=(v,t)=>v==null?'No data':v+t;
  add('Airspace',a.s==='400 ft'?'Clear to 400 ft':a.s,a.c==='no'?'no':/Not checked|Outside|border/.test(a.s)?'ask':a.s.startsWith('Approval')?'ok':'go',tfrAt(place.a,place.o)?'':'airspace');
  add('Temporary limits',tfrAt(place.a,place.o)?'Here':!tfr||tfrErr?"Couldn't check":'None here',tfrAt(place.a,place.o)?'no':!tfr||tfrErr?'ask':'go','a temporary flight restriction');
  const bn=place.ban||banAt(place.a,place.o);add('Launch land',bn?'Not allowed':landKnown(place.a,place.o)?'No federal ban found':'Checking…',bn?'no':landKnown(place.a,place.o)?'go':'ask','a ban on launching from this land');
  if(soon){const l=ltg;add('Lightning now',!l?'Checking…':l.err?"Couldn't check":l.mi===Infinity?'None in 30 mi':l.mi<5?'Within 5 mi':Math.round(l.mi)+' mi away',!l||l.err?'ask':l.mi<=10?'no':l.mi<=25?'wait':'go','lightning '+(l&&l.mi<5?'within 5 miles':l&&l.mi<99?Math.round(l.mi)+' miles away':''))}
  const th=x.th,ts=x.ts;add('Thunderstorms',th!=null?th+'% chance':ts==null?'No data':['None forecast','Slight chance','Forecast'][ts],th==null&&ts==null?'ask':th>=30||ts===2?'no':th>=10||ts===1?'wait':'go','thunderstorms in the forecast');
  const al=(alerts||[]).filter(z=>x.t+HR>z.a&&x.t<z.b),warn=al.find(z=>/warning/i.test(z.n));add('Weather alerts',alerts===undefined?'Checking…':alerts===null?"Couldn't check":al.length?(warn||al[0]).n:'None',alerts?warn?'no':al.length?'wait':'go':'ask',al.length?'a '+(warn||al[0]).n:'');
  add('Wind',u(x.w,' mph')+(x.w&&x.d!=null?', '+card(x.d):''),lv(x.w,v=>v>15,v=>v>20),'wind');
  add('Gusts',x.g==null?'None listed':x.g+' mph',x.g>27?'no':x.g>20?'wait':'go','gusts');
  add('Rain chance',u(x.p,'%'),lv(x.p,v=>v>=25,v=>v>=50),'rain');
  add('Visibility',x.v==null?'No data':x.v>=9.9?'10+ miles':x.v.toFixed(1)+' miles',lv(x.v,v=>v<5,v=>v<3),'low visibility');
  add('Temperature',u(x.c,'°F'),lv(x.c,v=>v<32||v>95,v=>v<14||v>104),x.c>50?'heat':'cold');
  add('GPS (Kp index)',k==null?'No data':k.toFixed(1),lv(k,v=>v>=5,v=>v>=7),'GPS interference');
  add('Light',h>-.833?'Daylight':h>-6?'Twilight':'Dark',h>-6?'go':'wait','darkness');
  add('Cloud',u(x.s,'%'),'');add('Sun',h>-.833?card(sun(x.t,place.a,place.o).az)+', '+Math.round(h)+'° up':'Down','');
  return out}
const LABEL={go:'OK',ok:'Get approval',wait:'Caution',no:'No-go',ask:'Check'};
function verdict(f){const pick=s=>f.filter(z=>z.s===s),why=z=>z.map(y=>y.why).filter(Boolean).join(', '),ask=pick('ask'),no=pick('no'),w=pick('wait'),miss=ask.length?' Not checked: '+ask.map(z=>z.n.toLowerCase()).join(', ').replace('gps (kp index)','GPS')+'.':'';
  if(no.length)return['no','No-go','Because of '+why(no.concat(w))+'.'+miss];
  if(w.length)return['wait','Wait','Because of '+why(w)+'.'+miss];
  if(ask.length)return['wait','Check first','Everything else looks fine.'+miss];
  return pick('ok').length?['go','Go with approval','Conditions look fine. Get LAANC approval first.']:['go','Go','']}
// ---------- sunrise and sunset ----------
function events(kind){const out=[],a=place.a,o=place.o,s=Math.floor(Date.now()/HR)*HR-24*HR;let p=sun(s,a,o).h+.833;for(let t=s+HR;t<s+200*HR;t+=HR){const h=sun(t,a,o).h+.833;if(kind==='rise'?p<0&&h>=0:p>=0&&h<0){let lo=t-HR,hi=t;for(let i=0;i<22;i++){const m=(lo+hi)/2;(sun(m,a,o).h<-.833)===(kind==='rise')?lo=m:hi=m}out.push(lo)}p=h}return out}
// Gulf beaches face the sunrise; everything else plans around sunset.
// West-facing coasts get sunset over the water.
const westCoast=p=>p.o<-114||p.a>25.5&&p.a<30.1&&p.o>-85.4&&p.o<-81.6;
const kind=()=>{const v=place&&vt(place);return v==='rise'||v==='beach'&&!westCoast(place)?'rise':'set'};
const evOn=t=>events(kind()).find(e=>dayKey(e)===dayKey(t));
function snap(){if(!wx)return;const e=events(kind()).find(x=>x>=Date.now());const i=wx.h.findIndex(x=>x.t<=e&&e<x.t+HR);ix=Math.max(0,i)}
// ---------- shot types ----------
const TYPES={rise:['Sunrise','<path d="M3 19h18M6 16a6 6 0 0 1 12 0M12 2v6M9 5l3-3 3 3M3 12l2 1M21 12l-2 1"/>'],set:['Sunset','<path d="M3 19h18M6 16a6 6 0 0 1 12 0M12 2v6M9 5.200l3 3 3-3M3 12l2 1M21 12l-2 1"/>'],city:['Cityscape','<path d="M3 21h18M5 21V10h5v11M10 21V4h5v17M15 21v-8h4v8M12.500 8v.1M12.500 12v.1M7.500 14v.1"/>'],
  mtn:['Mountain view','<path d="M2 20l7-13 4 7 2.500-4L22 20zM7 11l2 1.500 2-1.500"/>'],beach:['Beach','<path d="M12 4v13M4 11a8 7 0 0 1 16 0zM2 20q2.500-2 5 0t5 0 5 0 5 0"/>'],stream:['Waterfall or stream','<path d="M4 4h5M15 4h5M9 4v11M12 4v12M15 4v11M3 19q2.300-2 4.500 0t4.500 0 4.500 0 4.500 0"/>'],pano:['Panoramic','<path d="M2 6q10 3 20 0v12q-10-3-20 0zM6 14l3.500-4 3 3 2-2 3.500 3"/>']};
const icon=t=>`<svg class="ti" viewBox="0 0 24 24" aria-hidden="true">${TYPES[t][1]}</svg>`;
const best=s=>Object.keys(TYPES).reduce((a,b)=>(s[b]||0)>(s[a]||0)?b:a);
// The shot type a spot stands for in the current view. Points you pick yourself default to sunset.
const vt=s=>s.rise==null?(view==='all'||view==='city'&&!town(s.a,s.o)?'set':view):view==='all'?best(s):view;
// ---------- drawing ----------
const origin=()=>[hub.a,hub.o],near=()=>[...SPOTS,...AUTO].filter(s=>(view==='all'||s[view]>=60)&&mi(...origin(),s.a,s.o)<(s.beach>80&&(view==='all'||view==='beach')?200:80));
const score=s=>(air(s.a,s.o).c==='no'||banAt(s.a,s.o)?-100:0)+(s[vt(s)]||0)-(ceil(s.a,s.o)>=0?(ceil(s.a,s.o)<300?12:4):0)-mi(...origin(),s.a,s.o)*(view==='beach'?.05:.4);
const ranked=()=>near().map(s=>[s,score(s)]).sort((x,y)=>y[1]-x[1]).map(x=>x[0]);
const pins=L.layerGroup().addTo(map),rays=L.layerGroup().addTo(map);let mm;
NOLAUNCH.forEach(b=>L.marker([b[1],b[2]],{icon:ic('ban','',22),alt:'No launch: '+b[0]}).bindPopup("<b>Don't launch here</b><p>"+esc(b[0])+'</p>').addTo(map));
function sheet(on){if(on)pop();$('pick').hidden=!on;if(on){$('pick').scrollTop=0;refresh()}}
// Keeps the chosen pin in the part of the map above the details panel.
function frame(p){const z=Math.max(map.getZoom(),11),h=map.getContainer().getBoundingClientRect(),top=innerHeight-$('pick').offsetHeight-60,want=$('pick').hidden||$('pick').classList.contains('g')?h.height/2:Math.max(70,Math.min(h.height/2,(top-Math.max(0,h.top))*.6+Math.max(0,-h.top)));map.setView(map.unproject(map.project([p.a,p.o],z).add([0,h.height/2-want]),z),z)}
function choose(p,open=true){place=p;askLand(p);stopTurn();draw();sheet(open);if(open&&scrollY>0)scrollTo({top:0});frame(p);loadWx(wx?.h[ix]?.t)}
function draw(){if(!place)return;const r=ranked(),x=wx?.h[ix];
  document.querySelectorAll('#views button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===view));
  pins.clearLayers();r.forEach(s=>{const t=vt(s),on=s===place;L.marker([s.a,s.o],{icon:ic('pin '+t+(on?' on':'')+(air(s.a,s.o).c==='no'?' nf':''),icon(t),on?46:36),alt:TYPES[t][0]+': '+s.n,title:s.n,zIndexOffset:on?1000:0}).on('click',()=>choose(s)).addTo(pins)});
  if(!r.includes(place)&&place.n!=='My location')L.marker([place.a,place.o],{icon:ic('pin on '+vt(place),icon(vt(place)),46),alt:place.n}).on('click',()=>sheet(true)).addTo(pins);
  if(me){mm?mm.setLatLng(me):mm=L.marker(me,{icon:ic('me','',20),alt:'You',zIndexOffset:500}).on('click',()=>choose({n:'My location',a:me[0],o:me[1]})).addTo(map)}
  const t=x?x.t:Date.now(),ev=evOn(t),a=air(place.a,place.o);
  if(x){const F=factors(x),[c,s,y]=verdict(F);$('when').textContent=fmt(t,{weekday:'short',month:'short',day:'numeric'})+', '+hh(t);$('verdict').textContent=s;$('verdict').className=c;$('why').textContent=y;
    $('t').max=wx.h.length-1;$('t').value=ix;$('t').setAttribute('aria-valuetext',$('when').textContent);
    const ds=[];wx.h.forEach((h,i)=>{const k=dayKey(h.t);if(!ds.length||ds.at(-1).k!==k)ds.push({k,i,t:h.t})});
    $('days').innerHTML=ds.map(d=>`<button data-i="${d.i}" aria-pressed="${d.k===dayKey(t)}">${fmt(d.t,{weekday:'short'})} ${fmt(d.t,{day:'numeric'})}</button>`).join('');
    $('nums').innerHTML=F.map(z=>`<div><span>${esc(z.n)}</span><b>${esc(z.v)}</b>${z.s?`<em class="${{ok:'go',ask:'wait'}[z.s]||z.s}">${LABEL[z.s]}</em>`:''}</div>`).join('');
    const today=wx.h.map((h,i)=>({h,i})).filter(z=>dayKey(z.h.t)===dayKey(t)),top=Math.max(30,...today.map(z=>Math.max(z.h.w||0,z.h.g||0))),px=92/top;
    $('chart').innerHTML=today.map(({h,i})=>`<button data-i="${i}" class="${i===ix?'on':''}" aria-label="${hh(h.t)}, wind ${h.w}, gusts ${h.g||'none'}"><u style="height:${Math.max(0,(h.g||0)-h.w)*px}px"></u><i style="height:${Math.max(2,h.w*px)}px"></i></button>`).join('');$('a0').textContent=hh(today[0].h.t);$('a1').textContent=hh(today.at(-1).h.t);
    $('wxn').textContent=`National Weather Service forecast for ${place.n}, updated ${fmt(wx.up,{weekday:'short',hour:'numeric',minute:'2-digit'})}. It's for near the ground, so expect more wind at 400 ft.${ltg?.at?` Lightning map: ${tm(ltg.at)}, covering the 45 minutes before.`:''}`;
  }else{$('when').textContent=wxErr?'No forecast':'Loading forecast…';$('verdict').textContent='';$('why').textContent=wxErr;$('nums').innerHTML=$('chart').innerHTML=$('days').innerHTML=$('wxn').textContent=$('a0').textContent=$('a1').textContent=''}
  rays.clearLayers();const ray=(b,m,c,tx,da)=>{const e=dest(place.a,place.o,b,m);L.polyline([[place.a,place.o],e],{color:c,weight:4,dashArray:da,interactive:false}).addTo(rays);L.marker(e,{icon:L.divIcon({className:'lbl',html:tx,iconAnchor:[20,10]}),interactive:false,keyboard:false}).addTo(rays)};
  const nm=kind()==='rise'?'Sunrise':'Sunset',tw=town(place.a,place.o),dt=tw?mi(place.a,place.o,tw.a,tw.o):99,city=dt<25&&(place.city??50)>20,az=ev?sun(ev,place.a,place.o).az:null,tb=tw?brg(place.a,place.o,tw.a,tw.o):0;
  if(ev)ray(az,3.5,'#e2481f',nm);if(city&&dt>.5)ray(tb,Math.min(dt,5),'#0f3a47','Downtown','2 8');
  const d=stdAt(place.a,place.o);
  const ty=vt(place),V=x?verdict(factors(x)):null,to=', toward the '+nm.toLowerCase(),lens={city:'70mm lens, toward downtown '+(tw?.n||''),mtn:'70mm lens'+to,pano:'180° panorama'+to}[ty]||'24mm lens'+to;
  preview(place,ty,az,x?.s,lens,ev?nm+' '+tm(ev):'');
  $('card').innerHTML=`<div class="tag ${ty}">${icon(ty)}${TYPES[ty][0]}</div><h2>${esc(place.n)}</h2>${place.auto?'<p class="cap">Found from USGS maps, not checked by hand. Confirm access before you go.</p>':''}${place.tip?.[ty]?`<p>${esc(place.tip[ty])}</p>`:''}
  <div class="act"><a class="m" href="https://maps.apple.com/?daddr=${place.a},${place.o}&dirflg=d">Directions${me?', '+mi(...me,place.a,place.o).toFixed(1)+' mi':''}</a>${ty==='city'||ev?`<button id="aim">${ty==='city'?'Point me downtown':'Point me at the '+nm.toLowerCase()}</button>`:''}</div><p id="turn"></p>
  <div class="st">${V?`<p><b>${fmt(t,{weekday:'short'})} ${hh(t)}</b><span><strong class="${V[0]}">${V[1]}.</strong> ${esc(V[2])}</span></p>`:''}${ev?`<p><b>${nm}</b><span>${fmt(ev,{weekday:'short'})} at ${tm(ev)}, bearing ${Math.round(az)}° (${card(az)}). Best light about ${kind()==='rise'?tm(ev)+' to '+tm(ev+4e6):tm(ev-4e6)+' to '+tm(ev)}.</span></p>`:''}${city?`<p><b>Downtown</b><span>${esc(tw.n)}, bearing ${Math.round(tb)}° (${card(tb)}), ${dt.toFixed(1)} miles away</span></p>`:''}<p><b>Airspace</b><span class="${a.c}">${esc(a.t)}${d?' Also closed around big games at '+esc(d)+'.':''}</span></p><p><b>Permission</b><span class="${place.ban||banAt(place.a,place.o)?'no':''}">${esc(banAt(place.a,place.o)||place.own||"Get the landowner's okay before launching.")}</span></p></div>`;
  if($('aim'))$('aim').onclick=()=>aim(ty==='city'?tb:az);
  $('lh').textContent={all:'Best photo spots',rise:'Best for sunrise',set:'Best for sunset',city:'Best for cityscapes',mtn:'Best mountain views',beach:'Best beaches',stream:'Best waterfalls and streams',pano:'Best panoramas'}[view];
  $('list').innerHTML=r.map(s=>{const v=banAt(s.a,s.o)?{c:'no',s:"Don't launch"}:air(s.a,s.o);return`<li><button data-s="${esc(s.n)}|${s.a}"><i class="dot ${vt(s)}">${icon(vt(s))}</i><span>${esc(s.n)}<small>${TYPES[vt(s)][0]}, ${mi(...origin(),s.a,s.o).toFixed(1)} miles</small></span><em class="${v.c}">${v.s}</em></button></li>`}).join('');
  $('dist').textContent=r.length?(finding?'Finding more spots… ':'')+(hub.mine?'Straight-line distance from you.':`Distance from ${hub.n}.`):finding?'Finding spots…':findErr==='abroad'?'This app only covers the US.':findErr?"Couldn't load spots. Check your signal and search again.":'No spots found for this shot nearby. Tap the map and choose "Plan a shot from here".';
}
function status(){const c=map.getCenter(),b=blocks.get(bk(c.lat,c.lng)),st=map.getZoom()<8?['wait','Zoom in to load airspace.']:b?.state==='ok'?['go','FAA airspace: live, checked '+new Date(b.data.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})]:b?.state==='error'?['no',known(c.lat,c.lng)?'FAA airspace: saved copy from Dec 30, 2026. The FAA service is busy, trying again soon.':"FAA airspace: not loaded. The FAA service is busy, so don't rely on this area."]:['wait',known(c.lat,c.lng)?'FAA airspace: saved copy from Dec 30, 2026. Getting live data…':'FAA airspace: loading…'];
  const n=tfr?tfr.filter(t=>t.p[0].some(p=>mi(c.lat,c.lng,p[0],p[1])<30)||inPoly(c.lat,c.lng,t.p)):[],T=tfrErr&&!n.length?['no',"Temporary restrictions: couldn't check"+(tfr?', last list is from '+new Date(tfr.at).toLocaleString([],{weekday:'short',hour:'numeric',minute:'2-digit'}):'')+'. Use the FAA list.']:!tfr?['wait','Temporary restrictions: loading…']:n.length?['no','Temporary restrictions nearby: '+[...new Set(n.map(t=>t.n))].join('; ')]:['go','Temporary restrictions: none mapped within 30 miles, as of '+new Date(tfr.at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.'];
  $('src').innerHTML=`<span class="${st[0]}">${esc(st[1])}</span><span class="${T[0]}">${esc(T[1])} <a href="https://tfr.faa.gov/">FAA list</a></span>`}
// ---------- GPS and compass ----------
let mst;function say(t,ms){clearTimeout(mst);$('msg').textContent=t||'';$('msg').hidden=!t;if(ms)mst=setTimeout(()=>say(''),ms)}
const done=ok=>{$('gps').classList.remove('busy');$('gps').classList.toggle('on',ok);say('')};
let watch,first=true;function gps(){if(!navigator.geolocation){say("This browser can't share your location.",6000);return}
  $('gps').classList.add('busy');say('Finding you…');first=true;if(watch!=null)navigator.geolocation.clearWatch(watch);
  watch=navigator.geolocation.watchPosition(p=>{const was=me;me=[p.coords.latitude,p.coords.longitude];if(first){done(true);first=false;store.set('gps',true);const mv=mi(...me,hub.a,hub.o)>8||!hub.mine;choose({n:'My location',a:me[0],o:me[1]},false);if(mv)setHub(me[0],me[1],'you',{mine:true,stay:true}).then(fit)}else if(!was||mi(...was,...me)>.03)draw()},e=>{if(first){first=false;done(false);say(e.code===1?'Location is off for this site. Allow it in your phone settings, then try again.':"Couldn't find you. Tap the location button to try again.",8000)}},{enableHighAccuracy:true,maximumAge:15e3,timeout:2e4})}
$('gps').onclick=gps;
let target=null;const onTurn=e=>{const h=e.webkitCompassHeading??(e.absolute&&e.alpha!=null?360-e.alpha:null);if(h==null||target==null||!$('turn'))return;const d=((target-h+540)%360)-180;$('turn').textContent=Math.abs(d)<4?"You're facing it.":`Turn ${d>0?'right':'left'} ${Math.abs(Math.round(d))}°`};
function stopTurn(){target=null;removeEventListener('deviceorientation',onTurn);removeEventListener('deviceorientationabsolute',onTurn)}
async function aim(az){if(target!=null){stopTurn();$('turn').textContent='';return}try{if(window.DeviceOrientationEvent?.requestPermission&&await DeviceOrientationEvent.requestPermission()!=='granted')throw 0}catch{$('turn').textContent='Compass access is off for this page.';return}
  target=az;$('turn').textContent='Hold the phone flat…';addEventListener('ondeviceorientationabsolute'in window?'deviceorientationabsolute':'deviceorientation',onTurn);setTimeout(()=>{if($('turn')?.textContent.startsWith('Hold'))$('turn').textContent='No compass found on this device.'},4000)}
// Shows every spot in this view, or the ones within 80 miles in the All view.
function fit(){const r=ranked().filter(s=>view==='beach'||mi(...origin(),s.a,s.o)<80);if(r.length)map.fitBounds(L.latLngBounds(r.map(s=>[s.a,s.o])),{paddingTopLeft:[40,60],paddingBottomRight:[40,24],maxZoom:12})}
// Loads airspace for listed spots outside the map view too, so the list can rate them.
function spotBlocks(){const ks=[...new Set(ranked().map(s=>bk(s.a,s.o)))].filter(k=>!blocks.has(k)||blocks.get(k).state==='error');if(ks.length)queue(ks.concat(q.filter(k=>!ks.includes(k))))}
// ---------- controls ----------
$('x').onclick=()=>sheet(false);addEventListener('keydown',e=>{if(e.key==='Escape'){sheet(false);pop()}});
$('views').onclick=e=>{const b=e.target.closest('button');if(!b)return;view=b.dataset.v;store.set('view',view);const r=ranked();if(r.length&&place.n!=='Your chosen point'&&place.n!=='My location'&&!r.includes(place)){place=r[0];loadWx()}else{snap();draw()}sheet(false);fit();spotBlocks()};
$('t').oninput=e=>{ix=+e.target.value;draw()};
$('days').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=dayKey(wx.h[b.dataset.i].t),v=events(kind()).find(x=>dayKey(x)===k),i=wx.h.findIndex(x=>x.t<=v&&v<x.t+HR);ix=i>=0?i:+b.dataset.i;draw()};
$('chart').onclick=e=>{const b=e.target.closest('button');if(b){ix=+b.dataset.i;draw()}};
$('list').onclick=e=>{const b=e.target.closest('button');if(b)choose(near().find(s=>s.n+'|'+s.a===b.dataset.s))};
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(!b)return;['map','check','log'].forEach(p=>$('v-'+p).hidden=p!==b.dataset.p);sheet(false);document.querySelectorAll('nav button').forEach(x=>x.setAttribute('aria-pressed',x===b));scrollTo(0,0);if(b.dataset.p==='map')map.invalidateSize();if(b.dataset.p==='log'){$('ld').value=new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);if(!$('lp').value&&place&&place.n!=='My location')$('lp').value=place.n}};
// ---------- checklist and logbook ----------
const CK=['Checked airspace in B4UFLY','LAANC approval in hand, if needed','Checked for temporary restrictions','Landowner okay to launch','TRUST certificate and registration on me','Registration number visible on the drone','Remote ID working','Batteries charged: drone, controller, phone','Propellers undamaged and tight','Memory card in, with space','Lens clean, ND filter chosen','Return-to-home height above nearby obstacles','Home point set and GPS locked','People and traffic clear of the area'];
let ticks=store.get('ticks',[]);const drawCk=()=>{$('ck').innerHTML=CK.map((c,i)=>`<li><label><input type="checkbox" data-i="${i}" ${ticks.includes(c)?'checked':''}><span>${c}</span></label></li>`).join('')};drawCk();
$('ck').onchange=e=>{const c=CK[e.target.dataset.i];ticks=e.target.checked?[...ticks,c]:ticks.filter(x=>x!==c);store.set('ticks',ticks)};$('reset').onclick=()=>{ticks=[];store.set('ticks',ticks);drawCk()};
let log=store.get('log',[]);const drawLog=()=>{const m=log.reduce((s,l)=>s+(+l.m||0),0);$('tot').textContent=log.length?`${log.length} flight${log.length>1?'s':''}, ${Math.floor(m/60)} h ${m%60} min in the air`:'No flights yet.';$('copy').hidden=!log.length;$('logs').innerHTML=log.map((l,i)=>`<div class="en"><div><b>${esc(l.p)}</b><small>${esc([l.d,l.m&&l.m+' min',l.b].filter(Boolean).join(' · '))}</small>${esc(l.n)}</div><button class="l" data-i="${i}">Delete</button></div>`).join('')};drawLog();
$('lf').onsubmit=e=>{e.preventDefault();const n=[{d:$('ld').value,p:$('lp').value.trim(),m:$('lm').value,b:$('lb').value.trim(),n:$('ln').value.trim()},...log].sort((a,b)=>b.d.localeCompare(a.d));if(!store.set('log',n)){$('tot').textContent="Couldn't save. This phone's browser storage is full or off.";return}log=n;$('lm').value=$('ln').value='';drawLog()};
$('logs').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.textContent!=='Tap again'){b.textContent='Tap again';return}log.splice(+b.dataset.i,1);store.set('log',log);drawLog()};
$('copy').onclick=async()=>{const q=s=>'"'+String(s??'').replace(/"/g,'""')+'"',t=['Date,Place,Minutes,Battery,Notes',...log.map(l=>[l.d,l.p,l.m,l.b,l.n].map(q).join())].join('\n');try{await navigator.clipboard.writeText(t);$('copy').textContent='Copied'}catch{$('copy').textContent="Couldn't copy"}setTimeout(()=>$('copy').textContent='Copy logbook',2000)};
// ---------- start ----------
place=ranked()[0]||{n:hub.n,a:hub.a,o:hub.o};askLand(place);status();draw();startGoogle();startPlaces();loadWx();loadKp();loadTfr();
fetch('data/san-antonio.json').then(r=>r.json()).then(d=>{saved=d;redraw();status();draw()}).catch(()=>{}).finally(loadView);
if(store.get('gps'))gps();
let seen=Date.now();document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(Date.now()-seen>10*6e4){seen=Date.now();loadTfr();loadKp();loadWx(wx?.h[ix]?.t)}});
setInterval(()=>{if(!document.hidden){loadTfr();loadLtg();for(const[k,b]of blocks)if(b.state==='error'&&Date.now()-b.at>6e4)loadView()}},5*6e4);
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
