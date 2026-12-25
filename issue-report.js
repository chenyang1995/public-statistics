/* Read-only completed-issue report. No candidate generation, no new data sharing. */
(function(root){
'use strict';
const sizes=[5,10,50,100,300,500,800];
const valid=r=>r&&typeof r.issue==='string'&&/^\d{7}$/.test(r.issue)&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Array.isArray(r.n)&&r.n.length===3&&r.n.every(n=>Number.isInteger(n)&&n>=0&&n<=9);
const shape=n=>['豹子','组三','组六'][new Set(n).size-1];
function report(r){
 if(!valid(r))return null;
 const [a,b,c]=r.n,s=a+b+c,p=[Math.abs(a-b),Math.abs(a-c),Math.abs(b-c)],span=Math.max(a,b,c)-Math.min(a,b,c);
 const rows=[
 ['独胆 / 双胆','—','未冻结'],['和值 / 合值',s+' / '+s%10,'已计算'],
 ['组三 / 组六',shape(r.n),'已核对'],['断组 / 杀码','—','待验证'],
 ['两码差',p.join(' / '),'已计算'],['跨度',String(span),'已计算'],
 ['百位5码','—','未冻结'],['组选50注','—','未冻结']
 ];
 return {issue:r.issue,date:r.date,result:r.n.join(''),shape:shape(r.n),sum:s,rows,
 coverage:sizes.map(k=>({size:k,label:k===800?'800底':k+'注',status:'未冻结',hit:null}))};
}
function reportText(r){if(!r)return '';return [r.date+' · 第'+r.issue+'期 · 已开奖 '+r.result,'研究项目｜本期复盘｜记录状态',...r.rows.map(x=>x.join('｜')),'历史覆盖记录：'+r.coverage.map(x=>x.label+' '+x.status).join('；'),'仅复制已开奖事实及历史复盘状态，不生成下一期号码。'].join('\n')}
function normalizedDraws(draws){if(!Array.isArray(draws))return [];const seen=new Set(),out=[];for(const r of draws){if(!valid(r)||seen.has(r.issue))continue;seen.add(r.issue);out.push({issue:r.issue,date:r.date,n:r.n.slice()})}return out.sort((a,b)=>b.issue.localeCompare(a.issue)).slice(0,30)}
if(typeof module!=='undefined'&&module.exports){module.exports={report,reportText,normalizedDraws};return}
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
const panel=$('issueReport');if(!panel)return;
const select=$('reportIssue'),body=$('reportRows'),covers=$('reportCoverage'),status=$('reportStatus');
let draws=[],active=null;
function paint(){
 active=report(draws.find(d=>d.issue===select.value)||draws[0]);body.replaceChildren();covers.replaceChildren();
 if(!active){status.textContent='暂无可核对的历史开奖';$('reportTitle').textContent='—';$('reportResult').textContent='—';$('reportCopy').disabled=true;$('reportExport').disabled=true;return}
 $('reportTitle').textContent=active.date+' · 第'+active.issue+'期';
 $('reportResult').textContent=active.result+' · '+active.shape+' · 和值 '+active.sum;
 for(const item of active.rows){const tr=node('tr','');for(let i=0;i<item.length;i++){const td=node('td',item[i]);if(i===1)td.className=item[i]==='—'?'muted':'report-gold';if(i===2)td.className=item[i].startsWith('已')?'report-ok':'muted';tr.append(td)}body.append(tr)}
 for(const item of active.coverage){const box=node('div','');box.className='report-band';box.append(node('strong',item.label),node('small',item.status));covers.append(box)}
 $('reportCopy').disabled=false;$('reportExport').disabled=false;
 status.textContent='未冻结项目留空，不补造号码。';
}
function update(list){
 const next=normalizedDraws(list);if(!next.length)return;
 const oldLatest=draws[0]?.issue,old=select.value;draws=next;
 select.replaceChildren(...draws.map(v=>{const o=node('option',v.date+' · 第'+v.issue+'期');o.value=v.issue;return o}));
 // Latest-following view advances on refresh, a selected older issue remains selected if still available.
 if(old&&old!==oldLatest&&draws.some(r=>r.issue===old))select.value=old;else select.value=draws[0].issue;
 paint();
}
const initial=Array.from(document.querySelectorAll('#drawHistory tbody tr')).map(tr=>{const [issue,md,n]=Array.from(tr.querySelectorAll('td'),x=>x.textContent.trim());return {issue,date:issue?.slice(0,4)+'-'+md,n:n?.split('').map(Number)}})
select.addEventListener('change',paint);
root.addEventListener('fc3d-public-draws',e=>update(e.detail));
$('reportCopy').addEventListener('click',async()=>{if(!active)return;const txt=reportText(active);try{if(!navigator.clipboard||!navigator.clipboard.writeText)throw Error('unavailable');await navigator.clipboard.writeText(txt);status.textContent='已复制历史复盘报告。'}catch{const el=node('textarea',txt);el.value=txt;el.setAttribute('aria-label','可手动复制的历史报告');status.replaceChildren(el);el.focus();el.select()}});
$('reportExport').addEventListener('click',()=>{if(!active)return;const url=URL.createObjectURL(new Blob([reportText(active)],{type:'text/plain;charset=utf-8'}));const a=node('a','');a.href=url;a.download=active.issue+'-历史复盘.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status.textContent='已发起历史报告导出。'});
update(initial);
})(globalThis);
