'use strict';
// Makes the app work anywhere in the US: finds photo spots near any place, and says who manages the land.
// Names come from the USGS. Land managers come from the USGS Protected Areas Database (PAD-US 4.1).
const GNIS='https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer/',PAD='https://services.arcgis.com/v01gqwM5QqNysAAi/ArcGIS/rest/services/Manager_Name_PADUS/FeatureServer/0/query';
const HOME={a:29.4246,o:-98.4951,n:'San Antonio'};
let hub=store0('hub')||HOME,AUTO=[],finding=false,findErr='',hubToken=0,ABROAD=null;
function store0(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
// ---------- which city skyline ----------
const towns=new Map();
function town(a,o){const k=a.toFixed(3)+','+o.toFixed(3);if(towns.has(k))return towns.get(k);let b=null,top=0;
  for(const c of CITIES){if(Math.abs(c[1]-a)>.4||Math.abs(c[2]-o)>.9)continue;const d=mi(a,o,c[1],c[2]);if(d>=25)continue;const s=c[3]**1.3/(d+5);if(s>top){top=s;b=c}}
  const sa=b&&b[0]==='San Antonio',t=b&&{n:b[0],a:sa?TOWER[0]:b[1],o:sa?TOWER[1]:b[2],pop:b[3],sa};towns.set(k,t);return t}
// ---------- inside the US? ----------
// true, false, or null while the border file is loading. The FAA has no data abroad, so an empty answer there must never look clear.
function abroad(a,o){
  if(a>13&&a<21&&o>144&&o<147)return false; // Guam and the Northern Marianas
  if(a>-15&&a<-10.5&&o>-171.5&&o<-168)return false; // American Samoa
  if(a>50&&a<54&&o>172)return false; // western Aleutians
  if(!(a>17.5&&a<71.9&&o>-180&&o<-64.4))return true;
  if(!ABROAD)return null;return ABROAD.some(p=>a>p.b[0]&&a<p.b[1]&&o>p.b[2]&&o<p.b[3]&&inPoly(a,o,p.p))}
// The border file can be off by a few hundred yards, so points close to it get a warning.
const nearBorder=(a,o)=>[[.007,0],[-.007,0],[0,.008],[0,-.008]].some(([x,y])=>abroad(a+x,o+y));
// ---------- land ----------
const pad=q=>fetch(PAD,{method:'POST',body:new URLSearchParams({inSR:4326,outSR:4326,f:'json',...q}),signal:AbortSignal.timeout(25000)}).then(r=>r.json()).then(j=>{if(j.error)throw new Error(j.error.message);return j.features});
const PF='Mang_Name,Mang_Type,Des_Tp,Unit_Nm,Loc_Mang,Pub_Access,GIS_Acres,FeatClass',WILD=['WA','WSA'];
const BAN={NPS:['National Park Service land','The Park Service bans launching and landing drones here.'],FWS:['National wildlife refuge land','Launching a drone here is against refuge rules.'],W:['Wilderness area','Launching a drone in federal wilderness is not allowed.']};
const banOf=p=>p.Mang_Name==='NPS'?'NPS':p.Mang_Name==='FWS'?'FWS':p.Des_Tp==='WA'?'W':'';
const ASK={DOD:'Military land. Don\'t launch here.',TRIB:'Tribal land. You need the tribe\'s permission.',BIA:'Tribal land. You need the tribe\'s permission.',USACE:'Army Corps of Engineers land. Drones need the Corps\' written permission.',DOE:'Energy Department land. Don\'t launch here.'};
// What to tell the pilot about launching, from every record that covers the point.
function ownText(ps){
  const live=ps.filter(p=>p.FeatClass!=='Proclamation'),b=live.find(p=>p.FeatClass!=='Easement'&&banOf(p));if(b){const[x,y]=BAN[banOf(b)];return{ban:x,t:`${b.Unit_Nm||x}: ${y}`}}
  const p=live.filter(p=>p.FeatClass==='Fee').sort((x,y)=>x.GIS_Acres-y.GIS_Acres)[0]||live.sort((x,y)=>x.GIS_Acres-y.GIS_Acres)[0];
  if(!p)return{t:'No public land record here, so it\'s probably private. Find the owner and ask before launching.'};
  if(ASK[p.Mang_Name])return{hard:1,t:ASK[p.Mang_Name]};
  if(p.Pub_Access==='XA')return{hard:1,t:'Listed as closed to the public. Don\'t launch here.'};
  const u=p.Unit_Nm||'public land',m=(p.Loc_Mang||'').trim(),who=m&&!/^unk|^other/i.test(m)?m:'the land manager',c=p.Mang_Name;
  if(c==='USFS')return{t:`National forest (${u}). Drones are usually allowed outside wilderness and posted closures. Check with the ranger district.`};
  if(c==='BLM')return{t:`Bureau of Land Management land (${u}). Drones are usually allowed outside wilderness and posted closures. Check with the field office.`};
  if(p.Des_Tp==='SP'||c==='SPR')return{state:1,t:`State park land (${u}). Many states ban drones in state parks or need a permit, so check first.`};
  if(c==='SFW')return{state:1,t:`State wildlife land (${u}). Drones are often limited here, so check first.`};
  if(p.Mang_Type==='STAT')return{state:1,t:`State land (${u}). Check the state's drone rules first.`};
  return{t:`${u}, managed by ${who}. Many cities and counties limit drones in parks, so ask before launching.`}}
const atPoint=(a,o)=>pad({geometry:o+','+a,geometryType:'esriGeometryPoint',where:'1=1',outFields:PF,returnGeometry:'false'}).then(f=>ownText(f.map(x=>x.attributes)));
// Looks up the land under a point you picked yourself.
function askLand(p){if(p.land||p.g||p.auto||SPOTS.includes(p)||abroad(p.a,p.o))return;p.land=1;p.own='Checking who manages this land…';
  atPoint(p.a,p.o).then(r=>{p.own=r.t;p.ban=r.ban||''}).catch(()=>{p.land=0;p.own="Couldn't check who manages this land. Find the owner and ask before launching."}).finally(draw)}
// No-launch land, loaded in the same 1-degree blocks as the FAA data.
const lands=new Map();
async function loadLand(k){if(lands.has(k))return;lands.set(k,null);const[la,lo]=k.split(',').map(Number);
  try{const f=await pad({geometry:[lo,la,lo+1,la+1].join(),geometryType:'esriGeometryEnvelope',where:"FeatClass NOT IN ('Easement','Proclamation') AND (Mang_Name IN ('NPS','FWS') OR Des_Tp='WA')",outFields:'Mang_Name,Des_Tp,Unit_Nm',maxAllowableOffset:.001,geometryPrecision:4});
    lands.set(k,f.filter(x=>x.geometry).map(x=>({n:x.attributes.Unit_Nm,k:banOf(x.attributes),p:rings(x.geometry)})));
    lands.get(k).forEach(s=>L.polygon(s.p,{renderer:cv,color:'#7a4a12',weight:2,fillColor:'#7a4a12',fillOpacity:.28,interactive:false}).addTo(gLand));draw()}
  catch{lands.delete(k)}}
const banAt=(a,o)=>{const s=(lands.get(bk(a,o))||[]).find(s=>inPoly(a,o,s.p));return s?`${s.n}: ${BAN[s.k][1]}`:''};
const landKnown=(a,o)=>!!lands.get(bk(a,o));
// ---------- finding photo spots ----------
const KIND={Summit:'summit',Pillar:'rock',Arch:'rock',Cliff:'rock',Falls:'falls',Rapids:'rapids',Beach:'beach',Lake:'lake',Reservoir:'lake'};
const BASE={summit:{rise:82,set:84,mtn:88,pano:88},rock:{rise:78,set:84,mtn:82,pano:76},falls:{rise:40,set:40,stream:92},rapids:{rise:40,set:45,stream:80},beach:{rise:80,set:80,beach:92,pano:70},lake:{rise:70,set:72,pano:64},park:{rise:58,set:60,pano:62}};
const FG={summit:'hills',rock:'hills',falls:'falls',rapids:'rapids',beach:'beach',lake:'lake',park:'trees'};
const TIP={summit:'High ground with open views. Use the 70mm to stack the ridges, or try a pano.',rock:'A named rock formation. Low sun brings out the shape.',falls:'Use an ND filter and a slow shutter to smooth the water. Early or late light avoids glare.',rapids:'Fast water. Go early, before people arrive.',beach:'Fly along the waterline, clear of people and birds.',lake:'Use the water for reflections when the wind is light.',park:'Open ground with room to launch.'};
function mkSpot(n,a,o,k){const t=town(a,o),s={n,a,o,auto:1,fg:FG[k],k,city:0,...BASE[k]};
  if(t){const d=mi(a,o,t.a,t.o);s.city=Math.round((d<.7?50:d<=12?96-4*Math.abs(d-2.5):d<=18?45:0)-(t.pop<150?20:t.pop<300?8:0))}
  const c=TIP[k];s.tip={};for(const v of['rise','set','mtn','beach','stream','pano'])s.tip[v]=c;if(t)s.tip.city=`Look toward downtown ${t.n}, about ${Math.max(1,Math.round(mi(a,o,t.a,t.o)))} miles away. Best from sunset into blue hour.`;
  if(k==='falls'||k==='rapids')s.cam={stream:{look:1,t:k==='falls'?'looking at the falls':'looking at the rapids'}};return s}
const gn=(l,box,where,num=2000)=>fetch(GNIS+l+'/query?'+new URLSearchParams({geometry:box.join(),geometryType:'esriGeometryEnvelope',inSR:4326,outSR:4326,f:'json',where,outFields:'gaz_name,gaz_featureclass',resultRecordCount:num}),{signal:AbortSignal.timeout(25000)}).then(r=>r.json()).then(j=>{if(j.error)throw new Error(j.error.message);return j.features.map(f=>{const g=f.geometry,p=g.points?g.points[0]:[g.x,g.y];return{n:f.attributes.gaz_name,k:KIND[f.attributes.gaz_featureclass],a:p[1],o:p[0]}})});
const BAD=/golf|\bzoo\b|museum|\bpools?\b|sports|facility|complex|stadium|airport|prison|library|hospital|treatment|cemeter|school|landfill|sewage|waste|tailing|ditch|parkway|median|easement|detention|stock|unknown|\bno\.? \d|number \d|\bdam [a-z]?\d/i;
async function findSpots(h){
  const dy=.55,dx=dy/Math.cos(h.a*rad),box=(r)=>[h.o-dx*r,h.a-dy*r,h.o+dx*r,h.a+dy*r],t=town(h.a,h.o);
  const parks=(b,ac,num)=>pad({geometry:b.join(),geometryType:'esriGeometryEnvelope',where:`Pub_Access='OA' AND FeatClass='Fee' AND GIS_Acres>=${ac} AND (Mang_Type IN ('LOC','DIST') OR Mang_Name='SPR')`,outFields:PF,returnGeometry:'false',returnCentroid:'true',orderByFields:'GIS_Acres DESC',resultRecordCount:num}).then(f=>f.filter(x=>x.centroid&&x.attributes.Unit_Nm).map(x=>({n:x.attributes.Unit_Nm,k:'park',a:x.centroid.y,o:x.centroid.x,rec:x.attributes})));
  const got=await Promise.allSettled([gn(5,box(1),"gaz_featureclass IN ('Summit','Pillar','Arch','Cliff')"),gn(7,box(1),"gaz_featureclass IN ('Falls','Rapids','Lake','Reservoir')"),gn(5,box(2),"gaz_featureclass='Beach'",300),parks(box(.8),40,80),t?parks([t.o-.16,t.a-.13,t.o+.16,t.a+.13],8,80):[]]);
  if(got.every(x=>x.status==='rejected'))throw new Error('down');
  let c=got.flatMap(x=>x.status==='fulfilled'?x.value:[]).filter(x=>x.k&&x.n&&!BAD.test(x.n)&&!abroad(x.a,x.o)).map(x=>({...mkSpot(x.n,x.a,x.o,x.k),rec:x.rec}));
  const D=s=>mi(h.a,h.o,s.a,s.o),pick=new Set;
  // A long list of each type first, then the land check, then the best few.
  const best=(list,f,num)=>{const out=[];for(const s of[...list].sort((x,y)=>f(y)-f(x))){if(out.length>=num)break;if(f(s)>0&&!out.some(z=>mi(z.a,z.o,s.a,s.o)<.6))out.push(s)}return out};
  for(const k of['summit','rock','falls','rapids','beach','lake','park'])best(c.filter(s=>s.k===k),s=>100-D(s)*(k==='beach'?.4:1),k==='lake'?24:k==='summit'?28:18).forEach(s=>pick.add(s));
  best(c,s=>s.city,16).forEach(s=>pick.add(s));c=[...pick];
  const pts=c.map(s=>[+s.o.toFixed(5),+s.a.toFixed(5)]);let recs=null;
  if(pts.length)try{recs=(await pad({geometry:JSON.stringify({points:pts,spatialReference:{wkid:4326}}),geometryType:'esriGeometryMultipoint',where:"FeatClass<>'Proclamation'",outFields:PF,maxAllowableOffset:.0003,geometryPrecision:5})).filter(f=>f.geometry).map(f=>({a:f.attributes,p:rings(f.geometry)}))}catch{}
  for(const s of c){const hit=recs?recs.filter(r=>inPoly(s.a,s.o,r.p)).map(r=>r.a):[];if(s.rec)hit.push(s.rec);const r=recs||s.rec?ownText(hit):{t:"Couldn't check who manages this land. Find the owner and ask before launching."};
    s.own=r.t;s.drop=r.ban||r.hard||(!hit.length&&(s.k==='lake'||s.k==='summit'&&D(s)>25));if(r.state||!hit.length)for(const v of['rise','set','city','mtn','beach','stream','pano'])if(s[v])s[v]-=r.state?8:14;delete s.rec}
  c=c.filter(s=>!s.drop&&!SPOTS.some(z=>mi(z.a,z.o,s.a,s.o)<.7));
  const keep=new Set;for(const v of['rise','set','city','mtn','beach','stream','pano'])best(c.filter(s=>s[v]>=60),s=>s[v]-D(s)*(v==='beach'?.15:.5),7).forEach(s=>keep.add(s));
  return[...keep]}
// Moves the app to a new home point and finds spots around it.
async function setHub(a,o,n,{mine=false,stay=false}={}){
  const tk=++hubToken;hub={a,o,n,mine};store.set('hub',hub);AUTO=[];findErr='';$('here').hidden=true;
  if(abroad(a,o)){finding=false;findErr='abroad';if(!stay)map.setView([a,o],10);draw();return}
  const key='spots2:'+a.toFixed(1)+','+o.toFixed(1),c=store.get(key);finding=true;
  if(!stay){map.setView([a,o],10);place={n:mine?'My location':n,a,o};askLand(place);stopTurn();sheet(false);loadWx()}else draw();
  try{const r=c&&Date.now()-c.at<30*24*HR?c.r:await findSpots(hub);if(tk!==hubToken)return;AUTO=r;if(!(c&&c.r===r)&&r.length){Object.keys(localStorage).filter(x=>x.startsWith('spots2:')).slice(0,-6).forEach(x=>localStorage.removeItem(x));store.set(key,{at:Date.now(),r})}}
  catch{if(tk!==hubToken)return;findErr='down'}
  finding=false;draw();if(!stay&&ranked().length){fit()}spotBlocks()}
async function search(q){
  say('Looking for '+q+'…');try{const r=await fetch('https://nominatim.openstreetmap.org/search?'+new URLSearchParams({format:'jsonv2',limit:1,countrycodes:'us,pr,vi,gu,mp,as',q}),{signal:AbortSignal.timeout(12000)});if(!r.ok)throw 0;const[j]=await r.json();
    if(!j){say(`Couldn't find "${q}" in the US. Try a city and state, or a ZIP code.`,6000);return}say('');const nm=/^\d{5}$/.test(q)?j.display_name.split(', ').slice(0,2).join(', '):j.name||j.display_name.split(', ')[0];$('q').blur();setHub(+j.lat,+j.lon,nm)}
  catch{say("Search isn't answering. Move the map and tap Find spots here.",6000)}}
function checkHere(){const c=map.getCenter();$('here').hidden=map.getZoom()<7||mi(c.lat,c.lng,hub.a,hub.o)<20}
function startPlaces(){
  $('find').onsubmit=e=>{e.preventDefault();const q=$('q').value.trim();if(q)search(q)};
  $('here').onclick=()=>{const c=map.getCenter();setHub(c.lat,c.lng,'the map center')};map.on('moveend',checkHere);
  fetch('data/abroad.json').then(r=>r.json()).then(d=>{ABROAD=d.map(p=>{const a=p[0].map(x=>x[0]),o=p[0].map(x=>x[1]);return{p,b:[a.reduce((x,y)=>Math.min(x,y)),a.reduce((x,y)=>Math.max(x,y)),o.reduce((x,y)=>Math.min(x,y)),o.reduce((x,y)=>Math.max(x,y))]}})}).catch(()=>{}).finally(()=>{setHub(hub.a,hub.o,hub.n,{mine:hub.mine,stay:true})})}
