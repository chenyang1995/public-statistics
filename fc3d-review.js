/* Local-only review of the user's pre-existing research records.
   No candidate generation, no cash, no network, no data uploads. */
(function(root){
'use strict';
const names=[['direct10','10注直选',10],['group10','10注组选',10],['direct100','100注',100],['direct500','500注',500],['hundreds5','百位5码',5]];
const sorted=x=>x.split('').sort().join('');
const timestamp=x=>typeof x==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const number=x=>typeof x==='string'&&/^\d{3}$/.test(x);
function candidateSet(x,key,n){if(!Array.isArray(x)||x.length!==n)return null; if(key==='hundreds5'){if(x.some(v=>typeof v!=='string'||!/^\d$/.test(v)))return null}else if(x.some(v=>!number(v)))return null;const out=key==='group10'?x.map(sorted):x.slice();if(key==='group10'&&out.some(v=>new Set(v).size===1))return null;return new Set(out).size===n?out:null}
function review(doc){
 if(!doc||doc.schema!=='fc3d-research-observation-v1'||!Array.isArray(doc.records)||doc.records.length>500)return [];
 const rows=[],seen=new Set();
 for(const r of doc.records){if(!r||typeof r.issue!=='string'||!/^\d{7}$/.test(r.issue)||seen.has(r.issue)||typeof r.source!=='string'||!r.source.trim())continue;
  const lock=timestamp(r.lockedAt),cut=timestamp(r.cutoffAt);if(!Number.isFinite(lock)||!Number.isFinite(cut)||lock>=cut||lock>Date.now())continue;
  const sets={};for(const [key,,n] of names){const v=candidateSet(r.candidates?.[key],key,n);if(v)sets[key]=v}
  if(!Object.keys(sets).length)continue;
  const drawn=timestamp(r.drawAt),result=number(r.result)&&Number.isFinite(drawn)&&drawn>cut&&drawn<=Date.now()?r.result:null;
  const hit={};if(result)for(const [key,values] of Object.entries(sets))hit[key]=values.includes(key==='group10'?sorted(result):key==='hundreds5'?result[0]:result);
  seen.add(r.issue);rows.push({issue:r.issue,lockedAt:r.lockedAt,source:r.source.slice(0,160),sets,result,hit})
 }
 return rows.sort((a,b)=>b.issue.localeCompare(a.issue))
}
function validateReference(data){
 if(!data||data.schema!=='fc3d-model-reference-display-v1'||data.status!=='research_reference_unfrozen')return null;
 const parse=r=>{
  if(!r||!/^\d{7}$/.test(r.issue)||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(timestamp(r.generated_at))||r.model!=='historical-position-v1'||!Number.isInteger(r.total)||r.total<3000)return null;
  const sets={};
  for(const [key,,n] of names){const v=candidateSet(r.candidates?.[key],key,n);if(!v)return null;sets[key]=v}
  return {...r,sets};
 };
 const current=parse(data.current),previous=parse(data.previous);
 if(!current||!previous||!number(previous.result)||current.data_through!==previous.date||current.total!==previous.total+1||previous.issue!==data.latest_draw?.issue||previous.result!==data.latest_draw?.n?.join(''))return null;
 const hits=Object.fromEntries(names.map(([key])=>[key,previous.sets[key].includes(key==='group10'?sorted(previous.result):key==='hundreds5'?previous.result[0]:previous.result)]));
 return {current,previous:{...previous,hits},method:String(data.method||'')};
}
if(typeof module!=='undefined'&&module.exports){module.exports={review,candidateSet,validateReference};return}
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
let rows=[],published=null;
function renderSet(parent,key,label,values,open=false){
 const section=node('details','');section.className='replay-card';section.open=open;section.append(node('summary',label+(values?' · '+values.length+'项':' · 暂无参考')));
 if(values){const grid=node('div','');grid.className='reference-grid';for(const v of values)grid.append(node('b',v));section.append(grid)}
 else section.append(node('p','暂无模型参考数据。'));
 parent.append(section);
}
function paint(){
 const host=$('threeResearchSections');host.replaceChildren();const imported=rows[0];const current=published?.current||imported;
 const meta=$('threeModelMeta');
 if(published){const r=published.current;meta.textContent='第'+r.issue+'期 · '+r.date+' · 生成 '+r.generated_at.replace('T',' ').slice(0,19)+' · 历史 '+r.total+'期 · 原历史模型临时参考，未正式冻结。';}
 else if(imported){meta.textContent='第'+imported.issue+'期 · 本机导入研究记录。'}else{meta.textContent='暂无模型参考数据。'}
 for(const [key,label,n] of names)renderSet(host,key,label,current?.sets[key],['direct10','group10','hundreds5'].includes(key));
 const old=$('threeYesterday');old.replaceChildren();
 if(published){const r=published.previous;old.append(node('b',r.date+' · 第'+r.issue+'期 · 开奖 '+r.result));old.append(node('p',names.map(([key,label])=>label+' '+(r.hits[key]?'覆盖':'未覆盖')).join('；')));old.append(node('small','此前参考生成于 '+r.generated_at.replace('T',' ').slice(0,19)+'；未正式冻结，不计入正式战绩。'));const detail=node('details','');detail.append(node('summary','查看昨日五类参考'));for(const [key,label] of names)renderSet(detail,key,label,r.sets[key]);old.append(detail)}
 else old.append(node('p','尚无可核对的历史参考。'));
 const hist=$('threeMatchedHistory');hist.replaceChildren();for(const r of rows.slice(0,30)){const line=node('div','');line.className='replay-card';line.append(node('b','第'+r.issue+'期 · '+(r.result||'待核对')));line.append(node('p',names.filter(([key])=>r.sets[key]).map(([key,label])=>label+'：'+(r.result===null?'待核对':r.hit[key]?'命中':'未中')).join('；')));line.append(node('small','文件来源：'+r.source+'（未独立认证）'));hist.append(line)}if(!rows.length)hist.append(node('p','暂无新研究记录，不回填历史预测。'))
}
$('threeResearchFile').addEventListener('change',async ev=>{const f=ev.target.files?.[0];if(!f||f.size>5*1024*1024)return;try{rows=review(JSON.parse(await f.text()));$('threeResearchStatus').textContent='导入有效格式 '+rows.length+' 期 · 仅文件内容比对';paint()}catch{$('threeResearchStatus').textContent='读取失败，未更新。'}});
paint();
fetch('three-reference.json?v=6',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('reference unavailable');return r.json()}).then(data=>{published=validateReference(data);paint()}).catch(()=>{$('threeModelMeta').textContent='模型参考读取失败，请刷新。'});
})(globalThis);
