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
if(typeof module!=='undefined'&&module.exports){module.exports={review,candidateSet};return}
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
let rows=[];
function paint(){const host=$('threeResearchSections');host.replaceChildren();const current=rows[0];
 for(const [key,label,n] of names){
  let section=node('details','');section.className='replay-card';section.append(node('summary',label+(current?.sets[key]?' · 已导入 '+n+'项':' · 暂无冻结记录')));
  const v=current?.sets[key];if(v){section.append(node('p','期号 '+current.issue+' · 文件记录时间 '+current.lockedAt));section.append(node('p',v.join(' · ')));section.append(node('small',current.result===null?'尚未核对结果':current.hit[key]?'文件比对：命中':'文件比对：未命中'))}else section.append(node('p','不生成号码。导入已冻结的个人研究记录后可查看。'));
  host.append(section)
 }
 const hist=$('threeMatchedHistory');hist.replaceChildren();for(const r of rows.slice(0,30)){const line=node('div','');line.className='replay-card';line.append(node('b','第'+r.issue+'期 · '+(r.result||'待核对')));line.append(node('p',names.filter(([key])=>r.sets[key]).map(([key,label])=>label+'：'+(r.result===null?'待核对':r.hit[key]?'命中':'未中')).join('；')));line.append(node('small','文件来源：'+r.source+'（未独立认证）'));hist.append(line)}if(!rows.length)hist.append(node('p','暂无新研究记录，不回填历史预测。'))
}
$('threeResearchFile').addEventListener('change',async ev=>{const f=ev.target.files?.[0];if(!f||f.size>5*1024*1024)return;try{rows=review(JSON.parse(await f.text()));$('threeResearchStatus').textContent='导入有效格式 '+rows.length+' 期 · 仅文件内容比对';paint()}catch{$('threeResearchStatus').textContent='读取失败，未更新。'}});
paint();
})(globalThis);
