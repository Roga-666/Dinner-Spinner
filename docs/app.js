'use strict';
const M=SpinnerModel,$=s=>document.querySelector(s);
const KEY='dinner-spinner-v1';
let state;try{const saved=localStorage.getItem(KEY);state=saved?M.validate(JSON.parse(saved)):M.defaults()}catch{state=M.defaults()}
let rotation=0,velocity=0,spinning=false,drag=null,raf=0,lastFrame=0,lastTick=-1,editorCategory='',editId=null,pendingImport=null,installPrompt=null,decisionEvent=null,historyLimit=40;
const canvas=$('#wheel'),ctx=canvas.getContext('2d');
const colors=['#e6b857','#f1e4cf','#b2d5aa','#e59a8a','#a7c0dd','#f1cf87','#c8addb','#9ad3cc','#e7b5c8','#bdd8ae','#f7d9ad','#9faccc'];
const catIcons={Breakfast:'<path d="M4 13h16M5 17h14M7 21h10M12 2v3M3 6l3 2M21 6l-3 2M6 13a6 6 0 1 1 12 0"/>',Dinner:'<path d="M3 19h18M5 19a7 7 0 0 1 14 0M12 12V9M12 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/><path d="M2 21h20"/>','Fast Food':'<path d="M3 10h18c0-4-4-7-9-7s-9 3-9 7ZM3 14h18M4 18h16l-1 3H5Z"/><path d="m9 6 .01 0m5-1 .01 0m3 3 .01 0"/>'};
const icons=new Map(),pending=new Set(),labelCache=new Map();let fetchQueue=[],working=0,toastTimer;
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2700)}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch{toast('Storage is full or unavailable. Export a backup to preserve your data.')}}
function theme(){document.documentElement.dataset.theme=state.theme;document.querySelector('meta[name=theme-color]').content=state.theme==='dark'?'#14171b':'#f8f5ed';for(const t of ['dark','light']){$('#'+t+'Theme').classList.toggle('active',state.theme===t);$('#'+t+'Theme').setAttribute('aria-pressed',String(state.theme===t))}try{window.AndroidBridge?.setTheme(state.theme)}catch{}draw()}
const current=()=>state.categories[state.active];
const allEntries=()=>M.CATEGORIES.flatMap(c=>state.categories[c]);
const found=id=>allEntries().find(x=>x.id===id);
const initials=n=>n.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('')||'?';
const favicon=d=>d?'https://www.google.com/s2/favicons?domain='+encodeURIComponent(d)+'&sz=256':'';
function candidates(e){return [...new Set([['wikidata','commons'].includes(e.logoKind)?M.upgradeLogo(e.logo):e.logo,favicon(e.website)].filter(Boolean))]}
function getImage(e){const key=candidates(e).join('|');if(!key)return null;if(!icons.has(key)){const rec={img:null,index:0,urls:candidates(e)};icons.set(key,rec);const load=()=>{if(rec.index>=rec.urls.length){rec.img=null;return}const img=new Image();img.referrerPolicy='no-referrer';img.onload=()=>{if(img.naturalWidth<12||img.naturalHeight<12){rec.index++;load();return}rec.img=img;draw();refreshVisibleLogo(e.id)};img.onerror=()=>{rec.index++;load()};img.src=rec.urls[rec.index]};load()}return icons.get(key).img}
function refreshVisibleLogo(id){if($('#editor').open){const el=Array.from($('#restaurantList').children).find(x=>x.dataset.id===id);const item=found(id);if(el&&item)fillLogo(el.querySelector('.mini-logo'),item)}for(const el of [$('#resultIcon'),$('#decisionLogo')])if(el.dataset.id===id){const item=found(id);if(item)fillLogo(el,item)}}
function fillLogo(el,e){el.replaceChildren();el.textContent=initials(e.name);el.dataset.id=e.id;const img=getImage(e);if(img){const copy=document.createElement('img');copy.src=img.src;copy.alt='';el.replaceChildren(copy)}}
async function net(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),8500);try{const r=await fetch(url,{signal:c.signal,credentials:'omit'});if(!r.ok)throw Error('Network');return await r.json()}finally{clearTimeout(t)}}
const LOGO_RETRY_MS=7*86400000;
function hasLargeLogo(e){return e.logo&&['custom','wikidata','commons'].includes(e.logoKind)}
async function wikiLogo(name,host){
 const base='https://'+host+'/w/api.php?origin=*&format=json&action=query&generator=search&gsrnamespace=6&gsrlimit=12&prop=imageinfo&iiprop=url%7Csize%7Cmime&iiurlwidth=1200&gsrsearch=';
 const result=await net(base+encodeURIComponent('intitle:"'+name.replace(/["“”]/g,'')+'" logo'));
 const key=M.norm(name),pages=Object.values(result.query?.pages||{});
 // Strict name matching avoids grabbing unrelated businesses' artwork. Exclude historical, unofficial and
 // location-specific designs by preferring the simplest matching logo title and scalable SVG.
 const ranked=pages.map(p=>{const title=p.title||'',n=M.norm(title.replace(/^File:/i,'').replace(/\.[^.]+$/,'')),info=p.imageinfo?.[0];
   if(!info||!key||!n.includes(key)||!/logo|wordmark|logotype/i.test(title)||/unofficial|concept|fanart|parody|former|historical/i.test(title))return null;
   if(!['image/svg+xml','image/png','image/jpeg','image/webp'].includes(info.mime))return null;
   const isSvg=info.mime==='image/svg+xml';if(!isSvg&&Math.max(info.width||0,info.height||0)<360)return null;
   return {title,score:(isSvg?100:0)+(n===key+'logo'||n==='logo'+key?70:0)-Math.max(0,n.length-key.length),info};
 }).filter(Boolean).sort((a,b)=>b.score-a.score);
 const hit=ranked[0];return hit? M.safeUrl(hit.info.thumburl||hit.info.url):'';
}
async function lookup(e){
 if(hasLargeLogo(e))return;
 let site='',logo='',kind='',resolved=false;
 try{
  const q='https://www.wikidata.org/w/api.php?origin=*&format=json&action=';
  const data=await net(q+'wbsearchentities&language=en&limit=8&search='+encodeURIComponent(e.name));
  const matches=(data.search||[]).filter(v=>[v.label,...(v.aliases||[])].some(x=>M.norm(x)===M.norm(e.name)));
  const match=matches.find(v=>/restaurant|fast.food|food|coffee|chain|diner|pizza|burger|cafe|café/i.test(v.description||''))||matches[0];
  if(match){
   const entity=(await net(q+'wbgetentities&props=claims&ids='+encodeURIComponent(match.id))).entities?.[match.id];
   const claim=k=>entity?.claims?.[k]?.[0]?.mainsnak?.datavalue?.value;
   const file=claim('P154'),official=claim('P856');if(typeof official==='string')site=M.domain(official);
   if(typeof file==='string'){logo='https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(file.replace(/ /g,'_'))+'?width=1200';kind='wikidata'}
  }
  resolved=true;
 }catch{}
 if(!logo)try{logo=await wikiLogo(e.name,'commons.wikimedia.org');if(logo)kind='commons';resolved=true}catch{}
 if(!logo)try{logo=await wikiLogo(e.name,'en.wikipedia.org');if(logo)kind='commons';resolved=true}catch{}
 const item=found(e.id);
 if(!item||item.name!==e.name||item.logoKind==='custom')return;
 if(!item.website&&site)item.website=site;
 if(logo){item.logo=logo;item.logoKind=kind}else if(item.website)item.logoKind='favicon';
 if(resolved)item.logoCheckedAt=Date.now();
 save();draw();refreshVisibleLogo(item.id);
}
function queueLookup(e){if(hasLargeLogo(e)||pending.has(e.id)||Date.now()-(e.logoCheckedAt||0)<LOGO_RETRY_MS)return;pending.add(e.id);fetchQueue.push(e);pump()}
function pump(){while(working<3&&fetchQueue.length){const e=fetchQueue.shift();working++;lookup(e).finally(()=>{pending.delete(e.id);working--;pump()})}}
function resize(){const rect=canvas.getBoundingClientRect(),dpr=Math.min(3,devicePixelRatio||1);if(!rect.width)return;const size=Math.round(rect.width*dpr);if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size}draw()}
function rounded(x,y,w,h,r){ctx.beginPath();r=Math.min(r,w/2,h/2);ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function fitted(name,r,angle,outer,inner,maxFont,maxLines){
 const key=[name,r,angle,outer,inner,maxFont,maxLines].join('|');
 if(!labelCache.has(key)){
  let currentFont=-1;const measure=(text,font)=>{if(currentFont!==font){ctx.font='750 '+font+'px system-ui';currentFont=font}return ctx.measureText(text).width};
  const fit=M.fitLabel(name,{r,angle,outer,inner,maxFont,maxLines},measure);
  if(labelCache.size>1200)labelCache.clear();labelCache.set(key,fit);
 }
 return labelCache.get(key);
}
function imageFit(img,maxW,maxH,x,y){
 // Never enlarge a thumbnail beyond its real pixel dimensions on the high-DPI canvas.
 const k=Math.min(maxW/img.naturalWidth,maxH/img.naturalHeight,1),w=img.naturalWidth*k,h=img.naturalHeight*k;
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,x-w/2,y-h/2,w,h);
}
function draw(){
 if(!ctx||!canvas.width)return;const s=canvas.width,r=s/2-2,n=current().length;ctx.clearRect(0,0,s,s);ctx.save();ctx.translate(s/2,s/2);
 if(!n){ctx.fillStyle=state.theme==='dark'?'#2b3038':'#eee9dd';ctx.beginPath();ctx.arc(0,0,r,0,M.TAU);ctx.fill();ctx.textAlign='center';ctx.fillStyle=state.theme==='dark'?'#a8aeb9':'#746c61';ctx.font='700 '+Math.round(r*.12)+'px system-ui';ctx.fillText('Add restaurants',0,-r*.34);ctx.restore();return}
 const step=M.TAU/n,show=state.appearance.showNames,full=state.appearance.fullArt;
 for(let i=0;i<n;i++){
  const a=-Math.PI/2+i*step+rotation,b=a+step,col=colors[i%colors.length];
  ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,a,b);ctx.closePath();ctx.fillStyle=col;ctx.fill();
 }
 for(let i=0;i<n;i++){
  const e=current()[i],a=-Math.PI/2+(i+.5)*step+rotation,col=colors[i%colors.length];
  ctx.save();ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,a-step/2,a+step/2);ctx.closePath();ctx.clip();ctx.rotate(a+Math.PI/2);
  const image=getImage(e);
  let labelOuter,labelInner=r*.24;
  if(full){
   // Artwork occupies the wedge instead of a small badge; a colored rim still identifies each slice.
   ctx.fillStyle='#fffdf8';ctx.fillRect(-r,-r*.96,r*2,r*2);
   ctx.fillStyle=col;ctx.beginPath();ctx.arc(0,0,r,0,M.TAU);ctx.arc(0,0,r*.94,M.TAU,0,true);ctx.fill();
   const y=r*(show?.73:.65),h=r*(show?.32:.50),half=h/2;
   const w=Math.min(r*.95,M.wedgeWidth(r,step,y-half)*.86,M.wedgeWidth(r,step,Math.min(r*.94,y+half))*.86);
   if(image&&w>1)imageFit(image,w,h,0,-y);
   else if(!show&&w>1){ctx.fillStyle='#363229';ctx.font='800 '+Math.min(r*.16,w*.33)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(initials(e.name),0,-y,w)}
   labelOuter=r*.54;
  }else{
   const center=r*(show?.79:.65);
   const height=Math.min(r*(show?.22:.46),M.wedgeWidth(r,step,center)*.54);
   const w=Math.min(height,M.wedgeWidth(r,step,center-height/2)*.85,M.wedgeWidth(r,step,Math.min(r*.98,center+height/2))*.85);
   const size=Math.max(0,Math.min(height,w));
   if(size>1){ctx.fillStyle='#fffdf7';rounded(-size/2,-center-size/2,size,size,size*.20);ctx.fill();if(image)imageFit(image,size*.87,size*.87,0,-center);
    else{ctx.fillStyle='#383730';ctx.font='800 '+Math.round(size*.36)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(initials(e.name),0,-center,size*.85)}}
   labelOuter=center-size/2-r*.028;
  }
  if(show){
   const fit=fitted(e.name,r,step,labelOuter,labelInner,r*.105,6);
   ctx.fillStyle='#292720';ctx.font='750 '+fit.font+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
   for(const l of fit.lines)ctx.fillText(l.text,0,-l.radial,l.width);
  }
  ctx.restore();
 }
 // Redraw separators last so the edge of each artwork remains distinct.
 for(let i=0;i<n;i++){const a=-Math.PI/2+i*step+rotation;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(r*Math.cos(a),r*Math.sin(a));ctx.strokeStyle=full?'#9a928599':'#ffffff9e';ctx.lineWidth=Math.max(1,r*.009);ctx.stroke()}
 ctx.strokeStyle='#ffffff65';ctx.lineWidth=Math.max(1,r*.016);ctx.beginPath();ctx.arc(0,0,r-r*.025,0,M.TAU);ctx.stroke();ctx.restore();
}
function resetResult(){const result=$('#result');result.classList.remove('is-winner');$('#resultIcon').removeAttribute('data-id');$('#resultIcon').textContent='✦';$('#resultLabel').textContent='READY TO SPIN';$('#resultName').textContent=current().length?'What sounds good?':'Add restaurants first';$('#spinHint').textContent=current().length?'Swipe the wheel to spin':'Hold the category to add restaurants'}
function updateMain(){const count=current().length;$('#categoryTitle').textContent=state.active;$('#categoryLabel').textContent='LET THE WHEEL DECIDE';$('#countLabel').textContent=count+' '+(count===1?'restaurant':'restaurants')+' on the wheel';$('#spinBtn').disabled=!count||spinning;$('#hub').disabled=!count;for(const b of $('#categories').children){b.classList.toggle('active',b.dataset.category===state.active);b.setAttribute('aria-pressed',String(b.dataset.category===state.active))}resetResult();draw();renderManage()}
function stopAnimation(){if(raf)cancelAnimationFrame(raf);raf=0;spinning=false;velocity=0;drag=null;$('#spinBtn').disabled=!current().length}
function switchCategory(c){if(c===state.active)return;stopAnimation();state.active=c;rotation=0;save();updateMain();current().forEach(queueLookup)}
function tick(){const i=M.selection(rotation,current().length);if(i===lastTick)return;lastTick=i;try{if(window.AndroidBridge)window.AndroidBridge.tick();}catch{}}
function beginSpin(v){if(!current().length)return;if(raf)cancelAnimationFrame(raf);spinning=true;velocity=v;lastFrame=performance.now();lastTick=M.selection(rotation,current().length);$('#result').classList.remove('is-winner');$('#resultLabel').textContent='SPINNING';$('#resultName').textContent='Where will we land?';$('#resultIcon').textContent='↻';$('#resultIcon').removeAttribute('data-id');$('#spinBtn').disabled=true;$('#spinHint').textContent='Let it spin…';raf=requestAnimationFrame(frame)}
function frame(t){const dt=Math.max(0,(t-lastFrame)/1000);lastFrame=t;const co=M.coast(velocity,dt);rotation=M.mod(rotation+co.advance,M.TAU);velocity=co.velocity;draw();tick();if(Math.abs(velocity)<.11){finish()}else raf=requestAnimationFrame(frame)}
function finish(){stopAnimation();const e=current()[M.selection(rotation,current().length)];if(!e)return;$('#resultLabel').textContent='TONIGHT’S PICK';$('#resultName').textContent=e.name;fillLogo($('#resultIcon'),e);$('#result').classList.add('is-winner');$('#spinHint').textContent='Swipe again for another spin';decisionEvent=M.recordSpin(state,e);save();showDecision(decisionEvent,e);try{if(window.AndroidBridge)window.AndroidBridge.winner();else navigator.vibrate?.([25,40,35])}catch{}}
function randomSpin(){if(spinning||!current().length)return;const random=crypto.getRandomValues(new Uint32Array(2));beginSpin((random[0]%2?1:-1)*(19+random[1]/4294967296*13))}
function angle(evt){const box=canvas.getBoundingClientRect();return Math.atan2(evt.clientY-box.top-box.height/2,evt.clientX-box.left-box.width/2)}
canvas.addEventListener('pointerdown',e=>{if(!current().length||e.button!==0||drag)return;e.preventDefault();stopAnimation();canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,angle:angle(e),start:rotation,r:rotation,samples:[{r:rotation,t:e.timeStamp}],travel:0};$('#spinHint').textContent='Release to spin';resetResult()});
canvas.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;e.preventDefault();const samples=e.getCoalescedEvents?.()||[];for(const x of samples.length?samples:[e]){const a=angle(x),d=M.deltaAngle(a,drag.angle);drag.angle=a;drag.r+=d;drag.travel+=Math.abs(d);drag.samples.push({r:drag.r,t:x.timeStamp});while(drag.samples.length>2&&drag.samples[1].t<x.timeStamp-150)drag.samples.shift()}rotation=M.mod(drag.r,M.TAU);draw();tick()});
function release(e,cancel=false){if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);if(cancel){resetResult();return}const v=M.velocity(d.samples,e.timeStamp);if(d.travel<.06){resetResult();return}if(Math.abs(v)>.11)beginSpin(v);else finish()}
canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',e=>release(e,true));canvas.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();randomSpin()}});$('#hub').onclick=randomSpin;$('#spinBtn').onclick=randomSpin;
function openDialog(d){if(!d.open)d.showModal()}
function closeDialog(d){if(d.open)d.close()}
document.querySelectorAll('dialog .close').forEach(b=>b.onclick=()=>closeDialog(b.closest('dialog')));
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()}));
for(const c of M.CATEGORIES){const b=document.createElement('button');b.className='category';b.dataset.category=c;b.setAttribute('aria-label',c+' category. Hold to edit.');b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">'+catIcons[c]+'</svg><span>'+c+'</span>';let timer=null,start=null,long=false;
 function clear(){clearTimeout(timer);timer=null;start=null}
 b.addEventListener('pointerdown',e=>{if(e.button!==0)return;long=false;start={x:e.clientX,y:e.clientY};timer=setTimeout(()=>{long=true;openEditor(c)},500)});
 b.addEventListener('pointermove',e=>{if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>12)clear()});
 ['pointerup','pointercancel','pointerleave'].forEach(ev=>b.addEventListener(ev,clear));
 b.addEventListener('click',()=>{if(!long)switchCategory(c);long=false});
 b.addEventListener('contextmenu',e=>{e.preventDefault();clear();long=true;openEditor(c)});
 b.addEventListener('keydown',e=>{if(e.key==='F2'||(e.shiftKey&&e.key==='Enter')){e.preventDefault();openEditor(c)}});$('#categories').append(b)}
function clearForm(){$('#addForm').reset();$('#addForm button').textContent='+ Add restaurant';editId=null}
function openEditor(c){stopAnimation();state.categories[c].forEach(queueLookup);closeDialog($('#settings'));editorCategory=c;$('#editorTitle').textContent=c;clearForm();renderEditor();openDialog($('#editor'))}
function renderEditor(){const list=$('#restaurantList');list.replaceChildren();const arr=state.categories[editorCategory]||[];$('#editorCount').textContent=arr.length+' total';if(!arr.length){const p=document.createElement('li');p.className='empty';p.textContent='No restaurants yet. Add your first one above.';list.append(p)}
 for(const e of arr){const li=document.createElement('li');li.className='restaurant';li.dataset.id=e.id;const pic=document.createElement('div');pic.className='mini-logo';fillLogo(pic,e);const name=document.createElement('span');name.className='entry-name';name.textContent=e.name;const edit=document.createElement('button');edit.className='edit';edit.textContent='✎';edit.setAttribute('aria-label','Edit '+e.name);edit.onclick=()=>{editId=e.id;$('#restaurantName').value=e.name;$('#restaurantSite').value=e.website;$('#restaurantLogo').value=e.logoKind==='custom'?e.logo:'';$('#addForm button').textContent='Save changes';$('#restaurantName').focus()};const x=document.createElement('button');x.className='remove';x.textContent='×';x.setAttribute('aria-label','Remove '+e.name);x.onclick=()=>{state.categories[editorCategory]=arr.filter(y=>y.id!==e.id);if(editId===e.id)clearForm();save();updateMain();renderEditor();toast(e.name+' removed')};li.append(pic,name,edit,x);list.append(li)}}
$('#addForm').addEventListener('submit',e=>{e.preventDefault();const n=$('#restaurantName').value.trim(),site=$('#restaurantSite').value.trim(),logo=$('#restaurantLogo').value.trim(),arr=state.categories[editorCategory];if(!n)return;if(arr.some(x=>x.id!==editId&&M.norm(x.name)===M.norm(n))){toast('That restaurant is already on this wheel.');return}if(site&&!M.domain(site)){toast('Enter a valid HTTPS website.');return}if(logo&&!M.safeUrl(logo)){toast('Logo must use a valid HTTPS image URL.');return}if(!editId&&arr.length>=200){toast('Maximum 200 restaurants per category.');return}const item=M.entry(n,site,logo);if(logo)item.logoKind='custom';if(editId){const index=arr.findIndex(x=>x.id===editId);if(index>=0){const prior=arr[index];item.id=prior.id;if(!logo&&prior.name===n&&prior.website===item.website&&prior.logoKind!=='custom'){item.logo=prior.logo;item.logoKind=prior.logoKind;item.logoCheckedAt=prior.logoCheckedAt}arr[index]=item}else arr.push(item)}else arr.push(item);const message=editId?'Restaurant updated':'Restaurant added';clearForm();save();updateMain();renderEditor();queueLookup(item);toast(message)});
$('#closeEditor').onclick=()=>closeDialog($('#editor'));
function renderManage(){const wrap=$('#manageButtons');wrap.replaceChildren();for(const c of M.CATEGORIES){const b=document.createElement('button');b.textContent=c;const s=document.createElement('span');s.textContent=state.categories[c].length+' restaurants  ›';b.append(s);b.onclick=()=>openEditor(c);wrap.append(b)}}
function applyDisplay(){document.querySelector('#showNames').checked=state.appearance.showNames;document.querySelector('#fullArt').checked=state.appearance.fullArt;draw()}
$('#showNames').onchange=e=>{state.appearance.showNames=e.target.checked;save();draw()};$('#fullArt').onchange=e=>{state.appearance.fullArt=e.target.checked;save();draw()};
$('#settingsBtn').onclick=()=>{stopAnimation();applyDisplay();openDialog($('#settings'))};for(const t of ['dark','light'])$('#'+t+'Theme').onclick=()=>{state.theme=t;save();theme()};
const dateLabel=at=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(at));
function showDecision(event,restaurant){if(!event)return;$('#decisionName').textContent=event.name;$('#decisionDate').textContent=dateLabel(event.at)+' · '+event.category;fillLogo($('#decisionLogo'),restaurant);openDialog($('#decision'))}
function decide(outcome){if(!decisionEvent)return;if(M.setOutcome(state,decisionEvent.id,outcome)){save();$('#resultLabel').textContent=outcome==='ate'?'ATE HERE':'SKIPPED';toast(outcome==='ate'?'Meal logged':'Skip logged')}decisionEvent=null;closeDialog($('#decision'))}
$('#ateBtn').onclick=()=>decide('ate');$('#skipBtn').onclick=()=>decide('skipped');$('#laterBtn').onclick=()=>closeDialog($('#decision'));$('#decision').addEventListener('close',()=>{decisionEvent=null});
function historySince(){const v=$('#statsPeriod').value;if(v==='all')return null;const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-Number(v)+1);return d.getTime()}
function renderStats(){
 const value=M.stats(state,$('#statsCategory').value,historySince()),totals=value.totals;
 for(const [id,k] of [['totalSpins','spins'],['totalAte','ate'],['totalSkipped','skipped'],['totalPending','pending']])$('#'+id).textContent=totals[k];
 const sort=$('#statsSort').value,rows=value.rows.slice().sort((a,b)=>sort==='name'?a.name.localeCompare(b.name):(b[sort]-a[sort]||b.spins-a.spins||a.name.localeCompare(b.name)));
 const table=$('#statsRows');table.replaceChildren();
 if(!rows.length){const row=document.createElement('tr'),cell=document.createElement('td');cell.colSpan=5;cell.textContent='No restaurants in this category.';row.append(cell);table.append(row)}
 for(const row of rows){const tr=document.createElement('tr');for(const k of ['name','spins','ate','skipped','pending']){const td=document.createElement('td');td.textContent=row[k];tr.append(td)}table.append(tr)}
 const list=$('#historyList');list.replaceChildren();
 if(!value.events.length){const li=document.createElement('li');li.className='empty';li.textContent='No completed spins in this period yet.';list.append(li)}
 for(const h of value.events.slice(0,historyLimit)){
  const li=document.createElement('li');li.className='history-row';const info=document.createElement('div');info.className='history-info';const name=document.createElement('strong');name.textContent=h.name;const date=document.createElement('small');date.textContent=dateLabel(h.at)+' · '+h.category;info.append(name,date);
  const select=document.createElement('select');select.setAttribute('aria-label','Outcome for '+h.name+' on '+dateLabel(h.at));select.dataset.outcome=h.outcome;
  for(const [v,l] of [['pending','Pending'],['ate','Ate here'],['skipped','Skipped']]){const opt=document.createElement('option');opt.value=v;opt.textContent=l;select.append(opt)}select.value=h.outcome;
  select.onchange=()=>{if(M.setOutcome(state,h.id,select.value)){save();renderStats()}};li.append(info,select);list.append(li);
 }
 $('#moreHistory').hidden=value.events.length<=historyLimit;
}
$('#statsBtn').onclick=()=>{stopAnimation();historyLimit=40;renderStats();openDialog($('#stats'))};
for(const id of ['statsCategory','statsPeriod','statsSort'])$('#'+id).onchange=()=>{historyLimit=40;renderStats()};
$('#moreHistory').onclick=()=>{historyLimit+=40;renderStats()};
$('#exportBtn').onclick=()=>{const value=JSON.stringify(state),name='dinner-spinner-backup-'+new Date().toISOString().slice(0,10)+'.json';if(window.AndroidBridge){window.AndroidBridge.exportBackup(name,value);return}const url=URL.createObjectURL(new Blob([value],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup ready')};
function importText(text){try{if(typeof text!=='string'||text.length>8000000)throw Error('Backup is too large.');pendingImport=M.validate(JSON.parse(text));const count=M.CATEGORIES.reduce((n,c)=>n+pendingImport.categories[c].length,0);$('#confirmText').textContent='Replace your lists, display settings and spin history with '+count+' restaurants and '+pendingImport.history.length+' recorded spins from this backup? Current local data will be overwritten.';openDialog($('#confirmDialog'))}catch(e){toast(e.message||'Invalid backup')}}
window.receiveBackup=importText;window.nativeToast=toast;
$('#importBtn').onclick=()=>{if(window.AndroidBridge)window.AndroidBridge.importBackup();else $('#backupFile').click()};
$('#backupFile').onchange=async e=>{const file=e.target.files[0];if(file)try{if(file.size>8000000)throw Error('Backup is too large.');importText(await file.text())}catch(err){toast(err.message)}e.target.value=''};
$('#cancelImport').onclick=()=>{pendingImport=null;closeDialog($('#confirmDialog'))};$('#confirmImport').onclick=()=>{if(!pendingImport)return;stopAnimation();state=pendingImport;pendingImport=null;rotation=0;save();theme();applyDisplay();updateMain();closeDialog($('#confirmDialog'));closeDialog($('#settings'));current().forEach(queueLookup);toast('Backup restored')};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installBtn').hidden=false});$('#installBtn').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('#installBtn').hidden=true}};
window.addEventListener('appinstalled',()=>{$('#installBtn').hidden=true});
window.addEventListener('resize',resize);new ResizeObserver(resize).observe(canvas);theme();applyDisplay();updateMain();resize();current().forEach(queueLookup);save();
if('serviceWorker' in navigator&&!window.AndroidBridge)navigator.serviceWorker.register('./sw.js').catch(()=>{});
