'use strict';
const PlanEngine=(()=>{
 const cats=[
  [/internships?|coursework.*brief|assignment.*brief/,'课程行政资料',99,'跳过',15],
  [/cognitive.?robotics|robotics.?example|lecture1|cangelosi/,'第 1 周 · 认知机器人',10,'课件',30],
  [/hri|lecture2|human.?robot.?interaction/,'第 2 周 · 人机交互',20,'课件',35],
  [/digital.?images|neighbourhood|neighborhood|threshold|edges?.?and.?convolution|edge.?detection/,'图像处理自学',30,'课件',30],
  [/normalised.?cuts|normalized.?cuts|pami.?mean.?shift/,'第 5 周 · 图像分割',50,'选读',35],
  [/segmentation.?part/,'第 5 周 · 图像分割',50,'课件',25],
  [/dwdul|survey.?interest.?points|interest.?points.?survey/,'第 7–8 周 · 局部特征与识别',75,'选读',30],
  [/csurka|sift.?descriptor.?tutorial/,'第 8 周 · SIFT 与目标识别',80,'必读',35],
  [/sivic/,'第 8 周 · SIFT 与目标识别',80,'选读',30],
  [/^local.?features.*part.?[123](?![0-9])/,'第 7 周 · 局部特征',70,'课件',30],
  [/sift|object.?rec|object.?recognition/,'第 8 周 · SIFT 与目标识别',80,'课件',35],
  [/viola/,'第 9 周 · 人脸检测与模型视觉',90,'选读',30],
  [/face.?detection|model.?based.?vision/,'第 9 周 · 人脸检测与模型视觉',90,'课件',35],
  [/stereo/,'第 10 周 · 立体视觉',100,'课件',35],
  [/gu2010|tracking.?paper/,'第 11 周 · 运动与跟踪',110,'选读',30],
  [/visual.?tracking|motion/,'第 11 周 · 运动与跟踪',110,'课件',35]
 ];
 const genericGroup=(g)=>g.replace(/\s+/g,' ').trim().slice(0,100);
 const cleanName=n=>String(n||'').trim().slice(0,200);
 const base=n=>cleanName(n).normalize('NFKC').toLowerCase().replace(/\.(pdf|pptx?|docx?|ipynb|txt|md|epub|html?)$/,'').replace(/\s*\(\d+\)$/,'').replace(/[^a-z0-9\p{L}]/gu,'');
 const cvRe=/comp\s*64301|cognitive robotics and computer vision/i;
 const normDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d||'')&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
 const lineTime=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(v%60).padStart(2,'0');
 const sortKey=(a,b)=>a.order-b.order||a.group.localeCompare(b.group,'zh-CN',{numeric:true})||a.name.localeCompare(b.name,'en',{numeric:true});
 function describe(name,canvas,cv){
  const n=name.toLowerCase(),g=genericGroup(canvas?.group||''),week=(g+' '+n).match(/(?:week|wk|第)\s*[-_ ]?(\d{1,2})/i);
  if(/mock|past paper|sample exam|模拟卷|往年试卷/.test(n))return {group:g||'官方样卷',order:week?Number(week[1])*10:160,type:'整卷',minutes:90};
  if(/\blab\s*\d|internship|simulat|assignment|practice|basic.?image.?segmentation|basic.?ip|\.ipynb$/i.test(n)){
   if(/internship|coursework.*brief|assignment.*brief/i.test(n))return {group:'课程行政资料',order:999,type:'跳过',minutes:15};
   return {group:g||'实验与练习',order:week?Number(week[1])*10:150,type:'实验',minutes:30};
  }
  if(cv)for(const [re,group,order,type,minutes] of cats)if(re.test(n))return {group,order,type,minutes};
  if(g||week){const type=canvas?.kind==='reading'?'阅读':/readings?|paper|chapter|论文|阅读/i.test(n)?'阅读':'课件';
   return {group:g||'第 '+Number(week[1])+' 周',order:week?Number(week[1])*10:140,type,minutes:type==='阅读'?35:30};}
  if(/readings?|paper|chapter|论文|阅读/i.test(n))return {group:'阅读材料',order:140,type:'阅读',minutes:35};
  return {group:'待分类',order:990,type:'待确认',minutes:25};
 }
 function classify(files,course=null){
  const match=new Map((course?.items||[]).map(m=>[base(m.title),m]));
  const cv=cvRe.test(course?.name||'')||files.some(f=>cvRe.test(f.webkitRelativePath||'')||cvRe.test(f.name||''));
  const out=[];
  for(const f of files.slice(0,500)){
   const name=cleanName(f.name);if(!name||name.startsWith('.')||(!f.remote&&!/\.(pdf|pptx?|docx?|ipynb|txt|md|epub|html?)$/i.test(name)))continue;
   const key=base(name),meta=f.meta||match.get(key),d=describe(name,meta,cv);
   if(!key)continue;
   const id=(cv?'cv':'course:'+String(course?.id||'local'))+'/'+key;
   out.push({id,name,...d,enabled:!['待确认','选读','实验','跳过'].includes(d.type),local:!f.remote,url:meta?.url||'',duplicate:false,
     sig:name.toLowerCase(),size:Number(f.size)||0,identity:meta?.id||''});
  }
  // A generic link label such as “these slides” can refer to different Canvas files.
  const byName=new Map();
  for(const r of out){if(!byName.has(r.id))byName.set(r.id,[]);byName.get(r.id).push(r);}
  for(const rows of byName.values())if(rows.length>1){
   const native=new Set(rows.map(r=>r.identity).filter(Boolean));
   const suffix=r=>r.name.match(/\.(pdf|pptx?|docx?)$/i)?.[1]?.toLowerCase()||'';
   const differentFormats=new Set(rows.map(suffix)).size>1&&rows.every(r=>suffix(r));
   if(native.size>1&&!differentFormats)for(const r of rows)if(r.identity)r.id+='/'+r.identity;
  }
  const winners=new Map();
  const rank=r=>/\.pdf$/i.test(r.name)?3:/\.pptx?$/i.test(r.name)?2:1;
  for(const f of out){const prior=winners.get(f.id);if(!prior||rank(f)>rank(prior))winners.set(f.id,f);}
  let dup=0;
  out.forEach(r=>{if(winners.get(r.id)!==r){r.duplicate=true;r.enabled=false;r.id+='/dup/'+(++dup);}});
  out.sort(sortKey);
  return {cv,rows:out};
 }
 function schedule(rows,start,exam,daily,rest=[]){
  if(!normDate(start)||!normDate(exam)||start>=exam)throw Error('复习开始日必须早于考试日。');
  const a=Date.parse(start+'T00:00:00Z'),b=Date.parse(exam+'T00:00:00Z');
  if((b-a)/86400000>365)throw Error('请把计划范围控制在一年内。');
  const cap=Math.max(30,Math.min(240,Math.floor(Number(daily)||200)));
  const tasks=rows.filter(r=>r.enabled&&!r.duplicate&&!r.done).slice().sort(sortKey);
  const excluded=new Set(rest),days=[];
  for(let t=a;t<b;t+=86400000){const d=new Date(t).toISOString().slice(0,10);if(!excluded.has(d))days.push(d);}
  const total=tasks.reduce((n,x)=>n+x.minutes,0);
  if(!tasks.length||!days.length)return {days:[],missed:tasks,total,capacity:days.length*cap};
  const nominal=Math.max(30,Math.min(cap,80));
  const count=Math.min(days.length,Math.max(1,Math.ceil(total/nominal)));
  const spread=n=>new Set(Array.from({length:n},(_,i)=>n===1?0:Math.round(i*(days.length-1)/(n-1))));
  const hardLimit=cap, softLimit=Math.min(cap,Math.max(Math.ceil(total/count)+15,70));
  function fill(used,limit){
   let todo=tasks.slice(),result=[];
   days.forEach((d,i)=>{
    if(!used.has(i)||!todo.length)return;
    let day={date:d,tasks:[],minutes:0};
    // No task straddles a break; preserve original week order.
    const windows=[[9*60,10*60+50],[14*60,17*60]];
    for(const [from,until] of windows){
     let pos=from;
     while(todo.length){const task=todo[0];const m=task.minutes;
      if(m>180||m>hardLimit){todo.shift();continue;}
      if(pos+m>until||day.minutes+m>hardLimit||(day.tasks.length&&day.minutes+m>limit))break;
      todo.shift();day.tasks.push({id:task.id,start:lineTime(pos),end:lineTime(pos+m)});day.minutes+=m;pos+=m+5;
     }
    }
    if(day.tasks.length)result.push(day);
   });
   const scheduled=new Set(result.flatMap(d=>d.tasks.map(t=>t.id)));
   return {days:result,missed:tasks.filter(t=>!scheduled.has(t.id))};
  }
  let plan=fill(spread(count),softLimit);
  if(plan.missed.length)plan=fill(spread(Math.min(days.length,Math.ceil(count*1.5))),softLimit);
  if(plan.missed.length)plan=fill(spread(Math.min(days.length,Math.ceil(count*1.5))),cap);
  if(plan.missed.length)plan=fill(new Set(days.map((_,i)=>i)),cap);
  return {...plan,total,capacity:days.length*cap};
 }
 function scheduleDeadlines(rows,start,exams,daily,rest=[]){
  if(!normDate(start))throw Error('请选择开始日期。');
  const deadlines=Object.values(exams);
  if(!deadlines.length||deadlines.some(d=>!normDate(d)))throw Error('请填好每门课的考试日期。');
  if(deadlines.some(d=>d<=start))throw Error('开始日期必须早于每门课的考试日。');
  const cap=Math.max(30,Math.min(240,Math.floor(Number(daily)||200)));
  const end=deadlines.slice().sort().at(-1), endMs=Date.parse(end+'T00:00:00Z'), startMs=Date.parse(start+'T00:00:00Z');
  if((endMs-startMs)/86400000>365)throw Error('请把计划范围控制在一年内。');
  const excluded=new Set([...rest,...deadlines]);const days=[];
  const todo=rows.filter(r=>r.enabled&&!r.duplicate&&!r.done).slice().sort((a,b)=>exams[a.courseId].localeCompare(exams[b.courseId])||sortKey(a,b));
  const scheduled=new Set();
  for(let t=startMs;t<endMs&&scheduled.size<todo.length;t+=86400000){
   const date=new Date(t).toISOString().slice(0,10);
   if(excluded.has(date))continue;
   const block={date,tasks:[],minutes:0};
   for(const [from,until] of [[540,650],[840,1020]]){
    let time=from;
    while(time<until){
     const next=todo.find(r=>!scheduled.has(r.id)&&date<exams[r.courseId]&&r.minutes<=cap-block.minutes&&r.minutes<=until-time);
     if(!next)break;
     block.tasks.push({id:next.id,start:lineTime(time),end:lineTime(time+next.minutes)});
     block.minutes+=next.minutes;scheduled.add(next.id);time+=next.minutes+5;
    }
   }
   if(block.tasks.length)days.push(block);
  }
  return {days,missed:todo.filter(r=>!scheduled.has(r.id)),total:todo.reduce((m,x)=>m+x.minutes,0)};
 }
 return {base,classify,schedule,scheduleDeadlines,normDate};
})();
if(typeof module!=='undefined')module.exports=PlanEngine;
