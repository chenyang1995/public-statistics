/* Browser-only review of user-authorized snapshot files. No network or real transactions. */
(function(root){
'use strict';
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const validId=x=>Number.isInteger(x)&&x>0;
const time=x=>typeof x==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const text=x=>typeof x==='string'?x.slice(0,180):'—';
function ingest(docs){
 const groups=new Map(),errors=[];
 for(const d of docs){
  if(!plain(d)||d.schema!==2||d.source!=='API-Football'||typeof d.slot!=='string'||!Array.isArray(d.fixtures)||!['/fixtures?live=all','/odds/live'].includes(d.endpoint)||!Number.isFinite(time(d.captured_at))){errors.push('格式不支持或快照缺少时间');continue}
  const g=groups.get(d.slot)||{fixtures:[],odds:[]};g[d.endpoint==='/odds/live'?'odds':'fixtures'].push(d);groups.set(d.slot,g);
 }
 const sessions=[];
 for(const [slot,g] of groups){
  if(g.fixtures.length!==1||g.odds.length!==1){errors.push(slot+'：缺失或重复来源文件');continue}
  const f=g.fixtures[0],o=g.odds[0],fa=time(f.captured_at),oa=time(o.captured_at);
  if(oa<fa||oa-fa>120000||o.fixture_received_at!==f.captured_at){errors.push(slot+'：快照时间不一致');continue}
  const freq=arr=>{const m=new Map();for(const r of arr)if(plain(r)&&validId(r.fixture_id))m.set(r.fixture_id,(m.get(r.fixture_id)||0)+1);return m};
  const fc=freq(f.fixtures),oc=freq(o.fixtures);
  for(const r of f.fixtures){
   if(!plain(r)||!validId(r.fixture_id)||fc.get(r.fixture_id)!==1||oc.get(r.fixture_id)!==1)continue;
   const q=o.fixtures.find(x=>x.fixture_id===r.fixture_id);
   if(!plain(q)||!plain(r.teams)||!plain(q.teams)||!plain(r.league)||!plain(q.league)||!validId(r.league.id)||r.league.id!==q.league.id)continue;
   if(!['home','away'].every(s=>validId(r.teams[s]?.id)&&r.teams[s].id===q.teams[s]?.id))continue;
   if(!Number.isInteger(r.goals?.home)||r.goals.home<0||!Number.isInteger(r.goals?.away)||r.goals.away<0)continue;
   const st=r.fixture?.status, provider=time(q.quality?.provider_timestamp_utc||q.provider_update);
   const valid=Array.isArray(r.integrity_reasons)&&r.integrity_reasons.length===0&&q.quality?.observation_valid===true&&Number.isFinite(provider)&&provider<=oa+5000&&oa-provider<=120000&&q.status?.blocked===false&&q.status?.stopped===false&&q.status?.finished===false;
   const quotes=[];
   for(const m of Array.isArray(q.odds)?q.odds:[]){
    if(!plain(m)||!validId(m.id)||typeof m.name!=='string'||!Array.isArray(m.values))continue;
    for(const v of m.values){
     if(!plain(v)||typeof v.value!=='string')continue;
     const p=typeof v.odd==='number'||typeof v.odd==='string'&&/^\d+(\.\d+)?$/.test(v.odd)?Number(v.odd):NaN;
     if(!Number.isFinite(p)||p<=1||p>10000)continue;
     quotes.push({market:text(m.name),marketId:m.id,value:text(v.value),price:p,suspended:v.suspended!==false,usable:valid&&v.suspended===false});
    }
   }
   sessions.push({slot,fixtureId:r.fixture_id,time:o.captured_at,receivedAt:oa,home:text(r.teams.home.name),away:text(r.teams.away.name),league:text(r.league.name),score:r.goals.home+':'+r.goals.away,elapsed:Number.isInteger(st?.elapsed)?st.elapsed:null,status:text(st?.short),valid,quotes});
  }
 }
 return {sessions:sessions.sort((a,b)=>b.receivedAt-a.receivedAt||a.fixtureId-b.fixtureId),errors};
}
function summary(rows){
 const done=rows.filter(r=>['hit','miss','void'].includes(r.result));const total=done.length,ret=done.reduce((a,r)=>a+(r.result==='hit'?r.price:r.result==='void'?1:0),0);
 return {rows:rows.length,done:total,hit:done.filter(r=>r.result==='hit').length,miss:done.filter(r=>r.result==='miss').length,void:done.filter(r=>r.result==='void').length,net:ret-total,roi:total?(ret-total)/total*100:null};
}
if(typeof module!=='undefined'&&module.exports){module.exports={ingest,summary};return}
const $=id=>document.getElementById(id),key='public-research-replay-v1';let sessions=[],ledger=[],saved=true;
function el(tag,content){const e=document.createElement(tag);if(content!==undefined)e.textContent=content;return e}
function validRecord(r){return plain(r)&&typeof r.id==='string'&&typeof r.label==='string'&&Number.isFinite(r.price)&&r.price>1&&r.price<=10000&&['pending','hit','miss','void'].includes(r.result)}
try{const parsed=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(parsed))ledger=parsed.filter(validRecord).slice(0,500)}catch{saved=false}
function save(){try{localStorage.setItem(key,JSON.stringify(ledger));return true}catch{saved=false;return false}}
function paintLedger(){const out=$('replayLedger');out.replaceChildren();const s=summary(ledger);out.append(el('p','观察 '+s.rows+' 条 · 已人工核对 '+s.done+' · 符合 '+s.hit+' · 不符合 '+s.miss+' · 作废 '+s.void),el('p',s.roi===null?'虚拟净额：待核对':('固定1单位虚拟净额 '+s.net.toFixed(2)+' · 样本回报 '+s.roi.toFixed(1)+'%（非真实收益）')));
 if(!saved)out.append(el('p','本机保存不可用，刷新可能丢失。'));
 for(const r of ledger.slice().reverse()){
  const card=el('div');card.className='replay-card';card.append(el('b',r.label),el('small',' 报价 '+r.price.toFixed(2)+' · '+r.time));
  if(r.result==='pending'){
   const select=el('select');[['pending','待核对'],['hit','符合'],['miss','不符合'],['void','作废']].forEach(([value,label])=>{const opt=el('option',label);opt.value=value;select.append(opt)});
   const note=el('input');note.type='text';note.maxLength=180;note.placeholder='填写已核实赛果及来源说明';
   const btn=el('button','保存人工核对');btn.addEventListener('click',()=>{if(select.value==='pending'||!note.value.trim())return alert('请先选择结果并填写来源说明');r.result=select.value;r.note=note.value.trim();save();paintLedger()});
   card.append(select,note,btn);
  }else card.append(el('p','人工核对：'+({hit:'符合',miss:'不符合',void:'作废'})[r.result]+' · '+r.note));
  out.append(card);
 }
}
function record(s,q){const id=JSON.stringify([s.fixtureId,s.time,q.marketId,q.value,q.price]);if(ledger.some(r=>r.id===id)){return alert('此快照已经记录')}if(ledger.length>=500)return alert('记录达到500条本机上限');
 ledger.push({id,label:s.home+' VS '+s.away+' · '+q.market+' '+q.value,time:s.time,price:q.price,result:'pending'});save();paintLedger();
}
function paintSnapshot(){const out=$('replayOffers');out.replaceChildren();const s=sessions[Number($('replayMatch').value)];if(!s){out.append(el('p','等待导入授权来源的配对快照，暂无比赛与报价。'));return}
 out.append(el('h2',s.home+' VS '+s.away),el('p',s.league+' · '+s.score+' · '+(s.elapsed===null?'分钟未知':s.elapsed+'分钟')+' · '+s.status),el('small','历史采集：'+s.time+' · '+(s.valid?'文件质量标记通过（非独立认证）':'数据质量或状态不足，仅展示')));
 const buckets={'胜平负':[],'让球':[],'总进球':[],'角球':[],'其他盘口':[]};
 for(const q of s.quotes.slice(0,300)){
  const n=q.market.toLowerCase();
  const category=/corner|角球/.test(n)?'角球':/handicap|spread|让球/.test(n)?'让球':/goals|over\/under|total|总进球/.test(n)?'总进球':/winner|match result|1x2|胜平负/.test(n)?'胜平负':'其他盘口';
  buckets[category].push(q);
 }
 for(const [category,quotes] of Object.entries(buckets)){
  const detail=el('details');detail.className='replay-card';detail.open=category==='胜平负';detail.append(el('summary',category+' · '+(quotes.length?quotes.length+'项':'未提供')));
  for(const q of quotes){
   const row=el('div');row.className='replay-row';row.append(el('span',q.market+' · '+q.value),el('b',q.price.toFixed(2)));const b=el('button',q.usable?'加入模拟单':q.suspended?'已暂停':'待核验');b.disabled=!q.usable;b.addEventListener('click',()=>root.PaperReview?.select(s,q));row.append(b);detail.append(row);
  }
  if(!quotes.length)detail.append(el('p','此来源快照未提供该类别数据。'));out.append(detail);
 }
}
$('replayFiles').addEventListener('change',async e=>{
 const files=Array.from(e.target.files||[]);if(!files.length)return;if(files.length>30||files.some(f=>f.size>5*1024*1024))return $('replayStatus').textContent='每次最多30个、每个文件不超过5MB。';
 try{const docs=await Promise.all(files.map(async f=>JSON.parse(await f.text())));const result=ingest(docs);sessions=result.sessions;const picker=$('replayMatch');picker.replaceChildren();sessions.forEach((s,i)=>{const o=el('option',s.home+' VS '+s.away+' · '+s.elapsed+'′ · '+s.time);o.value=String(i);picker.append(o)});$('replayStatus').textContent='配对快照 '+sessions.length+' 条，需检查 '+result.errors.length+' 项。'+result.errors.slice(0,3).join('；');paintSnapshot()}catch{$('replayStatus').textContent='文件读取失败，未载入数据。'}
});
$('replayMatch').addEventListener('change',paintSnapshot);
$('replayClear').addEventListener('click',()=>{if(confirm('清除本设备的滚球观察记录？')){ledger=[];save();paintLedger()}});
paintLedger();paintSnapshot();
})(globalThis);
