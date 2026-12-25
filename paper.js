/* Independent local-only educational ticket calculator. No real transactions or network. */
(function(root){
'use strict';
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const round=x=>Math.round(x*100)/100;
function validLeg(l){return l&&Number.isInteger(l.fixtureId)&&l.fixtureId>0&&typeof l.label==='string'&&typeof l.time==='string'&&finite(l.price)&&l.price>1&&l.price<=10000}
function potential(legs,units){if(!Array.isArray(legs)||!legs.length||legs.length>4||!legs.every(validLeg)||new Set(legs.map(l=>l.fixtureId)).size!==legs.length||!finite(units)||units<50)return null;return round(legs.reduce((x,l)=>x*l.price,units))}
function settled(legs,results,units){if(potential(legs,units)===null||!Array.isArray(results)||results.length!==legs.length||results.some(r=>!['hit','miss','void'].includes(r)))return null;return results.includes('miss')?0:round(legs.reduce((x,l,i)=>x*(results[i]==='void'?1:l.price),units))}
if(typeof module!=='undefined'&&module.exports){module.exports={potential,settled};return}
const $=id=>document.getElementById(id),storage='local-paper-research-v1';let draft=[],count=1,tickets=[],storageAvailable=true;
function node(tag,t){const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e}
function validTicket(t){return t&&typeof t.id==='string'&&potential(t.legs,t.units)!==null&&['pending','settled'].includes(t.status)&&(t.status==='pending'||settled(t.legs,t.results,t.units)===t.returned)}
try{const x=JSON.parse(localStorage.getItem(storage)||'[]');if(Array.isArray(x))tickets=x.filter(validTicket).slice(0,500)}catch{storageAvailable=false}
function save(){try{localStorage.setItem(storage,JSON.stringify(tickets))}catch{storageAvailable=false}}
function balance(){return round(10000-tickets.reduce((a,t)=>a+t.units,0)+tickets.reduce((a,t)=>a+(t.status==='settled'?t.returned:0),0))}
function button(label,cb){let b=node('button',label);b.type='button';b.addEventListener('click',cb);return b}
function showTicket(){location.hash='paper'}
function select(s,q){if(!q.usable)return;if(draft.length>=4)return alert('最多4个不同赛事');if(draft.some(l=>l.fixtureId===s.fixtureId))return alert('同一赛事已选择，请先移除旧报价');
 const leg={fixtureId:s.fixtureId,label:s.home+' VS '+s.away+' · '+q.market+' '+q.value,price:q.price,time:s.time};
 if(!validLeg(leg))return;draft.push(leg);count=draft.length;renderDraft();showTicket()}
function renderDraft(){const target=$('paperSelected');target.replaceChildren();const link=$('rollingViewTicket');if(link)link.textContent='查看模拟注单 · '+draft.length+'项';
 if(!draft.length)target.append(node('p','暂无已选盘口。请从已导入且质量通过的真实历史快照中选择。'));
 draft.forEach((l,i)=>{const r=node('div');r.className='replay-row';r.append(node('span',l.label),node('b',l.price.toFixed(2)),button('×',()=>{draft.splice(i,1);count=Math.max(1,draft.length);renderDraft()}));target.append(r)});
 document.querySelectorAll('[data-paper-count]').forEach(b=>b.setAttribute('aria-selected',String(Number(b.dataset.paperCount)===count)));
 const units=Number($('paperUnits').value),ret=potential(draft,units);$('paperBalance').textContent='本机虚拟余额 '+balance().toFixed(2);
 $('paperReturn').textContent=draft.length===count&&ret!==null?'若全部符合，理论虚拟返还 '+ret.toFixed(2):'请选择与组合数量一致的盘口及有效虚拟单位';
 $('paperRecord').disabled=draft.length!==count||ret===null||units>balance()||tickets.length>=500;
}
function renderTickets(){const list=$('paperHistory');list.replaceChildren();if(!tickets.length)list.append(node('p','暂无虚拟注单'));
 for(const t of tickets.slice().reverse()){
  const card=node('div');card.className='replay-card';card.append(node('b',(t.legs.length===1?'单场':t.legs.length+'串1')+' · '+t.units.toFixed(2)+' 虚拟单位'));
  t.legs.forEach(l=>card.append(node('p',l.label+' · '+l.price.toFixed(2))));
  if(t.status==='pending'){
   const choices=t.legs.map((l,i)=>{const label=node('label','第'+(i+1)+'项人工核对');const sel=node('select');[['','待核对'],['hit','符合'],['miss','不符合'],['void','作废']].forEach(([value,label])=>{const o=node('option',label);o.value=value;sel.append(o)});label.append(sel);card.append(label);return sel});
   const note=node('input');note.placeholder='填写完场结果及来源说明';note.maxLength=180;card.append(note,button('确认人工结算',()=>{const results=choices.map(s=>s.value),returned=settled(t.legs,results,t.units);if(returned===null||!note.value.trim())return alert('请完成全部选择的核对并填写来源说明');t.results=results;t.note=note.value.trim();t.returned=returned;t.status='settled';save();renderTickets();renderDraft()}));
  }else card.append(node('p','人工结算 · 虚拟返还 '+t.returned.toFixed(2)+' · '+t.note));
  list.append(card);
 }
 const done=tickets.filter(t=>t.status==='settled'),spent=done.reduce((x,t)=>x+t.units,0),returns=done.reduce((x,t)=>x+t.returned,0);
 $('paperStats').textContent=done.length?'人工核对 '+done.length+' 单 · 虚拟净额 '+round(returns-spent).toFixed(2)+' · 历史样本回报 '+((returns-spent)/spent*100).toFixed(1)+'%（非真实收益）':'已核对0单 · 暂无可评估结果';
 if(!storageAvailable)$('paperStats').textContent+=' · 当前设备保存不可用';
}
document.querySelectorAll('[data-paper-count]').forEach(b=>b.addEventListener('click',()=>{count=Number(b.dataset.paperCount);renderDraft()}));
$('paperUnits').addEventListener('input',renderDraft);
$('paperClear').addEventListener('click',()=>{draft=[];count=1;renderDraft()});
$('paperMore').addEventListener('click',()=>{location.hash='replay'});
$('paperRecord').addEventListener('click',()=>{const units=Number($('paperUnits').value);if(draft.length!==count||potential(draft,units)===null||units>balance()||tickets.length>=500)return;
 tickets.push({id:root.crypto?.randomUUID?.()||String(Date.now()),legs:draft.slice(),units,status:'pending',createdAt:new Date().toISOString()});draft=[];count=1;save();renderDraft();renderTickets()});
$('paperReset').addEventListener('click',()=>{if(confirm('清空本设备的全部虚拟注单并恢复初始虚拟额度？')){tickets=[];save();renderDraft();renderTickets()}});
function renderModel(doc){
 const container=$('paperModelHistory');container.replaceChildren();
 if(!doc||doc.schema!=='model-evaluation-v1'||!Array.isArray(doc.records)||doc.records.length>500){$('paperModelStatus').textContent='无法核验模型记录格式，未计入对照。虚拟余额 1000.00';return}
 const rows=[],seen=new Set(),events=[],accepted=new Set();let base=1000;
 for(const r of doc.records){
  if(!r||typeof r.id!=='string'||seen.has(r.id)||!Array.isArray(r.legs)||!Array.isArray(r.results)||typeof r.source!=='string'||!r.source.trim())continue;
  const lock=Date.parse(r.lockedAt),cut=Date.parse(r.cutoff),settle=Date.parse(r.settledAt);
  if(!Number.isFinite(lock)||!Number.isFinite(cut)||!Number.isFinite(settle)||!(lock<cut&&cut<settle&&settle<=Date.now()))continue;
  const returned=settled(r.legs,r.results,r.units);if(returned===null)continue;
  seen.add(r.id);events.push({at:lock,type:0,r,returned},{at:settle,type:1,r,returned});
 }
 events.sort((a,b)=>a.at-b.at||a.type-b.type);
 for(const e of events){const r=e.r;if(e.type===0){if(r.units>base)continue;accepted.add(r.id);base=round(base-r.units)}else if(accepted.has(r.id)){base=round(base+e.returned);rows.push({label:r.legs.map(l=>l.label).join(' / '),units:r.units,returned:e.returned,source:r.source.slice(0,180)})}}
 $('paperModelStatus').textContent='独立模型对照虚拟余额 '+base.toFixed(2)+' · 已导入 '+rows.length+' 单 · 非独立认证';
 for(const r of rows){const c=node('div');c.className='replay-card';c.append(node('p',r.label),node('small','虚拟单位 '+r.units+' · 虚拟返还 '+r.returned.toFixed(2)+' · 来源 '+r.source));container.append(c)}
}
$('paperModelFile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file||file.size>5*1024*1024)return;try{renderModel(JSON.parse(await file.text()))}catch{$('paperModelStatus').textContent='文件读取失败，未计入对照。'}});
root.PaperReview={select};renderDraft();renderTickets();
})(globalThis);
