'use strict';
const M=SpinnerModel,$=s=>document.querySelector(s);
const KEY='dinner-spinner-v1';
let state;try{const saved=localStorage.getItem(KEY);state=saved?M.validate(JSON.parse(saved)):M.defaults()}catch{state=M.defaults()}
let rotation=0,velocity=0,spinning=false,drag=null,raf=0,lastFrame=0,lastTick=-1,editorCategory='',editId=null,pendingImport=null,installPrompt=null;
const canvas=$('#wheel'),ctx=canvas.getContext('2d');
const colors=['#e6b857','#f1e4cf','#b2d5aa','#e59a8a','#a7c0dd','#f1cf87','#c8addb','#9ad3cc','#e7b5c8','#bdd8ae','#f7d9ad','#9faccc'];
const catIcons={Breakfast:'<path d="M4 13h16M5 17h14M7 21h10M12 2v3M3 6l3 2M21 6l-3 2M6 13a6 6 0 1 1 12 0"/>',Dinner:'<path d="M3 19h18M5 19a7 7 0 0 1 14 0M12 12V9M12 9a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/><path d="M2 21h20"/>','Fast Food':'<path d="M3 10h18c0-4-4-7-9-7s-9 3-9 7ZM3 14h18M4 18h16l-1 3H5Z"/><path d="m9 6 .01 0m5-1 .01 0m3 3 .01 0"/>'};
const icons=new Map(),pending=new Set();let fetchQueue=[],working=0,toastTimer;
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2700)}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch{toast('Storage unavailable. Export your lists to keep a backup.')}}
function theme(){document.documentElement.dataset.theme=state.theme;document.querySelector('meta[name=theme-color]').content=state.theme==='dark'?'#14171b':'#f8f5ed';for(const t of ['dark','light']){$('#'+t+'Theme').classList.toggle('active',state.theme===t);$('#'+t+'Theme').setAttribute('aria-pressed',String(state.theme===t))}try{window.AndroidBridge?.setTheme(state.theme)}catch{}draw()}
const current=()=>state.categories[state.active];
const allEntries=()=>M.CATEGORIES.flatMap(c=>state.categories[c]);
const found=id=>allEntries().find(x=>x.id===id);
const initials=n=>n.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()).join('')||'?';
const favicon=d=>d?'https://www.google.com/s2/favicons?domain='+encodeURIComponent(d)+'&sz=128':'';
function candidates(e){return [...new Set([e.logo,favicon(e.website)].filter(Boolean))]}
function getImage(e){const key=candidates(e).join('|');if(!key)return null;if(!icons.has(key)){const rec={img:null,index:0,urls:candidates(e)};icons.set(key,rec);const load=()=>{if(rec.index>=rec.urls.length){rec.img=null;return}const img=new Image();img.referrerPolicy='no-referrer';img.onload=()=>{if(img.naturalWidth<12||img.naturalHeight<12){rec.index++;load();return}rec.img=img;draw();refreshVisibleLogo(e.id)};img.onerror=()=>{rec.index++;load()};img.src=rec.urls[rec.index]};load()}return icons.get(key).img}
function refreshVisibleLogo(id){if($('#editor').open){const el=Array.from($('#restaurantList').children).find(x=>x.dataset.id===id);const item=found(id);if(el&&item)fillLogo(el.querySelector('.mini-logo'),item)}const el=$('#resultIcon');if(el.dataset.id===id){const item=found(id);if(item)fillLogo(el,item)}}
function fillLogo(el,e){el.replaceChildren();el.textContent=initials(e.name);el.dataset.id=e.id;const img=getImage(e);if(img){const copy=document.createElement('img');copy.src=img.src;copy.alt='';el.replaceChildren(copy)}}
async function net(url){const c=new AbortController(),t=setTimeout(()=>c.abort(),8500);try{const r=await fetch(url,{signal:c.signal,credentials:'omit'});if(!r.ok)throw Error('Network');return await r.json()}finally{clearTimeout(t)}}
async function lookup(e){if(e.logoKind==='custom'||e.logoKind==='wikidata')return;try{
 const q='https://www.wikidata.org/w/api.php?origin=*&format=json&action=';
 const data=await net(q+'wbsearchentities&language=en&limit=6&search='+encodeURIComponent(e.name));
 // Only accept matching names/aliases, and prefer restaurant-related entities.
 const matches=(data.search||[]).filter(v=>[v.label,...(v.aliases||[])].some(x=>M.norm(x)===M.norm(e.name)));
 const match=matches.find(v=>/restaurant|fast.food|food|coffee|chain|diner|pizza|burger|cafe|café/i.test(v.description||''))||matches[0];
 if(!match)return;
 const entity=(await net(q+'wbgetentities&props=claims&ids='+encodeURIComponent(match.id))).entities?.[match.id];
 const claim=k=>entity?.claims?.[k]?.[0]?.mainsnak?.datavalue?.value;
 const item=found(e.id);if(!item||item.name!==e.name||item.logoKind==='custom')return;
 const logo=claim('P154'), site=claim('P856');
 if(!item.website&&typeof site==='string')item.website=M.domain(site);
 if(typeof logo==='string'){item.logo='https://commons.wikimedia.org/wiki/Special:FilePath/'+encodeURIComponent(logo.replace(/ /g,'_'))+'?width=240';item.logoKind='wikidata'}
 else if(item.website)item.logoKind='favicon';
 save();draw();refreshVisibleLogo(item.id);
 }catch{}}
function queueLookup(e){if(e.logoKind==='custom'||e.logoKind==='wikidata'||pending.has(e.id))return;pending.add(e.id);fetchQueue.push(e);pump()}
function pump(){while(working<3&&fetchQueue.length){const e=fetchQueue.shift();working++;lookup(e).finally(()=>{pending.delete(e.id);working--;pump()})}}
function resize(){const rect=canvas.getBoundingClientRect(),dpr=Math.min(3,devicePixelRatio||1);if(!rect.width)return;const size=Math.round(rect.width*dpr);if(canvas.width!==size||canvas.height!==size){canvas.width=size;canvas.height=size}draw()}
function rounded(x,y,w,h,r){ctx.beginPath();r=Math.min(r,w/2,h/2);ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()}
function linesFor(name,maxWidth){const words=name.split(' '),lines=[];let line='';for(const w of words){const next=line?line+' '+w:w;if(ctx.measureText(next).width>maxWidth&&line){lines.push(line);line=w}else line=next}if(line)lines.push(line);if(lines.length>2)lines.splice(1,lines.length-1,lines.slice(1).join(' '));return lines.map(v=>{while(ctx.measureText(v).width>maxWidth&&v.length>2)v=v.slice(0,-2)+'…';return v})}
function draw(){if(!ctx||!canvas.width)return;const s=canvas.width,r=s/2-2,n=current().length;ctx.clearRect(0,0,s,s);ctx.save();ctx.translate(s/2,s/2);if(!n){ctx.fillStyle=state.theme==='dark'?'#2b3038':'#eee9dd';ctx.beginPath();ctx.arc(0,0,r,0,M.TAU);ctx.fill();ctx.textAlign='center';ctx.fillStyle=state.theme==='dark'?'#a8aeb9':'#746c61';ctx.font='700 '+Math.round(r*.12)+'px system-ui';ctx.fillText('Add restaurants',0,-r*.34);ctx.restore();return}
 const step=M.TAU/n;
 for(let i=0;i<n;i++){const a=-Math.PI/2+i*step+rotation,b=a+step;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,a,b);ctx.closePath();ctx.fillStyle=colors[i%colors.length];ctx.fill();ctx.strokeStyle='#ffffff9e';ctx.lineWidth=Math.max(1,r*.009);ctx.stroke()}
 for(let i=0;i<n;i++){
 const e=current()[i],a=-Math.PI/2+(i+.5)*step+rotation;
 ctx.save();
 // Keep logos and labels within their own wedge, even for long restaurant names.
 ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,r,a-step/2,a+step/2);ctx.closePath();ctx.clip();ctx.rotate(a+Math.PI/2);
 const center=r*.76,avail=Math.min(r*.78,2*center*Math.sin(Math.min(step/2,Math.PI/2))*.88),logoSize=Math.min(r*.25,avail*.62),font=Math.max(r*.032,Math.min(r*.076,avail*.125));
 const firstLine=center-logoSize/2-font*.72;
 const innerLine=Math.max(r*.2,firstLine-font*1.13-font*.5);
 const labelWidth=Math.min(r*.74,2*innerLine*Math.tan(Math.min(step/2,Math.PI/3))*.88);
 if(n<=24){
 ctx.fillStyle='#fffdf7';rounded(-logoSize/2,-center-logoSize/2,logoSize,logoSize,logoSize*.2);ctx.fill();
 const img=getImage(e);if(img){const max=logoSize*.82,scale=Math.min(max/img.naturalWidth,max/img.naturalHeight),w=img.naturalWidth*scale,h=img.naturalHeight*scale;ctx.drawImage(img,-w/2,-center-h/2,w,h)}else{ctx.fillStyle='#383730';ctx.font='800 '+Math.round(logoSize*.36)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(initials(e.name),0,-center)}
 ctx.fillStyle='#292720';ctx.font='750 '+font+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';let lines=linesFor(e.name,labelWidth);lines.forEach((v,l)=>ctx.fillText(v,0,-firstLine+l*font*1.13,labelWidth));
 }else if(n<=50){ctx.fillStyle='#292720';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='800 '+Math.min(font,r*.059)+'px system-ui';ctx.fillText(initials(e.name),0,-r*.85)}ctx.restore();
 }
 ctx.strokeStyle='#ffffff65';ctx.lineWidth=Math.max(1,r*.016);ctx.beginPath();ctx.arc(0,0,r-r*.025,0,M.TAU);ctx.stroke();ctx.restore();
}
function resetResult(){const result=$('#result');result.classList.remove('is-winner');$('#resultIcon').removeAttribute('data-id');$('#resultIcon').textContent='✦';$('#resultLabel').textContent='READY TO SPIN';$('#resultName').textContent=current().length?'What sounds good?':'Add restaurants first';$('#spinHint').textContent=current().length?'Swipe the wheel to spin':'Hold the category to add restaurants'}
function updateMain(){const count=current().length;$('#categoryTitle').textContent=state.active;$('#categoryLabel').textContent='LET THE WHEEL DECIDE';$('#countLabel').textContent=count+' '+(count===1?'restaurant':'restaurants')+' on the wheel';$('#spinBtn').disabled=!count||spinning;$('#hub').disabled=!count;for(const b of $('#categories').children){b.classList.toggle('active',b.dataset.category===state.active);b.setAttribute('aria-pressed',String(b.dataset.category===state.active))}resetResult();draw();renderManage()}
function stopAnimation(){if(raf)cancelAnimationFrame(raf);raf=0;spinning=false;velocity=0;drag=null;$('#spinBtn').disabled=!current().length}
function switchCategory(c){if(c===state.active)return;stopAnimation();state.active=c;rotation=0;save();updateMain();current().forEach(queueLookup)}
function tick(){const i=M.selection(rotation,current().length);if(i===lastTick)return;lastTick=i;try{if(window.AndroidBridge)window.AndroidBridge.tick();}catch{}}
function beginSpin(v){if(!current().length)return;if(raf)cancelAnimationFrame(raf);spinning=true;velocity=v;lastFrame=performance.now();lastTick=M.selection(rotation,current().length);$('#result').classList.remove('is-winner');$('#resultLabel').textContent='SPINNING';$('#resultName').textContent='Where will we land?';$('#resultIcon').textContent='↻';$('#resultIcon').removeAttribute('data-id');$('#spinBtn').disabled=true;$('#spinHint').textContent='Let it spin…';raf=requestAnimationFrame(frame)}
function frame(t){const dt=Math.max(0,(t-lastFrame)/1000);lastFrame=t;const co=M.coast(velocity,dt);rotation=M.mod(rotation+co.advance,M.TAU);velocity=co.velocity;draw();tick();if(Math.abs(velocity)<.11){finish()}else raf=requestAnimationFrame(frame)}
function finish(){stopAnimation();const e=current()[M.selection(rotation,current().length)];if(!e)return;$('#resultLabel').textContent='TONIGHT’S PICK';$('#resultName').textContent=e.name;fillLogo($('#resultIcon'),e);$('#result').classList.add('is-winner');$('#spinHint').textContent='Swipe again for another spin';try{if(window.AndroidBridge)window.AndroidBridge.winner();else navigator.vibrate?.([25,40,35])}catch{}}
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
function openEditor(c){stopAnimation();closeDialog($('#settings'));editorCategory=c;$('#editorTitle').textContent=c;clearForm();renderEditor();openDialog($('#editor'))}
function renderEditor(){const list=$('#restaurantList');list.replaceChildren();const arr=state.categories[editorCategory]||[];$('#editorCount').textContent=arr.length+' total';if(!arr.length){const p=document.createElement('li');p.className='empty';p.textContent='No restaurants yet. Add your first one above.';list.append(p)}
 for(const e of arr){const li=document.createElement('li');li.className='restaurant';li.dataset.id=e.id;const pic=document.createElement('div');pic.className='mini-logo';fillLogo(pic,e);const name=document.createElement('span');name.className='entry-name';name.textContent=e.name;const edit=document.createElement('button');edit.className='edit';edit.textContent='✎';edit.setAttribute('aria-label','Edit '+e.name);edit.onclick=()=>{editId=e.id;$('#restaurantName').value=e.name;$('#restaurantSite').value=e.website;$('#restaurantLogo').value=e.logoKind==='custom'?e.logo:'';$('#addForm button').textContent='Save changes';$('#restaurantName').focus()};const x=document.createElement('button');x.className='remove';x.textContent='×';x.setAttribute('aria-label','Remove '+e.name);x.onclick=()=>{state.categories[editorCategory]=arr.filter(y=>y.id!==e.id);if(editId===e.id)clearForm();save();updateMain();renderEditor();toast(e.name+' removed')};li.append(pic,name,edit,x);list.append(li)}}
$('#addForm').addEventListener('submit',e=>{e.preventDefault();const n=$('#restaurantName').value.trim(),site=$('#restaurantSite').value.trim(),logo=$('#restaurantLogo').value.trim(),arr=state.categories[editorCategory];if(!n)return;if(arr.some(x=>x.id!==editId&&M.norm(x.name)===M.norm(n))){toast('That restaurant is already on this wheel.');return}if(site&&!M.domain(site)){toast('Enter a valid HTTPS website.');return}if(logo&&!M.safeUrl(logo)){toast('Logo must use a valid HTTPS image URL.');return}if(!editId&&arr.length>=200){toast('Maximum 200 restaurants per category.');return}const item=M.entry(n,site,logo);if(logo)item.logoKind='custom';if(editId){const index=arr.findIndex(x=>x.id===editId);if(index>=0)arr[index]=item;else arr.push(item)}else arr.push(item);const message=editId?'Restaurant updated':'Restaurant added';clearForm();save();updateMain();renderEditor();queueLookup(item);toast(message)});
$('#closeEditor').onclick=()=>closeDialog($('#editor'));
function renderManage(){const wrap=$('#manageButtons');wrap.replaceChildren();for(const c of M.CATEGORIES){const b=document.createElement('button');b.textContent=c;const s=document.createElement('span');s.textContent=state.categories[c].length+' restaurants  ›';b.append(s);b.onclick=()=>openEditor(c);wrap.append(b)}}
$('#settingsBtn').onclick=()=>{stopAnimation();openDialog($('#settings'))};for(const t of ['dark','light'])$('#'+t+'Theme').onclick=()=>{state.theme=t;save();theme()};
$('#exportBtn').onclick=()=>{const value=JSON.stringify(state,null,2),name='dinner-spinner-backup-'+new Date().toISOString().slice(0,10)+'.json';if(window.AndroidBridge){window.AndroidBridge.exportBackup(name,value);return}const url=URL.createObjectURL(new Blob([value],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Backup ready')};
function importText(text){try{if(typeof text!=='string'||text.length>2000000)throw Error('Backup is too large.');pendingImport=M.validate(JSON.parse(text));const count=M.CATEGORIES.reduce((n,c)=>n+pendingImport.categories[c].length,0);$('#confirmText').textContent='Replace all three restaurant lists with '+count+' restaurants from this backup? Your current lists will be overwritten.';openDialog($('#confirmDialog'))}catch(e){toast(e.message||'Invalid backup')}}
window.receiveBackup=importText;window.nativeToast=toast;
$('#importBtn').onclick=()=>{if(window.AndroidBridge)window.AndroidBridge.importBackup();else $('#backupFile').click()};
$('#backupFile').onchange=async e=>{const file=e.target.files[0];if(file)try{if(file.size>2000000)throw Error('Backup is too large.');importText(await file.text())}catch(err){toast(err.message)}e.target.value=''};
$('#cancelImport').onclick=()=>{pendingImport=null;closeDialog($('#confirmDialog'))};$('#confirmImport').onclick=()=>{if(!pendingImport)return;stopAnimation();state=pendingImport;pendingImport=null;rotation=0;save();theme();updateMain();closeDialog($('#confirmDialog'));closeDialog($('#settings'));current().forEach(queueLookup);toast('All lists imported')};
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;$('#installBtn').hidden=false});$('#installBtn').onclick=async()=>{if(installPrompt){await installPrompt.prompt();installPrompt=null;$('#installBtn').hidden=true}};
window.addEventListener('appinstalled',()=>{$('#installBtn').hidden=true});
window.addEventListener('resize',resize);new ResizeObserver(resize).observe(canvas);theme();updateMain();resize();current().forEach(queueLookup);save();
if('serviceWorker' in navigator&&!window.AndroidBridge)navigator.serviceWorker.register('./sw.js').catch(()=>{});
