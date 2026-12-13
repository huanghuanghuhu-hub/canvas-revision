'use strict';
const $=id=>document.getElementById(id), CANVAS='https://canvas.manchester.ac.uk', KEY='canvas-revision-lab.v1';
let catalog={kind:'canvas',courses:[]},selected=new Set(),cached=new Set(),savedLinks=new Set(),jobs={},busy=false,pending=[],viewerUrl,dbPromise,renderLimit=150;
const key=(c,m)=>catalog.kind+'/'+c.id+'/'+m.id;
const setStatus=s=>$('status').textContent=s;
const el=(t,txt,cl)=>{const n=document.createElement(t);if(txt)n.textContent=txt;if(cl)n.className=cl;return n;};
const button=(t,fn)=>{const b=el('button',t);b.onclick=fn;return b;};
const canSave=m=>!!m.fileId||m.kind==='reading';
const str=(v,n=180)=>typeof v==='string'?v.trim().slice(0,n):'';
const format=n=>n===null?'大小未知':n<1024?n+' B':n<1024*1024?(n/1024).toFixed(1)+' KB':(n/1024/1024).toFixed(1)+' MB';
function url(a,reading=false){try{
 const u=new URL(a);
 if(u.protocol!=='https:'||u.username||u.password)return '';
 if(u.origin===CANVAS&&u.pathname.startsWith('/courses/'))return u.origin+u.pathname+u.hash;
 return reading&&u.hostname.includes('.')?u.origin+u.pathname:'';
 }catch{return '';}}
function sanitize(p){
 if(!p||p.kind!=='canvas'||!Array.isArray(p.courses))throw Error('不支持的目录格式。');
 const seen=new Set();const courses=[];
 for(const c of p.courses.slice(0,400)){
  if(!c||!/^\d+$/.test(String(c.id))||seen.has(String(c.id))||!Array.isArray(c.items))continue;
  seen.add(String(c.id));const ids=new Set();const items=[];
  for(const m of c.items.slice(0,12000)){
   if(!m||!/^(?:[fpmq]\d+|r\d+_\d+)$/.test(m.id)||ids.has(m.id)||!str(m.title))continue;
   ids.add(m.id);
   const fileId=Number.isSafeInteger(m.fileId)&&m.fileId>0&&m.id==='f'+m.fileId?m.fileId:null;
   const reading=m.kind==='reading'&&m.id.startsWith('r'), href=url(m.url,reading);
   if(reading&&!href)continue;
   items.push({id:m.id,fileId,kind:reading?'reading':null,title:str(m.title),type:str(m.type,36),group:str(m.group),size:Number.isSafeInteger(m.size)&&m.size>=0?m.size:null,url:href});
  }
  courses.push({id:String(c.id),name:str(c.name)||'未命名课程',items});
 }
 return {kind:p.kind,courses};
}
function all(){return catalog.courses.flatMap(c=>c.items.map(m=>({c,m,k:key(c,m)})));}
function save(){try{localStorage.setItem(KEY,JSON.stringify({version:1,catalog,selected:[...selected],savedLinks:[...savedLinks]}));}catch{setStatus('设备存储空间不足。请先导出目录。');}}
function putCatalog(value,checks=[],keep=false){const current=keep?new Set(selected):new Set();catalog=sanitize(value);const ids=new Set(all().filter(x=>canSave(x.m)).map(x=>x.k));selected=new Set([...current,...(Array.isArray(checks)?checks:[])].filter(id=>ids.has(id)));syncSelect();save();render();}
function db(){
 return dbPromise??=new Promise((resolve,reject)=>{const req=indexedDB.open('canvas-revision-materials',1);
 req.onupgradeneeded=()=>req.result.createObjectStore('files');
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
async function disk(mode,run){
 const store=await db();return new Promise((resolve,reject)=>{const t=store.transaction('files',mode),r=run(t.objectStore('files'));t.oncomplete=()=>resolve(r.result);t.onabort=t.onerror=()=>reject(t.error||r.error);});
}
async function addFile(k,f){try{await disk('readwrite',s=>s.put({blob:f,name:f.name||'演示文件.txt'},k));cached.add(k);render();setStatus('已添加本地副本，可在同一浏览器离线打开。');}catch{setStatus('未能保存文件，可能是浏览器存储空间不足。');}}
async function remove(k){try{await disk('readwrite',s=>s.delete(k));cached.delete(k);render();}catch{setStatus('未能删除本地副本。');}}
async function preview(k){
 try{
  const f=await disk('readonly',s=>s.get(k));if(!f?.blob)throw Error();
  $('viewTitle').textContent=f.name;const box=$('viewBody');box.replaceChildren();
  if(viewerUrl)URL.revokeObjectURL(viewerUrl);
  viewerUrl=URL.createObjectURL(f.blob);
  const a=el('a','在浏览器打开或保存');a.href=viewerUrl;a.target='_blank';a.rel='noopener';a.download=f.name;
  if(f.blob.type==='application/pdf'||/\.pdf$/i.test(f.name)){
   const pdf=f.blob.type==='application/pdf'?f.blob:f.blob.slice(0,f.blob.size,'application/pdf');
   if(pdf!==f.blob){URL.revokeObjectURL(viewerUrl);viewerUrl=URL.createObjectURL(pdf);a.href=viewerUrl;}
   const direct=el('a','在新标签打开 PDF','button');direct.href=viewerUrl;direct.target='_blank';direct.rel='noopener';
   const frame=el('iframe');frame.title='本地 PDF';frame.src=viewerUrl;box.append(direct,frame);
  } else if(f.blob.type==='text/plain'||/\.txt$/i.test(f.name)){
   box.append(el('pre',await f.blob.slice(0,100000).text()));
  }
  box.append(a);$('viewer').showModal();
 }catch{setStatus('该本地副本无法打开。请重新添加文件。');}
}
function syncSelect(){renderLimit=150;const s=$('course');s.replaceChildren(new Option('所有课程',''),...catalog.courses.map(c=>new Option(c.name,c.id)));}
function visible(){
 const q=$('search').value.trim().toLowerCase(),id=$('course').value;
 return all().filter(({c,m})=>(!id||id===c.id)&&(!$('only').checked||canSave(m))&&(!q||(m.title+' '+m.group+' '+c.name).toLowerCase().includes(q)));
}
function updateNext(){
 const n=selected.size,b=$('planSelected');
 b.disabled=busy||!n;b.textContent=n?'下一步：选时间 · 已选 '+n+' 项':'下一步：选时间';
 const tag=$('stats'), m=visible().length;
 tag.textContent=m+' 项资料 · 已选 '+n;
 $('confirm').disabled=busy||!n;
}
function setStepBack(label, action){
 const button=$('stepBack');$('backBar').hidden=!label;
 button.textContent=label||'';button.onclick=action||null;
}
function focusStep(id){
 window.scrollTo(0,0);$(id).focus({preventScroll:true});
}
function connections(showList){
 $('flowLogin').hidden=showList;
 $('catalogue').hidden=!showList;
 $('resumeMaterials').hidden=showList||!catalog.courses.some(c=>c.items.some(canSave));
 if(!$('canvasTools').hidden){
  if(showList)setStepBack('返回登录',()=>{connections(false);setStatus('');focusStep('loginTitle');});
  else setStepBack();
 }
 for(const [id,selected] of [['stepLogin',!showList],['stepSelect',showList]]){
   if(selected)$(id).setAttribute('aria-current','step');else $(id).removeAttribute('aria-current');
 }
}
function showCanvasFlow(){
 $('canvasTools').hidden=false;$('planner').hidden=true;
 $('backToPlan').hidden=!document.body.dataset.planReady;
 connections(catalog.kind==='canvas'&&catalog.courses.some(c=>c.items.some(canSave)));
}
function render(){
 const rows=visible(), list=$('list');list.replaceChildren();
 updateNext();
 $('confirm').disabled=busy||selected.size===0;$('sync').disabled=busy;$('import').disabled=busy;$('clear').disabled=busy;$('select').disabled=busy;
 if(!rows.length){list.append(el('p',catalog.courses.length?'没有匹配的资料。':'登录 Canvas 后读取资料。','sub'));return;}
 let lastCourse, bucket;
 for(const {c,m,k} of rows.slice(0,renderLimit)){
  if(lastCourse!==c.id){
   bucket=el('section',null,'course-group');const title=el('h3',c.name,'course-title');bucket.append(title);list.append(bucket);lastCourse=c.id;
  }
  const item=el('article',null,'entry'), label=el('label'), headline=el('strong',m.title);
  if(canSave(m)){const check=el('input');check.type='checkbox';check.checked=selected.has(k);check.disabled=busy;
   check.onchange=()=>{if(check.checked)selected.add(k);else selected.delete(k);save();updateNext();};label.append(check);}
  label.append(headline);
  const meta=[c.name,m.group,m.type,m.fileId?format(m.size):m.kind==='reading'?(savedLinks.has(k)?'已收藏 · 打开原链接':'可收藏 · 不下载正文'):'仅入口',jobs[k],cached.has(k)?'有离线副本':''].filter(Boolean).join(' · ');
  const actions=el('div',null,'actions');if(m.url){const a=el('a','打开');a.href=m.url;a.target='_blank';a.rel='noopener noreferrer';actions.append(a);}
  if(cached.has(k)){actions.append(button('本地副本',()=>preview(k)));}
  else if(canSave(m)){const input=el('input');input.type='file';input.hidden=true;input.onchange=()=>{if(input.files[0])void addFile(k,input.files[0]);};const detail=el('details',null,'entryMore');detail.append(el('summary','更多'),button('加入本地文件',()=>input.click()),input);actions.append(detail);}

  item.append(label,el('div',meta,'sub'),actions);bucket.append(item);
 }
 if(rows.length>renderLimit)list.append(button('显示更多（还有 '+(rows.length-renderLimit)+' 项）',()=>{renderLimit+=150;render();}));
}
function rpc(msg){return new Promise((resolve,reject)=>{
 if(!window.chrome?.runtime?.sendMessage)return reject(Error('未连接桌面连接器。手机或 iPad 可导入目录。电脑请先安装随附的 Chrome / Edge 连接器。'));
 try{chrome.runtime.sendMessage(BRIDGE_ID,msg,r=>{
  if(chrome.runtime.lastError)return reject(Error('找不到桌面连接器。电脑请先安装连接器，然后刷新本页。'));
  if(!r?.ok)return reject(Error(r?.error||'连接未完成。'));
  resolve(r);
 });}catch(e){reject(e);}
});}
function downloadBlob(content,name,type){const u=URL.createObjectURL(new Blob([content],{type})),a=el('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);}
async function syncCanvas(token){
 if(busy)return;
 busy=true;render();setStatus('正在读取目录并补查教学页附件，可能需要一两分钟。不会下载课件。');
 try{
  const r=await rpc(token?{cmd:'toolbarScan',token}:{cmd:'scan'});
  $('only').checked=r.courses.some(c=>c.items.some(canSave));$('search').value='';
  putCatalog({kind:'canvas',courses:r.courses},[],true);
  const rows=all(), count=rows.filter(x=>x.m.fileId).length, reads=rows.filter(x=>x.m.kind==='reading').length;
  setStatus('已读取 '+catalog.courses.length+' 门课，发现 '+count+' 个文件、'+reads+' 条阅读链接（共 '+rows.length+' 项）。'+(!count&&!reads?' 暂无可选文件，下面显示课程原入口。':'')+(r.version?' 插件 '+r.version+'。':'')+(r.warnings?.length?' '+r.warnings.length+' 项栏目或页面未完整读取。':''));
  const limited=$('catalogueNote');limited.hidden=!r.warnings?.length;limited.textContent=limited.hidden?'':'部分 Canvas 栏目未读取，可回课程页核对。';
  connections(count+reads>0);
  if(count+reads>0){const h=$('catalogue').querySelector('h2');h.setAttribute('tabindex','-1');h.focus({preventScroll:true});}
 }catch(e){setStatus(e.message);connections(false);if(/连接器|扩展/.test(e.message))$('flowAdvanced').open=true;}
 finally{busy=false;render();}
}
$('sync').onclick=()=>{returnFromLogin=false;void syncCanvas();};
function filterChanged(){renderLimit=150;render();}
$('course').onchange=filterChanged;$('search').oninput=filterChanged;$('only').onchange=filterChanged;
$('select').onclick=()=>{for(const {m,k} of visible().slice(0,renderLimit))if(canSave(m))selected.add(k);save();render();};
$('clear').onclick=()=>{selected.clear();save();render();};
$('confirm').onclick=()=>{
 pending=all().filter(x=>selected.has(x.k)&&canSave(x.m));
 if(pending.length>100){setStatus('每批最多 100 份。请减少勾选数量后再确认。');return;}
 const files=pending.filter(x=>x.m.fileId), bytes=files.reduce((s,x)=>s+(x.m.size??0),0), unknown=files.filter(x=>x.m.size===null).length;
 $('summary').textContent=files.length+' 份文件 · '+(pending.length-files.length)+' 条阅读链接'+(bytes?' · 已知大小 '+format(bytes):'')+(unknown?' · '+unknown+' 份大小未知':'')+'。';
 $('selection').replaceChildren(...pending.map(x=>el('li',x.c.name+' · '+x.m.title+(x.m.kind==='reading'?'（只收藏链接）':''))));$('review').showModal();
};
$('cancel').onclick=()=>$('review').close();
$('download').onclick=async()=>{
 $('review').close();busy=true;render();
 try{
  const picked=pending.filter(x=>x.m.kind==='reading'), fileRows=pending.filter(x=>x.m.fileId);
  for(const x of picked)savedLinks.add(x.k);
  save();
  if(!fileRows.length){setStatus('已收藏 '+picked.length+' 条阅读链接；没有下载文件。');return;}
  const r=await rpc({cmd:'download',ids:fileRows.map(x=>x.m.fileId)});
  const active=new Map();
  for(const x of fileRows){const d=r.results.find(z=>z.id===x.m.fileId);if(!d||d.error){jobs[x.k]='下载未开始：'+(d?.error||'未知错误');}else{jobs[x.k]='下载队列中';active.set(d.downloadId,x.k);}}
  setStatus('浏览器接受了 '+active.size+' 个下载请求。文件默认保存在下载目录的 Canvas复习 文件夹。');render();
  for(let i=0;i<12&&active.size;i++){
   await new Promise(r=>setTimeout(r,1200));
   const state=await rpc({cmd:'progress',jobs:[...active.keys()]});
   for(const d of state.results){const k=active.get(d.id);if(d.state==='complete'){jobs[k]='已下载';active.delete(d.id);}else if(d.state==='interrupted'){jobs[k]='下载中断：'+(d.error||'请检查 Canvas 登录');active.delete(d.id);}}
   render();
  }
  if(active.size)setStatus('部分文件仍在下载。请在浏览器的下载列表查看最终状态。');
 }catch(e){setStatus(e.message);}
 finally{busy=false;render();}
};
$('export').onclick=()=>downloadBlob(JSON.stringify({version:1,catalog,selected:[...selected],savedLinks:[...savedLinks]}),'canvas-revision-catalog.json','application/json');
$('import').onclick=()=>$('importFile').click();
$('importFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 try{if(f.size>15*1024*1024)throw Error('目录太大。');const v=JSON.parse(await f.text());if(v.version!==1)throw Error('请选择本站导出的目录 JSON。');if(Array.isArray(v.savedLinks))for(const k of v.savedLinks)if(typeof k==='string'&&/^canvas\/\d+\/r\d+_\d+$/.test(k))savedLinks.add(k);if(v.catalog?.kind!=='canvas')throw Error('请导入真实 Canvas 目录。');putCatalog(v.catalog,v.selected);showCanvasFlow();setStatus('已导入目录。');}catch(err){setStatus('导入失败：'+err.message);}finally{e.target.value='';}
};
$('closeViewer').onclick=()=>$('viewer').close();
$('viewer').onclose=()=>{if(viewerUrl)URL.revokeObjectURL(viewerUrl);viewerUrl=null;$('viewBody').replaceChildren();};
try{const v=JSON.parse(localStorage.getItem(KEY)||'null');if(v?.version===1&&v.catalog?.kind==='canvas'){if(Array.isArray(v.savedLinks))for(const k of v.savedLinks)if(typeof k==='string'&&/^canvas\/\d+\/r\d+_\d+$/.test(k))savedLinks.add(k);putCatalog(v.catalog,v.selected);setStatus('已从当前浏览器恢复目录。');}}catch{}
syncSelect();render();
disk('readonly',s=>s.getAllKeys()).then(list=>{cached=new Set(list);render();}).catch(()=>{});
let returnFromLogin=false,departed=false;
$('canvasLogin').onclick=()=>{
 returnFromLogin=true;departed=false;setStatus('登录后切回这个标签页。也可以点「已登录，读取资料」。');
};
window.addEventListener('blur',()=>{if(returnFromLogin)departed=true;});
function resumeAfterLogin(){
 if(!returnFromLogin||!departed||document.visibilityState==='hidden'||busy)return;
 returnFromLogin=false;void syncCanvas();
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){if(returnFromLogin)departed=true;}else resumeAfterLogin();
});
window.addEventListener('focus',resumeAfterLogin);
$('resumeMaterials').onclick=()=>{connections(true);focusStep('catalogueTitle');};
document.addEventListener('lab:backToMaterials',()=>{showCanvasFlow();focusStep($('catalogue').hidden?'loginTitle':'catalogueTitle');});
$('openCanvasTools').addEventListener('click',showCanvasFlow);
$('backToPlan').onclick=()=>document.dispatchEvent(new Event('lab:showPlan'));
$('flowLocal').onclick=()=>document.dispatchEvent(new Event('lab:showLocal'));
$('planSelected').onclick=()=>{
 const choices=all().filter(x=>selected.has(x.k)&&canSave(x.m));
 if(choices.length)document.dispatchEvent(new CustomEvent('lab:planSelection',{detail:choices}));
};
const start=location.hash.match(/^#scan=([a-f0-9-]{36})$/i);
if(start){
 document.body.dataset.canvasAction='scan';showCanvasFlow();connections(false);
 history.replaceState(null,'',location.pathname+location.search);void syncCanvas(start[1]);
}else{
 if(location.hash==='#catalogue')document.body.dataset.canvasAction='show';
 showCanvasFlow();
}
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
