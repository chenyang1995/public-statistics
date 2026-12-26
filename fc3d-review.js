/* Local-only review of the user's pre-existing research records.
   No candidate generation, no cash, no data uploads. Read-only public snapshot refresh. */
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

/* Keep all public draw statistics and model reference in one validated snapshot.
   GitHub Pages serves published files; it does not contact the lottery upstream. */
function drawRow(r){
 if(!r||typeof r.issue!=='string'||!/^\d{7}$/.test(r.issue)||typeof r.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||!Number.isFinite(Date.parse(r.date))||!Array.isArray(r.n)||r.n.length!==3||r.n.some(n=>!Number.isInteger(n)||n<0||n>9))return null;
 return {issue:r.issue,date:r.date,n:r.n.slice()};
}
function validateSnapshot(data){
 const reference=validateReference(data);if(!reference||!Array.isArray(data.recent30)||data.recent30.length!==30)return null;
 const draws=data.recent30.map(drawRow);const latest=drawRow(data.latest_draw);
 if(!latest||draws.some(r=>!r))return null;
 if(draws.some((r,i)=>i>0&&(draws[i-1].issue<=r.issue||draws[i-1].date<=r.date)))return null;
 if(latest.issue!==draws[0].issue||latest.date!==draws[0].date||latest.n.join('')!==draws[0].n.join('')||reference.previous.date!==latest.date)return null;
 const official='https://www.swlc.net.cn/lottery/3d.html?issue='+latest.issue;
 let source=official,sourceKind='official',sources=[official];
 if(data.official_source!==official){
  if(data.official_source!==null||data.source_kind!=='crosschecked_public'||!Array.isArray(data.source_evidence)||data.source_evidence.length!==2)return null;
  const publishers={'www.swlc.net.cn':'swlc.net.cn','appsh.swlc.net.cn':'swlc.net.cn','www.cwl.gov.cn':'cwl.gov.cn','cwl.gov.cn':'cwl.gov.cn','www.jslottery.com':'jslottery.com','jslottery.com':'jslottery.com','caipiao.eastmoney.com':'eastmoney.com','www.19981.com':'19981.com','19981.com':'19981.com','www.9011.com.cn':'9011.com.cn','9011.com.cn':'9011.com.cn','fjfc.uplottery.com.cn':'uplottery.com.cn'};
  const seen=new Set();sources=[];
  for(const raw of data.source_evidence){
   const row=drawRow(raw);if(!row||row.issue!==latest.issue||row.date!==latest.date||row.n.join('')!==latest.n.join('')||typeof raw.url!=='string')return null;
   let u;try{u=new URL(raw.url)}catch{return null}
   const publisher=publishers[u.hostname];
   if(publisher==='19981.com'&&!/^\/tools\/lottery\/fc3d\/(history|draw\/\d{7})$/.test(u.pathname))return null;
   if(publisher==='9011.com.cn'&&!/^\/lottery\/fc3d(\/\d{7}|\/)?$/.test(u.pathname))return null;
   if(publisher==='uplottery.com.cn'&&(u.pathname!=='/kjgg.php'||u.searchParams.get('type')!=='fc3d'))return null;
   if(!publisher||!Object.hasOwn(publishers,u.hostname)||u.protocol!=='https:'||u.username||u.password||u.port||u.hash||seen.has(publisher))return null;
   seen.add(publisher);sources.push(u.href);
  }
  source=sources[0];sourceKind='crosschecked_public';
 }
 const shapes=[0,0,0],digits=Array.from({length:3},()=>Array(10).fill(0));
 for(const r of draws){shapes[new Set(r.n).size-1]++;r.n.forEach((v,i)=>digits[i][v]++)}
 return {reference,latest,draws,official:source,sourceKind,sources,shapes,digits};
}
if(typeof module!=='undefined'&&module.exports){module.exports={review,candidateSet,validateReference,validateSnapshot};return}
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
/* Re-fetch on initial load and every manual click. The stable page URL, local imports,
   virtual tickets, and ledger remain untouched; only public snapshot views are replaced. */
const drawHistory=$('drawHistory'),drawHost=$('three');
const recentBall=drawHost.querySelector('[aria-label^="开奖结果 "]');
const recentPanel=recentBall.parentElement;
const statPanel=$('digitRows').closest('.panel');
const refreshLine=node('p','');
const refreshButton=node('button','手动刷新数据');refreshButton.type='button';refreshButton.className='action';
const refreshStatus=node('small','正在读取已发布数据…');refreshStatus.setAttribute('aria-live','polite');
refreshLine.append(refreshButton,document.createTextNode(' '),refreshStatus);recentPanel.append(refreshLine);
function renderSnapshot(s){
 const date=s.latest.date,issue=s.latest.issue;
 recentPanel.querySelector('p.muted').textContent=date+' · 第'+issue+'期';
 recentBall.setAttribute('aria-label','开奖结果 '+s.latest.n.join(''));
 recentBall.replaceChildren(...s.latest.n.map(n=>{const b=node('span',String(n));b.className='ball';return b}));
 const officialLink=recentPanel.querySelector('a');
 const officialNote=officialLink.parentElement;
 officialLink.href=s.official;
 officialLink.textContent=s.sourceKind==='crosschecked_public'?'查看公开来源一':'查看上海福彩官方原始公告';
 officialNote.replaceChildren(document.createTextNode('数据截至'+date+'，非实时。'+(s.sourceKind==='crosschecked_public'?'双源公开核对，非官方确认。':'')),officialLink);
 if(s.sourceKind==='crosschecked_public'){const second=officialLink.cloneNode(true);second.href=s.sources[1];second.textContent='查看公开来源二';officialNote.append(document.createTextNode(' · '),second);}
 const tbody=drawHistory.querySelector('tbody');
 const shapeLabels=['豹子','组三','组六'];
 tbody.replaceChildren(...s.draws.map(r=>{const tr=node('tr','');for(const v of [r.issue,r.date.slice(5),r.n.join(''),shapeLabels[new Set(r.n).size-1]]){const td=node('td','');td.append(tr.children.length===2?node('strong',v):document.createTextNode(v));tr.append(td)}return tr}));
 drawHistory.querySelector('small').textContent='历史公开开奖，仅供复盘。数据更新至'+date+'。';
 statPanel.querySelector('p.muted').textContent=(s.sourceKind==='crosschecked_public'?'根据公开双源核对结果汇总：':'根据官方公开结果汇总：')+s.draws[s.draws.length-1].date+' 至 '+date;
 const metrics=statPanel.querySelectorAll('.metric');
 [1,2,0].forEach((k,i)=>{metrics[i].querySelector('strong').textContent=(s.shapes[k]*100/s.draws.length).toFixed(1).replace(/\.0$/,'')+'%';metrics[i].querySelectorAll('small')[1].textContent=s.shapes[k]+'期'});
 $('digitRows').replaceChildren(...Array.from({length:10},(_,n)=>{const tr=node('tr','');for(const v of [n,...s.digits.map(col=>col[n])])tr.append(node('td',String(v)));return tr}));
 published=s.reference;paint();paintTonight();
 root.dispatchEvent(new CustomEvent("fc3d-public-draws",{detail:s.draws}));
}
let sequence=0,latestSnapshot=null;
async function refreshPublic(){
 const id=++sequence;refreshButton.disabled=true;
 refreshStatus.textContent='正在重新读取站点已发布数据…';
 try{
  const res=await fetch('three-reference.json?_refresh='+Date.now()+'-'+id,{cache:'no-store'});
  if(!res.ok)throw Error('snapshot unavailable');
  const next=validateSnapshot(await res.json());
  if(id!==sequence)return;
  if(!next)throw Error('snapshot invalid');
  if(latestSnapshot&&(next.latest.issue<latestSnapshot.latest.issue||next.latest.date<latestSnapshot.latest.date))throw Error('snapshot older than displayed');
  renderSnapshot(next);latestSnapshot=next;
  refreshStatus.textContent='已重新读取 '+new Date().toLocaleTimeString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（北京时间） · 数据截至 '+next.latest.date+' · 站点已发布快照，非触发官方采集';
 }catch{
  if(id!==sequence)return;
  refreshStatus.textContent='读取失败或快照无效，保留上次显示；请稍后重试。';
  if(!latestSnapshot&&!rows.length)$('threeModelMeta').textContent='模型参考读取失败，请手动刷新。';
 }finally{if(id===sequence)refreshButton.disabled=false}
}
refreshButton.addEventListener('click',refreshPublic);
function paintTonight(){
 const box=document.getElementById('tonightRecommend');if(!box||!published)return;
 const r=published.current;
 const grid=values=>'<div class="reference-grid">'+values.map(v=>'<b>'+v+'</b>').join('')+'</div>';
 box.innerHTML='<h2>今晚推荐 · 第'+r.issue+'期</h2><p class="muted">'+r.date+' · 数据截至 '+r.data_through+' · 研究参考，未正式冻结</p><p><b>百位5码</b></p>'+grid(r.sets.hundreds5)+'<p><b>10注直选</b></p>'+grid(r.sets.direct10)+'<p id="tonightPaper" class="muted">正在读取模拟投入…</p>';
 fetch('fc3d-paper.json?_refresh='+Date.now(),{cache:'no-store'}).then(res=>res.ok?res.json():Promise.reject()).then(doc=>{
  const paper=document.getElementById('tonightPaper');if(!paper)return;
  const rows=(doc&&doc.schema==='fc3d-paper-v1'&&Array.isArray(doc.records)?doc.records:[]).filter(x=>x&&x.issue===r.issue&&x.status==='pending'&&Number(x.stake)===100);
  paper.textContent=rows.length?rows.map(x=>x.strategy+' 模拟 '+x.stake+' · 已冻结 '+String(x.locked_at).replace('T',' ').slice(0,16)).join('；')+'。固定金额，不追号。':'本期无冻结模拟记录。';
 }).catch(()=>{const paper=document.getElementById('tonightPaper');if(paper)paper.textContent='模拟记录读取失败，推荐号码仍按已发布快照显示。'});
}
paint();refreshPublic();paintTonight();
})(globalThis);
