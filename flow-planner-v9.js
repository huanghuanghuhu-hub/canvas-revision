'use strict';
(()=>{
 const q=id=>document.getElementById(id), k='canvas-revision-plan.v1';
 const node=(t,s='',cl='')=>{const e=document.createElement(t);e.textContent=s;if(cl)e.className=cl;return e;};
 const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
 const focal=()=>catalog.courses.find(c=>c.id===q('planCourse').value)||catalog.courses.find(c=>c.id===q('course').value)||catalog.courses.find(c=>/COMP64301/i.test(c.name))||null;
 const url=u=>{try{const v=new URL(u);return v.protocol==='https:'&&!v.username&&!v.password?v.href:'';}catch{return '';}};
 let model={cv:false,rows:[],source:'',done:[],plan:null},files=new Map();
 let view='today',editing=false,showImport=false,lastDone=null,exams={};
 function rememberSingleExam(){
  if(model.courses?.length===1)exams[model.courses[0].id]=q('planExam').value;
 }
 const getConfig=()=>({start:q('planStart').value,exam:q('planExam').value,daily:Number(q('planMinutes').value),rest:q('planRest').value,exams});
 function setConfig(c){q('planStart').value=c?.start||today();q('planExam').value=c?.exam||'';q('planMinutes').value=String(c?.daily||200);q('planRest').value=c?.rest||'';exams=c?.exams&&typeof c.exams==='object'?{...c.exams}:{};}
 function store(){
  try{localStorage.setItem(k,JSON.stringify({model,config:getConfig()}));}
  catch{q('planSource').textContent='浏览器没能保存计划。可以用「导出计划」备份。';}
 }
 function browserOpen(f){
  const p=URL.createObjectURL(f),a=document.createElement('a');
  a.href=p;
  if(/\.(pdf|txt|md)$/i.test(f.name)){a.target='_blank';a.rel='noopener noreferrer';}
  else a.download=f.name;
  a.click();setTimeout(()=>URL.revokeObjectURL(p),120000);
 }
 function renderGroups(){
  const gs=new Map();for(const r of model.rows){if(!gs.has(r.group))gs.set(r.group,[]);gs.get(r.group).push(r);}
  q('planGroups').replaceChildren();
  for(const [name,rows] of gs){
   const block=node('details','','planGroup'),summary=node('summary');
   const update=()=>summary.textContent=name+' · 已选 '+rows.filter(x=>x.enabled&&!x.duplicate).length+' / '+rows.length;
   update();block.append(summary);
   for(const r of rows){
    const row=node('div','','planItem'),c=node('input'),time=node('input');
    c.type='checkbox';c.checked=r.enabled;c.disabled=r.duplicate||r.type==='跳过';c.setAttribute('aria-label','安排 '+r.name);
    time.type='number';time.min=15;time.max=180;time.step=5;time.value=r.minutes;time.setAttribute('aria-label',r.name+' 的预计分钟数');time.disabled=c.disabled;
    c.onchange=()=>{r.enabled=c.checked;update();renderCoverage();store();};
    time.onchange=()=>{const val=Math.round((Number(time.value)||30)/5)*5;r.minutes=Math.max(15,Math.min(180,val));time.value=r.minutes;store();};
    const desc=node('div');desc.append(node('strong',r.name),node('div',r.duplicate?'同名不同格式：优先排 PDF，原件保留':r.type+' · 预计分钟可调整','sub'));
    row.append(c,desc,time);block.append(row);
   }
   q('planGroups').append(block);
  }
 }
 function renderCoverage(){
  if(!model.rows.length){q('planCoverage').textContent='';return;}
  const total=model.rows.length, included=model.rows.filter(x=>x.enabled&&!x.duplicate).length;
  const pending=model.rows.filter(x=>x.type==='待确认').length,dup=model.rows.filter(x=>x.duplicate).length;
  const other=model.rows.filter(x=>!x.enabled&&!x.duplicate&&x.type!=='待确认').length;
  let str=total+' 份资料 · 默认排入 '+included+' 份 · '+dup+' 份重复版本 · '+pending+' 份待确认 · '+other+' 份未选（如选读或实验）。';
  if(model.cv&&!model.rows.some(r=>r.group==='图像处理自学'))str+=' 没有匹配到图像处理自学课件，请回 Canvas 核对，不能用当前文件夹判断已覆盖考试范围。';
  q('planCoverage').textContent=str;
 }
 function adopt(input,course,fm){
  const res=PlanEngine.classify(input,course);if(!res.rows.length){q('planSource').textContent='没有识别到常见复习资料，请选课程文件夹或多选文件。';q('planSource').hidden=false;return;}
  const prior=new Map(model.rows.map(r=>[r.id,r]));const keep=new Set(model.done);
  const same=model.rows.length===res.rows.length&&res.rows.every(r=>prior.has(r.id));const remembered=same?model.plan:null;
  model={cv:res.cv,rows:res.rows,source:course?.name||(res.cv?'COMP64301 · 计算机视觉':'已选的本地资料'),done:res.rows.filter(r=>keep.has(r.id)).map(r=>r.id),plan:remembered};
  for(const r of model.rows){
   const a=prior.get(r.id);
   if(a&&!r.duplicate){r.minutes=a.minutes;r.enabled=a.enabled;}
  }
  files=fm;view='today';editing=!remembered;showImport=false;lastDone=null;enterPlanner(); if(res.cv&&!q('planExam').value)q('planExam').value='2027-01-14';
  q('planSource').textContent=model.source+' · '+model.rows.length+' 份资料已整理';
  renderExamInputs();renderGroups();renderCoverage();renderPlan();generateQuietly();store();
 }
 function loadFiles(input){
  const entries=[...input.files];if(!entries.length)return;
  const source=entries[0]?.webkitRelativePath?.split('/')[0]||'';
  const inferred=catalog.courses.find(c=>c.name&&source&&source.toLowerCase().startsWith(c.name.slice(0,9).toLowerCase()));
  const isCv=/COMP\s*64301|Cognitive Robotics and Computer Vision/i.test(source)||entries.some(f=>/COMP\s*64301/i.test(f.name));
  const c=inferred||(isCv?catalog.courses.find(c=>/COMP64301/i.test(c.name)):null);
  adopt(entries,c||((isCv)?{id:'87704',name:'COMP64301 · 计算机视觉',items:[]}:null),new Map(entries.map(f=>[f.name.toLowerCase(),f])));
  input.value='';
 }
 q('pickPlanFolder').onclick=()=>q('planFolder').click();
 q('pickPlanFiles').onclick=()=>q('planFiles').click();
 q('planFolder').onchange=e=>loadFiles(e.target);
 q('planFiles').onchange=e=>loadFiles(e.target);
 q('planUseCatalog').onclick=()=>{
   const choices=catalog.courses.filter(c=>c.items.some(m=>m.fileId||m.kind==='reading'));
   if(!choices.length){q('planSource').textContent='还没有可用的 Canvas 文件目录。先点「读取我的 Canvas」，或直接选下载文件夹。';q('planSource').hidden=false;return;}
   const sel=q('planCourse'),prev=sel.value;
   if(sel.hidden){sel.replaceChildren(...choices.map(c=>new Option(c.name,c.id)));sel.hidden=false;const target=choices.find(c=>c.id===(q('course').value||prev))||choices.find(c=>/COMP64301/i.test(c.name))||choices[0];sel.value=target.id;}
   importCourse();
 };
 function importCourse(){
   const c=focal();if(c)adopt(c.items.filter(m=>m.fileId||m.kind==='reading').map(m=>({name:m.title,remote:true,size:m.size,meta:m})),c,new Map());
 }
 q('planCourse').onchange=importCourse;
 const knownDates={COMP64301:'2027-01-14',COMP64401:'2027-01-18',COMP67101:'2027-01-25',COMP64501:'2027-01-26'};
 function enterPlanner(){
  q('canvasTools').hidden=true;q('planner').hidden=false;
  document.body.dataset.planReady=model.plan?'yes':'';
 }
 function renderExamInputs(){
  const courses=model.courses||[], multi=courses.length>1;
  q('planExam').closest('label').hidden=multi;
  q('examRows').replaceChildren();
  if(!multi)return;
  for(const c of courses){
   const lab=node('label'), field=node('input');field.type='date';field.value=exams[c.id]||'';
   lab.append(node('span',c.name+' · 考试日期'),field);
   field.onchange=()=>{exams[c.id]=field.value;generateQuietly();};
   q('examRows').append(lab);
  }
 }
 function syncWizard(){
  const planning=!!model.plan&&!editing, has=model.rows.length>0;
  q('planBoard').hidden=!planning;
  q('planSetup').hidden=planning;
  q('planImportStep').hidden=has&&!showImport;
  q('planOptions').hidden=!has||showImport;
  q('planCoverage').hidden=!has||showImport;
  q('planSource').hidden=!has;
  q('showPlan').disabled=!model.plan;
  document.body.dataset.planReady=model.plan?'yes':'';
  if(!q('planner').hidden){
   if(planning)setStepBack('返回选时间',editTiming);
   else if(has&&!showImport)setStepBack('返回选资料',backFromTiming);
   else setStepBack('返回 Canvas',backToCanvas);
  }
 }
 function backToCanvas(){
  store();
  document.dispatchEvent(new Event('lab:backToMaterials'));
 }
 function backFromTiming(){
  rememberSingleExam();
  if(model.courses?.length){backToCanvas();return;}
  store();showImport=true;syncWizard();focusStep('pickPlanFolder');
 }
 function editTiming(){
  editing=true;showImport=false;q('planOutcome').hidden=true;
  q('autoPlanNote').textContent='修改时间会自动重排未完成的事项。';
  renderPlan();focusStep('timeTitle');
 }
 function visibleBoard(){
  if(!model.plan)return;
  enterPlanner();editing=false;showImport=false;view='today';lastDone=null;renderPlan();
  q('planListTitle').setAttribute('tabindex','-1');q('planListTitle').focus({preventScroll:true});
 }
 q('showPlan').onclick=visibleBoard;
 q('homeChecklist').addEventListener('click',e=>{if(model.plan){e.preventDefault();visibleBoard();}});
 document.addEventListener('lab:showPlan',visibleBoard);
 document.addEventListener('lab:showLocal',()=>{enterPlanner();editing=true;showImport=true;renderPlan();q('pickPlanFolder').focus();});
 document.addEventListener('lab:planSelection',e=>{
   const chosen=e.detail||[], courseMap=new Map(), prev=new Map(model.rows.map(r=>[r.id,r])), done=new Set(model.done);
   for(const {c,m} of chosen){if(!courseMap.has(c.id))courseMap.set(c.id,{id:c.id,name:c.name,items:[]});courseMap.get(c.id).items.push(m);}
   const courses=[...courseMap.values()];
   const rows=courses.flatMap(c=>PlanEngine.classify(c.items.map(m=>({name:m.title,size:m.size,remote:true,meta:m})),c).rows.map(r=>{
    const old=prev.get(r.id);return {...r,courseId:c.id,enabled:!r.duplicate&&r.type!=='跳过',minutes:old?.minutes||r.minutes};
   }));
   if(!rows.length)return;
   rememberSingleExam();
   for(const c of courses){const code=c.name.match(/COMP\s*\d{5}/i)?.[0]?.replace(/\s/g,'').toUpperCase();if(knownDates[code]&&!Object.hasOwn(exams,c.id))exams[c.id]=knownDates[code];}
   if(courses.length===1)q('planExam').value=exams[courses[0].id]??(model.courses?.length? '':q('planExam').value);
   const cv=courses.length===1&&/COMP64301/i.test(courses[0].name);
   model={cv,courses:courses.map(({id,name})=>({id,name})),rows,source:courses.length===1?courses[0].name:courses.length+' 门课程',done:rows.filter(r=>done.has(r.id)).map(r=>r.id),plan:null};
   files=new Map();editing=true;showImport=false;view='today';lastDone=null;enterPlanner();
   q('planSource').textContent=model.source+' · 已选 '+rows.length+' 项';
   renderExamInputs();renderGroups();renderCoverage();renderPlan();generateQuietly();q('planStart').focus({preventScroll:true});
 });
 const isDone=r=>model.done.includes(r.id);
 const labels={today:'今天',all:'全部待办',done:'已完成'};
 function taskLine(r,t,date){
  const completed=isDone(r),line=node('div','','remTask'+(completed?' remDone':''));
  const label=node('label'),ck=node('input'),copy=node('span','','taskCopy');
  ck.type='checkbox';ck.checked=completed;ck.setAttribute('aria-label',r.name);
  ck.onchange=()=>{
   const state=new Set(model.done);
   if(ck.checked){state.add(r.id);lastDone=r.id;}
   else {state.delete(r.id);lastDone=null;}
   model.done=[...state];store();renderPlan();
   if(ck.checked){
    const next=q('planDays').querySelector('input[type="checkbox"]:not(:checked)')||q('viewDone');
    next.focus({preventScroll:true});
   }
  };
  const action=r.type==='整卷'?'整卷做完':r.type==='必读'||r.type==='阅读'?'读完全篇':'看完整份';
  copy.append(node('strong',r.name,'taskName'),node('span',[(t?.start&&t?.end)?t.start+'–'+t.end:'',r.group,completed?'已完成':action].filter(Boolean).join(' · '),'taskMeta'));
  label.append(ck,copy);line.append(label);
  const f=files.get(r.sig), href=url(r.url);
  if(f){const b=node('button','打开','taskOpen');b.setAttribute('aria-label','打开 '+r.name);b.onclick=()=>browserOpen(f);line.append(b);}
  else if(href){const a=node('a','打开','button taskOpen');a.setAttribute('aria-label','打开 '+r.name);a.href=href;a.target='_blank';a.rel='noopener noreferrer';line.append(a);}
  return line;
 }
 function empty(title,detail){
  const row=node('div','','remEmpty');row.append(node('h3',title),node('p',detail,'sub'));return row;
 }
 function dateLabel(d){
  if(d===today())return '今天';
  return new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));
 }
 function switchView(v){view=v;lastDone=null;renderPlan();}
 q('viewToday').onclick=()=>switchView('today');
 q('viewAll').onclick=()=>switchView('all');
 q('viewDone').onclick=()=>switchView('done');
 q('planEdit').onclick=editTiming;
 q('planSwap').onclick=backFromTiming;
 function renderPlan(){
  const box=q('planDays'),msg=q('planOutcome');
  box.replaceChildren();syncWizard();
  const plan=model.plan;
  q('savePlanCopy').disabled=!plan;
  if(!plan||editing)return;
  msg.hidden=true;
  const map=new Map(model.rows.map(r=>[r.id,r])), dates=plan.days;
  const pendingDates=dates.map(d=>({...d,tasks:d.tasks.filter(t=>map.has(t.id)&&!isDone(map.get(t.id)))})).filter(d=>d.tasks.length);
  const left=pendingDates.reduce((n,d)=>n+d.tasks.length,0);
  const completed=model.rows.filter(r=>isDone(r));
  const queued=new Set(dates.flatMap(x=>x.tasks.map(t=>t.id)));
  const missed=model.rows.filter(r=>r.enabled&&!r.duplicate&&!isDone(r)&&!queued.has(r.id));
  q('planListTitle').textContent=labels[view];q('viewDone').textContent=completed.length?'已完成 '+completed.length:'已完成';
  for(const [v,key] of [['today','viewToday'],['all','viewAll'],['done','viewDone']])q(key).setAttribute('aria-pressed',String(v===view));
  const todayRows=pendingDates.find(d=>d.date===today())?.tasks.length||0;
  q('planCount').textContent=view==='today'?'今天剩 '+todayRows+' 项 · 全部剩 '+(left+missed.length)+' 项':view==='done'?'共 '+completed.length+' 项已完成，取消勾选可恢复。':'还有 '+(left+missed.length)+' 项待办';
  let any=false;
  if(view==='done'){
   for(const r of completed){box.append(taskLine(r));any=true;}
   if(!any)box.append(empty('还没有已完成事项','完成后，任务会从待办移到这里。'));
  }else{
   if(lastDone){
    const strip=node('div','','shead taskUndo');strip.append(node('span','已完成一项','sub'));
    const undo=node('button','撤销','quiet');
    undo.onclick=()=>{model.done=model.done.filter(id=>id!==lastDone);lastDone=null;store();renderPlan();};strip.append(undo);box.append(strip);
   }
   for(const d of pendingDates){
    if(view==='today'&&d.date!==today())continue;
    const group=node('section','','remDay');
    if(view==='all')group.append(node('h3',dateLabel(d.date),'remDayHeading'));
    for(const tk of d.tasks)group.append(taskLine(map.get(tk.id),tk,d.date));
    box.append(group);any=true;
   }
   if(!any){
    const next=pendingDates.find(x=>x.date>today());
    const el=empty(view==='today'?'今天没有待办了':'所有已安排的任务都做完了',next?'下一次复习：'+dateLabel(next.date)+' · '+next.tasks.length+' 项':left?'还有 '+left+' 项在其他日期。':'');
    if(view==='today'&&(left||missed.length)){const all=node('button','查看全部待办','quiet');all.onclick=()=>switchView('all');el.append(all);}
    box.append(el);
   }
   if(missed.length&&view==='all'){
    const group=node('section','','remDay');group.append(node('h3','待安排 · '+missed.length+' 项','remDayHeading'));
    for(const r of missed)group.append(taskLine(r));box.append(group);
    msg.hidden=false;msg.classList.add('warn');msg.textContent='这些资料还没排进日程。可以调整日期或每天时长，再生成清单。';
   }
  }
 }
 function makePlan(){
    const conf=getConfig();
    if(!model.rows.length)throw Error('请先选择课程资料。');
    const rest=conf.rest.split(/[\s,，;；]+/).filter(Boolean);
    if(rest.some(x=>!PlanEngine.normDate(x)))throw Error('休息日期请使用 YYYY-MM-DD。');
    const done=new Set(model.done), rows=model.rows.map(x=>({...x,done:done.has(x.id)}));
    const courses=model.courses||[];
    return courses.length>1?PlanEngine.scheduleDeadlines(rows,conf.start,Object.fromEntries(courses.map(c=>[c.id,exams[c.id]||''])),conf.daily,rest):PlanEngine.schedule(rows,conf.start,conf.exam,conf.daily,rest);
 }
 function generateQuietly(){
  const note=q('autoPlanNote');
  if(!model.rows.length||(!editing&&!!model.plan))return;
  try{
   model.plan=makePlan();
   const count=model.plan.days.reduce((n,d)=>n+d.tasks.length,0);
   note.textContent=model.plan.missed.length?'已自动安排 '+count+' 项；还有 '+model.plan.missed.length+' 项需要增加学习时间。':'已自动安排 '+count+' 项，分布在 '+model.plan.days.length+' 天。';
   note.classList.toggle('planWarn',!!model.plan.missed.length);
   q('showPlan').disabled=false;
  }catch(e){
   note.textContent=e.message;note.classList.add('planWarn');q('showPlan').disabled=true;
  }
  store();
 }
 q('generatePlan').onclick=()=>{generateQuietly();if(!q('showPlan').disabled)visibleBoard();};
 q('savePlanCopy').onclick=()=>{
  if(!model.plan)return;
  const out={course:model.source,dates:getConfig(),materials:model.rows.map(({id,name,type,group})=>({id,name,type,group})),schedule:model.plan.days,unplaced:model.plan.missed.map(t=>t.name),completed:model.done};
  const end=out.dates.exam||Object.values(exams).filter(Boolean).sort().at(-1)||'';const lines=[out.course+' · 复习计划',out.dates.start+' 至 '+end+'（最后一门考试）',''];
  const map=new Map(out.materials.map(m=>[m.id,m]));
  for(const day of out.schedule){lines.push(day.date+'　'+day.minutes+' 分钟');for(const t of day.tasks){let m=map.get(t.id);lines.push((out.completed.includes(t.id)?'☑':'□')+' '+t.start+'–'+t.end+'　'+m.name+'（'+m.group+'）');}lines.push('');}
  if(out.unplaced.length)lines.push('未安排：',...out.unplaced.map(x=>'□ '+x));
  downloadBlob(lines.join('\n'),'Canvas复习计划.txt','text/plain');
 };
 for(const id of ['planStart','planExam','planMinutes','planRest'])q(id).addEventListener('change',()=>{rememberSingleExam();generateQuietly();});
 q('planGroups').addEventListener('change',()=>generateQuietly());
 let backup;try{backup=JSON.parse(localStorage.getItem(k)||'null');if(Array.isArray(backup?.model?.rows)&&Array.isArray(backup.model.done))model=backup.model;}catch{}
 setConfig(backup?.config);
 if(model.rows.length)q('planSource').textContent=model.source+' · 已恢复 '+model.rows.length+' 份资料';
 renderExamInputs();renderGroups();renderCoverage();renderPlan();
 if(model.rows.length&&!document.body.dataset.canvasAction){enterPlanner();if(!model.plan){editing=true;renderPlan();generateQuietly();}}
})();
