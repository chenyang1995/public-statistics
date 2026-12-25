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
const MARKET_LAYOUT=[
 ['胜平负 1X2',['主胜','平','客胜']],
 ['让球',['主队','客队']],
 ['总进球',['大','小']],
 ['角球',['大','小']],
 ['半场胜平负',['主胜','平','客胜']],
 ['正确比分',['主胜比分','平局比分','客胜比分']],
 ['双方进球',['是','否']],
 ['主队进球数',['大','小']],
 ['客队进球数',['大','小']],
 ['总进球单双',['单','双']],
 ['主队角球',['大','小']],
 ['客队角球',['大','小']],
 ['其他盘口',[]]
];
function marketCategory(name){
 const n=String(name).toLowerCase(),home=/home|主队/.test(n),away=/away|客队/.test(n),corner=/corner|角球/.test(n),first=/first half|1st half|半场/.test(n),winner=/winner|match result|1x2|胜平负/.test(n);
 if(/correct score|正确比分|精确比分/.test(n))return '正确比分';
 if(/both teams|both team|双方进球/.test(n))return '双方进球';
 if(corner)return home?'主队角球':away?'客队角球':'角球';
 if(first&&winner)return '半场胜平负';
 if(/handicap|spread|让球/.test(n))return '让球';
 if(/odd.?even|单双/.test(n))return '总进球单双';
 if(/goals|over\/under|total|总进球/.test(n))return home?'主队进球数':away?'客队进球数':'总进球';
 if(winner)return '胜平负 1X2';
 return '其他盘口';
}
if(typeof module!=='undefined'&&module.exports){module.exports={ingest,summary,marketCategory,MARKET_LAYOUT};return}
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
function paintList(){
 const host=$('rollingList');host.replaceChildren();
 const unique=new Set(sessions.map(s=>s.fixtureId));
 $('rollingCount').textContent=unique.size+'场';
 if(!sessions.length){const p=el('p','暂无已接入赛事');p.className='muted';host.append(p);return}
 const selected=Number($('replayMatch').value);
 const latest=new Set();
 for(let i=0;i<sessions.length;i++){
  const s=sessions[i];if(latest.has(s.fixtureId)&&i!==selected)continue;latest.add(s.fixtureId);if(latest.size>30&&i!==selected)continue;
  const btn=el('button');btn.className='rolling-fixture';btn.type='button';btn.setAttribute('aria-pressed',String(i===selected));
  btn.append(el('b',s.home+' VS '+s.away),el('strong',s.score),el('small',s.league+' · '+(s.elapsed===null?'—':s.elapsed+'′')+' · '+s.status));
  btn.addEventListener('click',()=>{$('replayMatch').value=String(i);paintSnapshot()});
  host.append(btn);
 }
}
function paintSnapshot(){
 paintList();const out=$('replayOffers');out.replaceChildren();const s=sessions[Number($('replayMatch').value)];
 const board=el('article');board.className='rolling-board';
 const meta=el('div');meta.className='rolling-meta';meta.append(el('span',s?s.league+' · '+(s.elapsed===null?'—':s.elapsed+'′'):'联赛 · —'),el('span',s?s.status:'待接入数据'));
 const score=el('div');score.className='rolling-score';score.append(el('b',s?s.home:'主队'),el('strong',s?s.score:'— : —'),el('b',s?s.away:'客队'));
 const stamp=el('div');stamp.className='rolling-meta';stamp.append(el('span',s?'采集 '+s.time:'数据源未连接'),el('span',s?(s.valid?'快照质量通过':'仅展示'):'盘口未载入'));
 board.append(meta,score,stamp);
 const buckets=Object.fromEntries(MARKET_LAYOUT.map(([key])=>[key,[]]));
 if(s)for(const q of s.quotes.slice(0,300))buckets[marketCategory(q.market)].push(q);
 const direct=new Set(['胜平负 1X2','让球','总进球','角球','正确比分','双方进球']);
 const more=el('details');more.className='rolling-more';more.append(el('summary','更多盘口（'+(MARKET_LAYOUT.length-direct.size)+'类）'));
 for(const [category,labels] of MARKET_LAYOUT){
  const quotes=buckets[category];const detail=el('section');detail.className='rolling-market';
  const title=el('h3',category);title.className='market-title';detail.append(title);
  const grid=el('div');grid.className='quote-grid'+(labels.length===2?' cols-2':'');
  if(quotes.length){
   for(const q of quotes){
    const button=el('button');button.className='rolling-quote';button.type='button';button.disabled=!q.usable;
    button.append(el('span',q.value),el('b',q.price.toFixed(2)),el('small',q.suspended?'已暂停':q.usable?q.market:'待核验'));
    button.addEventListener('click',()=>root.PaperReview?.select(s,q));grid.append(button);
   }
  }else if(labels.length){
   for(const label of labels){const button=el('button');button.type='button';button.disabled=true;button.className='rolling-quote';button.append(el('span',label),el('b','—'));grid.append(button)}
  }else grid.append(el('small','暂无盘口'));
  detail.append(grid);(direct.has(category)?board:more).append(detail);
 }
 board.append(more);out.append(board);
}
$('rollingViewTicket').addEventListener('click',()=>{location.hash='paper'});
$('replayFiles').addEventListener('change',async e=>{
 const files=Array.from(e.target.files||[]);if(!files.length)return;if(files.length>30||files.some(f=>f.size>5*1024*1024))return $('replayStatus').textContent='每次最多30个、每个文件不超过5MB。';
 try{const docs=await Promise.all(files.map(async f=>JSON.parse(await f.text())));const result=ingest(docs);sessions=result.sessions;const picker=$('replayMatch');picker.replaceChildren();sessions.forEach((s,i)=>{const o=el('option',s.home+' VS '+s.away+' · '+s.elapsed+'′ · '+s.time);o.value=String(i);picker.append(o)});$('replayStatus').textContent='配对快照 '+sessions.length+' 条，需检查 '+result.errors.length+' 项。'+result.errors.slice(0,3).join('；');paintSnapshot()}catch{$('replayStatus').textContent='文件读取失败，未载入数据。'}
});
$('replayMatch').addEventListener('change',paintSnapshot);
$('replayClear').addEventListener('click',()=>{if(confirm('清除本设备的滚球观察记录？')){ledger=[];save();paintLedger()}});
paintLedger();paintSnapshot();
})(globalThis);
