(function(root,factory){const m=factory();if(typeof module==='object'&&module.exports)module.exports=m;else root.SpinnerModel=m;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const TAU=Math.PI*2, CATEGORIES=['Breakfast','Dinner','Fast Food'];
const initial={Breakfast:['IHOP','Denny’s','Starbucks','The Habit Burger Grill','Panera Bread'],Dinner:['Olive Garden','Chili’s','BJ’s Restaurant & Brewhouse','The Cheesecake Factory','Texas Roadhouse','Outback Steakhouse'], 'Fast Food':['In-N-Out Burger','McDonald’s','Taco Bell','Wendy’s','Chick-fil-A','Panda Express','Jack in the Box','Carl’s Jr.']};
const domainMap={'ihop':'ihop.com','dennys':'dennys.com','starbucks':'starbucks.com','thehabitburgergrill':'habitburger.com','habitburgergrill':'habitburger.com','panerabread':'panerabread.com','olivegarden':'olivegarden.com','chilis':'chilis.com','bjsrestaurantbrewhouse':'bjsrestaurants.com','thecheesecakefactory':'thecheesecakefactory.com','texasroadhouse':'texasroadhouse.com','outbacksteakhouse':'outback.com','innoutburger':'in-n-out.com','innout':'in-n-out.com','mcdonalds':'mcdonalds.com','tacobell':'tacobell.com','wendys':'wendys.com','chickfila':'chick-fil-a.com','pandaexpress':'pandaexpress.com','jackinthebox':'jackinthebox.com','carlsjr':'carlsjr.com','chipotle':'chipotle.com','subway':'subway.com','kfc':'kfc.com','burgerking':'bk.com','raisingcanes':'raisingcanes.com','popeyes':'popeyes.com','del taco':'deltaco.com','deltaco':'deltaco.com','fiveguys':'fiveguys.com','dunkin':'dunkindonuts.com','applebees':'applebees.com','shakeshack':'shakeshack.com','sonic':'sonicdrivein.com','dominos':'dominos.com','pizza hut':'pizzahut.com','pizzahut':'pizzahut.com','wingstop':'wingstop.com','cava':'cava.com','whataburger':'whataburger.com'};
const norm=s=>String(s).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
const id=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const safeUrl=(s)=>{try{const u=new URL(s);return u.protocol==='https:'?u.href:''}catch{return ''}};
function safeUpload(s){return typeof s==='string'&&s.length<=360000&&/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(s)?s:''}
function domain(s){if(!s)return '';try{const u=new URL(s.includes('://')?s:'https://'+s);return u.protocol==='https:'&&u.hostname.includes('.')&& !u.username&&!u.password?u.hostname.replace(/^www\./,''):''}catch{return ''}}
function entry(name,website='',logo=''){name=String(name).trim().slice(0,100);return {id:id(),name,website:domain(website)||domainMap[norm(name)]||'',logo:safeUrl(logo)}}
const validId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(v);
const OUTCOMES=['pending','ate','skipped'];
const nameKey=s=>norm(s)||String(s).trim().toLowerCase();
function defaults(){return {version:2,theme:'dark',active:'Dinner',appearance:{showNames:true,fullArt:false},history:[],categories:Object.fromEntries(CATEGORIES.map(c=>[c,initial[c].map(n=>entry(n))]))}}
function validate(raw){
 if(!raw||typeof raw!=='object'||!raw.categories||typeof raw.categories!=='object')throw Error('Not a Dinner Spinner backup.');
 if(![1,2].includes(raw.version))throw Error('Unsupported backup version.');
 const cats={},ids=new Set();
 for(const c of CATEGORIES){const arr=raw.categories[c];if(!Array.isArray(arr)||arr.length>200)throw Error('Invalid '+c+' list (maximum 200 restaurants).');const seen=new Set();cats[c]=[];
  for(const x of arr){const n=typeof x==='string'?x:x?.name;if(typeof n!=='string'||!n.trim()||n.length>100)throw Error('Invalid restaurant name.');const k=nameKey(n);if(seen.has(k))continue;seen.add(k);
   const e=entry(n,typeof x==='object'&&typeof x.website==='string'?x.website:'',typeof x==='object'&&typeof x.logo==='string'?x.logo:'');
   if(validId(x?.id)&&!ids.has(x.id))e.id=x.id;ids.add(e.id);
   if(['custom','wikidata','commons','favicon','upload','none'].includes(x?.logoKind))e.logoKind=x.logoKind;
   if(e.logoKind==='upload')e.logo=safeUpload(x.logo);
   if(e.logoKind==='none')e.logo='';
   if(x?.logoLocked===true||['upload','none'].includes(e.logoKind))e.logoLocked=true;
   if(typeof x?.logoCheckedAt==='number'&&Number.isFinite(x.logoCheckedAt)&&x.logoCheckedAt>0)e.logoCheckedAt=x.logoCheckedAt;
   // Migrate older Commons thumbnail URLs to a larger source without discarding lists.
   if(e.logoKind==='wikidata'||e.logoKind==='commons')e.logo=upgradeLogo(e.logo);
   cats[c].push(e);
  }
 }
 const history=[],historyIds=new Set();
 if(raw.version===2&&raw.history!==undefined){
  if(!Array.isArray(raw.history))throw Error('Invalid spin history.');
  for(const h of raw.history){
   if(!h||!CATEGORIES.includes(h.category)||typeof h.name!=='string'||!h.name.trim()||h.name.length>100||!OUTCOMES.includes(h.outcome)||typeof h.at!=='string'||!Number.isFinite(Date.parse(h.at)))throw Error('Invalid history entry.');
   const eventId=validId(h.id)?h.id:id();if(historyIds.has(eventId))continue;historyIds.add(eventId);
   history.push({id:eventId,restaurantId:validId(h.restaurantId)?h.restaurantId:'',name:h.name.trim(),category:h.category,at:new Date(h.at).toISOString(),outcome:h.outcome});
  }
 }
 return {version:2,theme:raw.theme==='light'?'light':'dark',active:CATEGORIES.includes(raw.active)?raw.active:'Dinner',appearance:{showNames:raw.appearance?.showNames!==false,fullArt:raw.appearance?.fullArt===true},history,categories:cats}
}
function upgradeLogo(url){try{const u=new URL(url);if(u.hostname==='commons.wikimedia.org'&&u.pathname.startsWith('/wiki/Special:FilePath/'))u.searchParams.set('width','1200');return u.href}catch{return ''}}
function genuineSwipe(speed,travel){return Number.isFinite(speed)&&Number.isFinite(travel)&&Math.abs(speed)>=2.8&&travel>=.16}
function clearHistory(state,eventId=null){const count=state.history.length;state.history=eventId===null?[]:state.history.filter(e=>e.id!==eventId);return count-state.history.length}
function recordSpin(state,restaurant,now=new Date()){if(!restaurant||!CATEGORIES.includes(state.active))return null;const event={id:id(),restaurantId:restaurant.id,name:restaurant.name,category:state.active,at:now.toISOString(),outcome:'pending'};state.history.push(event);return event}
function setOutcome(state,eventId,outcome){if(!OUTCOMES.includes(outcome))return false;const event=state.history.find(x=>x.id===eventId);if(!event)return false;event.outcome=outcome;return true}
function stats(state,category='all',since=null){
 const rows=new Map(),totals={spins:0,ate:0,skipped:0,pending:0};const events=state.history.filter(e=>(category==='all'||e.category===category)&&(!since||Date.parse(e.at)>=since));
 // Group across categories by the current name (if the entry still exists). Old names remain in history.
 for(const c of CATEGORIES){if(category!=='all'&&category!==c)continue;for(const e of state.categories[c]){const k=nameKey(e.name);if(!rows.has(k))rows.set(k,{name:e.name,spins:0,ate:0,skipped:0,pending:0})}}
 for(const h of events){const active=state.categories[h.category]?.find(e=>e.id===h.restaurantId);const name=active?.name||h.name,k=nameKey(name);if(!rows.has(k))rows.set(k,{name,spins:0,ate:0,skipped:0,pending:0});const row=rows.get(k);row.spins++;row[h.outcome]++;totals.spins++;totals[h.outcome]++}
 return {totals,rows:[...rows.values()].sort((a,b)=>b.spins-a.spins||a.name.localeCompare(b.name)),events:events.slice().sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))}
}
function wedgeWidth(r,angle,radial){if(radial<=0||radial>=r)return 0;const side=angle>=Math.PI?r:radial*Math.tan(angle/2);return 2*Math.min(side,Math.sqrt(Math.max(0,r*r-radial*radial)))}
function fitLabel(text,options,measure){
 const {r,angle,outer,inner,maxFont,maxLines=5}=options;
 const chars=Array.from(String(text).trim());if(!chars.length||outer<=inner)return {font:0,lines:[]};
 function tryFont(font,splitWords){
  const step=font*1.13,lines=[];let at=0;
  for(let i=0;i<maxLines&&at<chars.length;i++){
   const radial=outer-font*.55-i*step;
   if(radial-font*.55<inner)return null;
   const width=Math.min(wedgeWidth(r,angle,radial-font*.55),wedgeWidth(r,angle,radial+font*.55))*.88;
   let end=at,lastSpace=-1;
   while(end<chars.length&&measure(chars.slice(at,end+1).join(''),font)<=width){if(/\s/.test(chars[end]))lastSpace=end;end++}
   if(end===at)return null;
   if(end<chars.length&&!/\s/.test(chars[end])){if(lastSpace>at)end=lastSpace;else if(!splitWords)return null}
   const value=chars.slice(at,end).join('').trim();
   if(value)lines.push({text:value,radial,width});
   at=end;while(at<chars.length&&/\s/.test(chars[at]))at++;
  }
  return at===chars.length?{font,lines}:null;
 }
 function search(splitWords){
  let low=.1,high=Math.max(.1,maxFont),best=tryFont(low,splitWords)||{font:0,lines:[]};for(let i=0;i<15;i++){const font=(low+high)/2,result=tryFont(font,splitWords);if(result){best=result;low=font}else high=font}return best;
 }
 const whole=search(false);if(whole.font>=r*.038)return whole;
 const broken=search(true);return broken.font>whole.font*1.4?broken:whole;
}
const mod=(a,m)=>((a%m)+m)%m;
const deltaAngle=(a,b)=>mod(a-b+Math.PI,TAU)-Math.PI;
function selection(rotation,n){return n?Math.min(n-1,Math.floor(mod(-rotation,TAU)/(TAU/n))):-1}
function coast(v,dt){const friction=0.76,decay=Math.exp(-friction*dt);return {advance:v*(1-decay)/friction,velocity:v*decay}}
function velocity(samples,at){if(samples.length<2)return 0;let a=samples.find(s=>s.t>=at-130)||samples[0],b=samples[samples.length-1];if(at-b.t>140||b.t===a.t)return 0;return Math.max(-45,Math.min(45,(b.r-a.r)/((b.t-a.t)/1000)))}
return {TAU,CATEGORIES,OUTCOMES,defaults,validate,entry,norm,domain,safeUrl,safeUpload,upgradeLogo,genuineSwipe,clearHistory,recordSpin,setOutcome,stats,wedgeWidth,fitLabel,deltaAngle,selection,coast,velocity,mod}
});
