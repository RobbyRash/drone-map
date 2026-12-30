'use strict';
// Draws a sketch of the likely shot from real bearings, distances and lens widths. It isn't a photo.
// Downtown landmarks: lat, lon, height in metres, width in metres. Positions are approximate.
const SKYLINE=[[29.41898,-98.48351,229,14,'t'],[29.4232,-98.4843,166,55],[29.4206,-98.4847,129,60],[29.4229,-98.4906,123,30,'p'],[29.4276,-98.4912,135,45],[29.4287,-98.4951,118,40,'p'],[29.4292,-98.4899,118,45],[29.4262,-98.4935,80,60],[29.4245,-98.4878,75,70],[29.4305,-98.4925,60,70]];
function shotSvg(p,type,az,cloud){
  const W=640,H=360,wide=type!=='city',fov=wide?73.7:28.8,k=W/fov,hy=H*.6,aim=wide?az:brg(p.a,p.o,...TOWER),X=b=>W/2+(((b-aim+540)%360)-180)*k;
  let seed=Math.round(Math.abs(p.a*1e4+p.o*1e4))%9973+1;const rnd=()=>(seed=seed*16807%2147483647)/2147483647;
  const c={rise:{sky:['#6fa3cf','#f3b9a4','#ffe2a0'],far:'#8b7f95',mid:'#5b6472',near:'#2c3a40',sun:'#fff6d0',b:'#5a5f74'},set:{sky:['#3b3f7a','#d8597a','#ffb052'],far:'#7d4a6b',mid:'#4a3352',near:'#221d33',sun:'#ffe9b0',b:'#41304f'},city:{sky:['#10204a','#3f4c8c','#f08a5d'],far:'#36375f',mid:'#20264a',near:'#10162f',sun:'#ffb27a',b:'#1b2148'}}[type];
  const ridge=(y,amp,step,fill)=>{let d=`M0 ${H}L0 ${y}`,x=0;const a=rnd()*6,b=rnd()*6;for(;x<W+step;x+=step)d+=`L${x} ${(y-amp*(.5+.35*Math.sin(x/97+a)+.25*Math.sin(x/41+b))).toFixed(1)}`;return`<path d="${d}L${W} ${H}Z" fill="${fill}"/>`};
  const trees=(y,r,fill)=>{let s='';for(let x=-10;x<W+20;x+=r*1.1){const q=r*(.75+rnd()*.6);s+=`<circle cx="${x.toFixed(0)}" cy="${(y+rnd()*r*.5).toFixed(0)}" r="${q.toFixed(0)}"/>`}return`<g fill="${fill}">${s}<rect y="${y}" width="${W}" height="${H}"/></g>`};
  const sx=az==null?-999:X(az),sunIn=sx>-60&&sx<W+60,hills=p.fg==='hills'||p.fg==='river';let s='';
  s+=`<defs><linearGradient id="sk" x2="0" y2="1"><stop offset="0" stop-color="${c.sky[0]}"/><stop offset=".6" stop-color="${c.sky[1]}"/><stop offset="1" stop-color="${c.sky[2]}"/></linearGradient><radialGradient id="gl"><stop offset="0" stop-color="${c.sun}" stop-opacity=".95"/><stop offset=".25" stop-color="${c.sun}" stop-opacity=".45"/><stop offset="1" stop-color="${c.sun}" stop-opacity="0"/></radialGradient><linearGradient id="wa" x2="0" y2="1"><stop offset="0" stop-color="${c.sky[2]}"/><stop offset="1" stop-color="${c.sky[0]}"/></linearGradient></defs><rect width="${W}" height="${hy+20}" fill="url(#sk)"/>`;
  const sy=hy-(wide?2.6*k:0);if(sunIn){s+=`<ellipse cx="${sx}" cy="${sy}" rx="${wide?190:260}" ry="${wide?150:110}" fill="url(#gl)"/>`;if(wide)s+=`<circle cx="${sx}" cy="${sy}" r="13" fill="${c.sun}"/>`}
  const n=Math.round((cloud??20)/12);for(let i=0;i<n;i++){const y=20+rnd()*(hy-90),w=90+rnd()*200;s+=`<ellipse cx="${rnd()*W}" cy="${y}" rx="${w}" ry="${4+rnd()*9}" fill="${i%2?'#fff':c.sky[1]}" opacity="${(.18+rnd()*.25).toFixed(2)}"/>`}
  s+=hills?ridge(hy+2,wide?26:4,16,c.far):ridge(hy+2,5,20,c.far);
  if(mi(p.a,p.o,...TOWER)<25&&!(hills&&wide)){const bs=SKYLINE.map(b=>{const m=mi(p.a,p.o,b[0],b[1])*1609.34;return{x:X(brg(p.a,p.o,b[0],b[1])),h:Math.max(3,Math.atan(b[2]/m)/rad*k),w:Math.max(2,Math.atan(b[3]/m)/rad*k),m,t:b[4]}}).filter(b=>b.x>-40&&b.x<W+40).sort((a,b)=>b.m-a.m);
    for(const b of bs){const y=hy+3-b.h,l=b.x-b.w/2;
      if(b.t==='t')s+=`<path d="M${b.x-b.w*.3} ${hy+4}L${b.x-b.w*.2} ${y+b.h*.2}h${b.w*.4}L${b.x+b.w*.3} ${hy+4}Z" fill="${c.b}"/><path d="M${b.x-b.w} ${y+b.h*.24}l${b.w*.3} ${b.h*.06}h${b.w*1.4}l${b.w*.3} ${-b.h*.06}l${-b.w*.4} ${-b.h*.07}h${-b.w*1.2}Z" fill="${c.b}"/><rect x="${b.x-.7}" y="${y}" width="1.4" height="${b.h*.2}" fill="${c.b}"/>`;
      else s+=`<path d="M${l} ${hy+4}V${y+(b.t?b.h*.18:0)}${b.t?`L${b.x} ${y}L${l+b.w} ${y+b.h*.18}`:`H${l+b.w}`}V${hy+4}Z" fill="${c.b}"/>`;
      if(!wide&&b.t!=='t'&&b.h>8)for(let wy=y+b.h*.24;wy<hy-2;wy+=3.6)for(let wx=l+1.5;wx<l+b.w-2;wx+=3.4)if(rnd()<.5)s+=`<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="1.6" height="1.8" fill="#ffd98a" opacity=".9"/>`}}
  if(p.fg==='lake'){s+=trees(hy+8,wide?6:9,c.mid)+`<path d="M0 ${hy+34}Q${W*.4} ${hy+16} ${W} ${hy+30}V${H}H0Z" fill="url(#wa)"/>`;if(sunIn)for(let i=0;i<9;i++)s+=`<rect x="${sx-(10+i*5)-rnd()*14}" y="${hy+36+i*12}" width="${20+i*10+rnd()*20}" height="3" rx="1.5" fill="${c.sun}" opacity="${.8-i*.06}"/>`;s+=trees(H-14,20,c.near)}
  else if(hills){s+=ridge(hy+42,34,14,c.mid);if(p.fg==='river')s+=`<path d="M${W*.62} ${hy+44}C${W*.3} ${hy+66} ${W*.75} ${hy+88} ${W*.3} ${H}H${W*.52}C${W*.9} ${hy+92} ${W*.45} ${hy+68} ${W*.64} ${hy+44}Z" fill="url(#wa)"/>`;s+=trees(H-(p.fg==='river'?16:42),18,c.near)}
  else s+=trees(hy+14,wide?7:11,c.mid)+trees(hy+52,15,c.near)+trees(H-34,26,'#0b1116');
  return`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Sketch of the ${{rise:'sunrise',set:'sunset',city:'cityscape'}[type]} shot from ${esc(p.n)}">${s}</svg>`}
