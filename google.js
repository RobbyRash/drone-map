'use strict';
// Google preview for the details panel: a 3D view from the drone's position, plus visitor photos.
// Needs a Google Maps key in the worker secret GOOGLE_MAPS_KEY. Without one, the sketch stays.
// One 3D map is made per visit and reused, because Google bills by map load. Photos load only when asked for.
const FT=.3048,HIGH={rise:200,set:200,city:250,mtn:300,beach:100,stream:40,pano:300},DOWN={rise:6,set:6,city:2,mtn:4,beach:10,stream:20,pano:8};
// Google's free demo key has no visitor photos. Set this to true with a standard key to get the Photos tab.
const PHOTOS=false;
const gp={key:'',err:'',tab:'3d',cur:null,el:null,ready:false,busy:null,at:'',n:0,photos:new Map(),elev:new Map()};
const limitFt=(a,o)=>air(a,o).c==='no'?6:Math.min(400,ceil(a,o)>0?ceil(a,o):400);
function shotCam(p,ty,az){
  const at=p.cam?.[ty]||p.cam?.all||{},city=ty==='city',tele=city||ty==='mtn',a=at.a??p.a,o=at.o??p.o,tw=town(a,o),b=at.b??(city&&tw?brg(a,o,tw.a,tw.o):ty==='beach'&&az>180?az:ty==='beach'?az-22:az??0);
  // fov is top to bottom for a 16:9 frame: 24mm is 45.7 degrees, 70mm is 16.4.
  if(at.look){const ft=Math.min(220,limitFt(p.a,p.o));return{a,o,look:1,t:at.t,b:(b+360)%360,ft,tilt:68,fov:45.7}}
  return{a,o,m:at.m??p.m,t:at.t,b:(b+360)%360,ft:Math.min(at.ft??HIGH[ty],limitFt(p.a,p.o)),tilt:90-(at.d??DOWN[ty]),fov:ty==='pano'?55:tele?16.4:45.7}}
// The point 1 km ahead that the camera looks at. Heights are metres above sea level.
function lookAt(c,ground){if(c.look)return{lat:c.a,lng:c.o,altitude:ground+3,range:Math.max(30,c.ft*FT/Math.cos(c.tilt*rad))};const D=1000,t=c.tilt*rad,[a,o]=dest(c.a,c.o,c.b,D*Math.sin(t)/1609.34);return{lat:a,lng:o,altitude:ground+c.ft*FT-D*Math.cos(t),range:D}}
const earthUrl=(c,g)=>{const l=lookAt(c,g);return`https://earth.google.com/web/@${l.lat.toFixed(6)},${l.lng.toFixed(6)},${l.altitude.toFixed(1)}a,${l.range}d,${c.fov}y,${c.b.toFixed(1)}h,${c.tilt}t,0r`};
const heightAt=c=>c.m!=null?Promise.resolve(c.m):ground(c.a,c.o);
function ground(a,o){const k=a.toFixed(4)+','+o.toFixed(4);
  if(!gp.elev.has(k))gp.elev.set(k,fetch(`/api/elev?lat=${a.toFixed(4)}&lon=${o.toFixed(4)}`).then(r=>{if(!r.ok)throw 0;return r.json()}).then(j=>{if(typeof j.m!=='number')throw 0;return j.m}).catch(()=>{gp.elev.delete(k);return null}));
  return gp.elev.get(k)}
function loadGoogle(){return gp.busy??=new Promise((ok,no)=>{window.__gm=ok;window.gm_authFailure=()=>fail("Google didn't accept the map key.");const s=document.createElement('script');s.async=true;s.onerror=()=>no(new Error('load'));s.src='https://maps.googleapis.com/maps/api/js?v=weekly&loading=async&callback=__gm&key='+encodeURIComponent(gp.key);document.head.append(s)})}
function fail(m){gp.err||=m;gp.ready=false;paint()}
// Called by draw() whenever the spot, shot type or day changes.
function preview(p,ty,az,cloud,lens,sunAt){
  gp.cur={p,ty,az,lens,sunAt,cam:ty==='city'||az!=null||p.cam?.[ty]?shotCam(p,ty,az):null};
  $('sk').innerHTML=shotSvg(p,ty,az,cloud);refresh()}
function refresh(){
  const c=gp.cur;if(!c||$('pick').hidden)return;const id=++gp.n;$('earth').hidden=true;if(gp.shown!==c.p)gp.ready=false;
  if(gp.tab==='photo'&&(!PHOTOS||!c.p.g))gp.tab='3d';
  paint();if(!c.cam)return;
  heightAt(c.cam).then(g=>{if(id!==gp.n)return;
    if(g==null){if(gp.key&&!gp.err)$('cap').textContent="Couldn't get the ground height, so here's a sketch. "+c.lens+'.';return}
    $('earth').href=earthUrl(c.cam,g);$('earth').hidden=false;
    if(gp.key&&!gp.err&&gp.tab==='3d')show3d(c,g).catch(()=>fail("Google's 3D view didn't load."))});
  if(gp.key&&!gp.err&&gp.tab==='photo')showPhoto(c.p)}
async function show3d(c,g,again){
  await loadGoogle();const{Map3DElement}=await google.maps.importLibrary('maps3d');if(c!==gp.cur)return;
  const k=[c.cam.a,c.cam.o,c.cam.b.toFixed(1),c.cam.ft,c.ty].join();if(gp.at===k&&!again){gp.shown=c.p;gp.ready=true;return paint()}
  if(gp.shown!==c.p){clearTimeout(gp.wait);gp.wait=setTimeout(()=>{if(!gp.err&&!gp.ready&&gp.shown===gp.cur?.p){gp.ready=true;paint()}},8000)}
  gp.at=k;gp.shown=c.p;
  const l=lookAt(c.cam,g),v={center:{lat:l.lat,lng:l.lng,altitude:l.altitude},range:l.range,heading:c.cam.b,tilt:c.cam.tilt,fov:c.cam.fov,roll:0};
  if(gp.el)Object.assign(gp.el,v);
  else{const e=gp.el=new Map3DElement({...v,mode:'SATELLITE',defaultUIHidden:true,gestureHandling:'COOPERATIVE'});
    e.addEventListener('gmp-steadychange',x=>{if(x.isSteady&&!gp.ready&&gp.shown===gp.cur?.p){gp.ready=true;paint()}});
    e.addEventListener('gmp-error',()=>fail("Google's 3D view didn't load."));
    ['heading','tilt','fov'].forEach(n=>e.addEventListener(`gmp-${n}change`,sunMark));
    $('g3').append(e)}
  paint()}
// Marks where the sun will sit just above the horizon. Google's view is always lit like midday.
function sunMark(){const c=gp.cur,m=$('sunm'),e=gp.el,W=$('shot').clientWidth,H=$('shot').clientHeight;m.hidden=true;
  if(!e||!c||c.az==null||!gp.ready||gp.err||gp.tab!=='3d'||c.ty==='stream')return;
  const d=((c.az-e.heading+540)%360)-180,f=H/2/Math.tan(e.fov*rad/2);if(Math.abs(d)>80)return;
  const x=W/2+Math.tan(d*rad)*f,y=H/2-Math.tan((90-e.tilt+2)*rad)*f;if(x<10||x>W-10||y<10||y>H-40)return;
  m.style.left=x+'px';m.style.top=y+'px';m.classList.toggle('l',x>W*.6);m.lastChild.textContent=c.sunAt;m.hidden=false}
async function showPhoto(p,step=0){
  const box=$('ph');let s=gp.photos.get(p.g);
  try{if(!s){box.textContent='Loading photos…';await loadGoogle();const{Place}=await google.maps.importLibrary('places'),q=new Place({id:p.g});await q.fetchFields({fields:['photos']});s={i:0,l:q.photos||[],src:[]};gp.photos.set(p.g,s)}
    if(gp.cur.p!==p||gp.tab!=='photo')return;
    if(!s.l.length){box.textContent='Google has no photos of this spot.';return}
    s.i=(s.i+step+s.l.length)%s.l.length;const h=s.l[s.i],src=s.src[s.i]??=h.getURI({maxWidth:900}),by=(h.authorAttributions||[]).map(x=>/^https:/.test(x.uri||'')?`<a href="${esc(x.uri)}" target="_blank" rel="noopener">${esc(x.displayName)}</a>`:esc(x.displayName)).join(', ');
    box.innerHTML=`<img alt="Visitor photo of ${esc(p.n)}" src="${esc(src)}">${s.l.length>1?'<button id="nx">Next photo</button>':''}`;
    $('cap').innerHTML=`Photo ${s.i+1} of ${s.l.length}${by?' by '+by:''}, from Google Maps. Taken by a visitor, usually from the ground.`;
    if($('nx'))$('nx').onclick=()=>showPhoto(p,1);
  }catch{box.textContent="Google's photos didn't load."}}
function paint(){const c=gp.cur;if(!c)return;const on=!!gp.key&&!gp.err,t=on?gp.tab:'sk';
  $('pick').classList.toggle('g',on);$('tabs').hidden=!on;$('shot').classList.toggle('wide',c.ty==='pano');
  document.querySelectorAll('#tabs button').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.g===t);if(b.dataset.g==='photo')b.hidden=!PHOTOS||!c.p.g});
  $('ph').hidden=t!=='photo';$('g3').hidden=t!=='3d';$('sk').hidden=t==='photo'||t==='3d'&&gp.ready;$('re').hidden=t!=='3d'||!gp.ready;
  if(t==='3d')$('cap').textContent=gp.ready?`Google 3D view from about ${c.cam?.ft<=6?'head height, because drones can\'t fly here':c.cam?.ft+' ft'}. ${c.ty==='pano'?'Drag with two fingers to see the rest of the panorama':c.cam?.t?'24mm lens, '+c.cam.t:c.lens}. Midday light, not the real sky.`:'Loading the Google 3D view. This is a sketch.';
  else if(t==='sk')$('cap').textContent=(gp.err?gp.err+' ':'')+`Sketch of the likely shot, not a photo. ${c.lens}.`;
  const pl=$('gph');pl.hidden=!c.p.g;if(c.p.g)pl.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(c.p.n)+'&query_place_id='+c.p.g;
  sunMark()}
function startGoogle(){
  $('tabs').onclick=e=>{const b=e.target.closest('button');if(b){gp.tab=b.dataset.g;refresh()}};
  $('re').onclick=async()=>{const c=gp.cur,g=await heightAt(c.cam);if(g!=null&&c===gp.cur)show3d(c,g,true).catch(()=>{})};
  addEventListener('resize',sunMark);
  fetch('/api/config').then(r=>r.json()).then(j=>{gp.key=j.maps||'';refresh()}).catch(()=>{})}
