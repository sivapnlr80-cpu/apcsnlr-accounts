const HEADS={diary:['Diary Collections - New','income'],diary_old:['Diary Collections - Old','income'],sale:['Sales - Bags','income'],sale_diary:['Sales - Diaries','income'],rent_room:['Room Rent','income'],rent_apgb:['APGB Rent','income'],interest:['Interest on Investment','income'],other_income:['Other Income','income'],
contingent:['Contingent Expenses','expense'],meeting:['Meeting Expenses','expense'],transport:['Transport & Labour','expense'],felicitation:['Felicitation Expenses','expense'],diary_dues:['Diary Payment (AP Coop. Service Assn.)','expense'],bags:['Bags Purchase','expense'],rent_share:['Rent Share (Dist. Coop. ECCS)','expense'],electricity:['Electricity Charges Share','expense'],property_tax:['Property Tax Share','expense'],prof_tax:['Professional Tax Share','expense'],maintenance:['Premises Maintenance','expense'],
ncub:['Current A/c. NCUB','bank'],apgb:['Current A/c. APGB','bank'],fd:['Fixed Deposit / Investment - APGB','asset'],debtors:['Sundry Debtors / Advances','asset'],creditors:['Sundry Creditors','liability']};
const ICONS={diary:'📔',diary_old:'📒',sale:'🛍️',sale_diary:'📚',rent_room:'🏠',rent_apgb:'🏦',interest:'📈',other_income:'➕',contingent:'🧾',meeting:'👥',transport:'🚚',felicitation:'🏵️',diary_dues:'📤',bags:'👜',rent_share:'🏢',electricity:'💡',property_tax:'🏛️',prof_tax:'🪪',maintenance:'🛠️'};
const TYPES={income:'Income',expense:'Expense',bank:'Bank',asset:'Asset',liability:'Liability'};
const VIEWS={home:'Dashboard',add:'+ Entry',daybook:'Day Book',ledger:'Ledger',rp:'Receipts & Payments',pl:'Income & Expenditure',bs:'Balance Sheet',trial:'Trial Balance',heads:'Settings'};
const MENU=['home','add','diary','daybook','reports','heads'],REPORTS=['ledger','rp','pl','bs','trial'];
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const num=v=>Number.isFinite(+v)?+v:0;
const fmt=v=>num(v).toLocaleString('en-IN',{maximumFractionDigits:2});
const iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const dmy=s=>s.split('-').reverse().join('-');
const today=iso(new Date());
const fy=()=>{const [y,m]=today.split('-').map(Number);return (m<4?y-1:y)+'-04-01'};
const amt=e=>num(e.c)+num(e.b);

let canWrite=false,isAdmin=false,isGuest=false,isEmp=false,isReader=false,isMaker=false,mine=new Set(),makerLog=[],waiting={},passkeys=[],challenge='',challengeAt=0,me='',rows={},cfg={open:{},heads:{},lock:'',enc:null},ready=false,key=null,users=[],logins=[],changes=[],requests=[],summary=null,asked=false,role='',viewAs='';
const ROLE={admin:'Administrator',editor:'Editor',maker:'Maker',viewer:'EC member',reader:'Viewer',employee:'Member',guest:'Guest'};
// Roles an admin can give. 'viewer' is the stored name of an EC member, 'reader' of a Viewer.
const GIVE=[['employee','Member','yearly summary, news'],['viewer','EC Member','all accounts and meetings'],['reader','Viewer','all accounts, no meetings'],['maker','Maker','entries and new heads'],['editor','Editor','can enter'],['admin','Admin','everything']];
const roleOpts=(sel,info)=>GIVE.map(([k,n,i])=>`<option value="${k}"${k===sel?' selected':''}>${n}${info?` (${i})`:''}</option>`).join('');
// An admin can look at the pages as another role does; nothing can be saved meanwhile.
function setRole(){
  const r=role==='admin'&&viewAs||role;
  canWrite=r==='admin'||r==='editor';isAdmin=r==='admin';isEmp=r==='employee';isGuest=r==='guest';isReader=r==='reader';isMaker=r==='maker';
}
let ui={pass:new Set(),from:fy(),to:today,head:'diary',pick:new Set(),pickOpen:false,detail:false,kind:'R',sec:'open',mode:'cash',bulk:false,edit:null,draft:{}};

// Heads that can have sub-heads: a sub-head is a saved head with g, listed right after its group.
const SUBS=['creditors','debtors'];
const heads=()=>{
  const own=Object.entries(cfg.heads||{}),out={};
  for(const k in HEADS){out[k]=HEADS[k];if(SUBS.includes(k))for(const [id,v] of own)if(v.g===k)out[id]=[`${HEADS[k][0]} - ${v.n}`,HEADS[k][1]]}
  for(const [id,v] of own)if(!out[id])out[id]=[v.n,v.t];
  return out;
};
async function addSub(g,n){
  n=n.trim();
  if(!n) throw Error('enter the sub-head name');
  if(Object.values(cfg.heads||{}).some(v=>v.g===g&&v.n.toLowerCase()===n.toLowerCase())) throw Error('this sub-head is already there');
  return addHead({n,t:HEADS[g][1],g});
}
async function addHead(h){
  noPreview();
  const id='u'+newId();
  await api('head',{head:{id,...h}});
  cfg.heads={...cfg.heads,[id]:h};
  return id;
}
// A transfer is a pair of entries between two heads, with no cash or bank in it.
const isTransfer=e=>!!e.k&&!kept().some(q=>q.k===e.k&&htype(q.h)==='bank');
const hname=k=>(heads()[k]||[k])[0];
const htype=k=>(heads()[k]||[k,'expense'])[1];
// A Maker's entry (x is 2) stays out of the accounts until an admin passes it.
const waits=e=>num(e.x)===2,kept=()=>Object.values(rows).filter(e=>!e.x||waits(e));
const all=()=>Object.values(rows).filter(e=>!e.x).sort((a,b)=>String(a.d).localeCompare(b.d)||b.s.localeCompare(a.s));
const between=(f,t)=>all().filter(e=>e.d>=f&&e.d<=t);
const cashAt=(d,inc)=>all().filter(e=>inc?e.d<=d:e.d<d).reduce((s,e)=>s+(e.s==='R'?1:-1)*num(e.c),num(cfg.open.cash));
function balances(to){
  const r={};
  for(const k in heads()) r[k]=['bank','asset','liability'].includes(htype(k))?num(cfg.open[k]):0;
  for(const e of all()) if(e.d<=to){
    const debit=['bank','asset','expense'].includes(htype(e.h));
    r[e.h]=(r[e.h]||0)+((e.s==='P')===debit?1:-1)*amt(e);
  }
  return r;
}
const periodNet=(f,t)=>{const r={};for(const e of between(f,t)){const ty=htype(e.h);if(ty==='income'||ty==='expense')r[e.h]=(r[e.h]||0)+((e.s==='R')===(ty==='income')?1:-1)*amt(e)}return r};

const dayBefore=d=>{const p=new Date(d);p.setDate(p.getDate()-1);return iso(p)};
const openingCapital=()=>num(cfg.open.cash)+Object.keys(heads()).reduce((s,k)=>s+(['bank','asset'].includes(htype(k))?1:htype(k)==='liability'?-1:0)*num(cfg.open[k]),0);
function toast(t,stay){const m=$('msg');m.textContent=t;m.style.display='block';clearTimeout(toast.h);if(!stay)toast.h=setTimeout(()=>m.style.display='none',3500)}
// Guests and employees are not sent the books, so they have the first page only.
// A Maker enters and adds heads, but changes only that Maker's own entries. canWrite covers the diary lists too.
const canEnter=()=>canWrite||isMaker,canHead=()=>isAdmin||isMaker;
const canChange=e=>e.d>cfg.lock&&(canWrite||isMaker&&waits(e)&&mine.has(e.id));
const limited=()=>isGuest||isEmp;
const allowed=v=>limited()?v==='home':(canEnter()||!['add','daybook','heads'].includes(v))&&!(v==='meet'&&(isReader||isMaker));
const view=()=>{const v=location.hash.slice(1);return VIEWS[v]&&allowed(v)?v:'home'};
const table=(head,rows,ncols=[])=>`<div class="scroll"><table><tr>${head.map((h,i)=>`<th class="${ncols.includes(i)?'n':''}">${h}</th>`).join('')}</tr>${rows.map(r=>`<tr class="${r.cls||''}">${r.map((c,i)=>`<td class="${ncols.includes(i)?'n':''}">${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
const row=(c,cls)=>Object.assign(c,{cls});
const range=(one)=>`<div class="row">${one?'':`<label>From<input type="date" data-ui="from" value="${ui.from}"></label>`}<label>${one?'As on':'To'}<input type="date" data-ui="to" value="${ui.to}"></label><button type="button" class="pri" data-act="show">Show</button>${['xlsx','pdf'].map(k=>`<button data-act="${k}">Download ${k==='pdf'?'PDF':'Excel'}</button>`).join('')}</div>`;
const headOpts=(sel,order)=>order.map(t=>`<optgroup label="${TYPES[t]}">${Object.entries(heads()).filter(([,v])=>v[1]===t).map(([k,v])=>`<option value="${esc(k)}" ${k===sel?'selected':''}>${esc(v[0])}</option>`).join('')}</optgroup>`).join('');

const when=t=>t?new Date(+t).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'-';
let sheet=[],days=[],ledgers=[];
function ledgerData(h){
  const cash=h==='cash',debit=cash||['bank','asset','expense'].includes(htype(h));
  const prev=new Date(ui.from);prev.setDate(prev.getDate()-1);
  let bal=cash?cashAt(ui.from):['bank','asset','liability'].includes(htype(h))?balances(iso(prev))[h]||0:0;
  const data=[['','Opening balance','','',bal]];
  for(const e of between(ui.from,ui.to).filter(e=>cash?num(e.c):e.h===h)){const v=cash?num(e.c):amt(e);bal+=cash?(e.s==='R'?v:-v):((e.s==='P')===debit?1:-1)*v;data.push([dmy(e.d),e.p,e.s==='R'?v:'',e.s==='P'?v:'',bal])}
  return data;
}
const ledgerSheet=(h,data=ledgerData(h))=>[['Ledger',h==='cash'?'Cash Book':hname(h)],['Date','Particulars','Receipt','Payment','Balance'],...data];
const V={
add(){
  const d=ui.draft,k=ui.kind,T=k==='T',date=d.d||today;
  const main=k==='R'?'income':'expense',others=k==='R'?['liability','asset','bank']:['asset','liability','bank'];
  const h=d.h&&heads()[d.h]?d.h:k==='R'?'diary':'contingent',inMain=htype(h)===main;
  const chips=(key,items)=>`<div class="chips">${items.map(([v,l])=>`<button type="button" data-set="${key}" data-v="${v}" class="${String(ui[key])===String(v)?'on':''}">${l}</button>`).join('')}</div>`;
  const banks=Object.entries(heads()).filter(([,v])=>v[1]==='bank').map(([key,v])=>`<option value="${esc(key)}" ${d.bank===key?'selected':''}>${esc(v[0])}</option>`).join('');
  const tiles=Object.entries(heads()).filter(([,v])=>v[1]===main).map(([key,v])=>`<button type="button" data-head="${esc(key)}" class="${key===h?'on':''}" aria-pressed="${key===h}"><i>${ICONS[key]||'🏷️'}</i>${esc(v[0])}</button>`).join('');
  const rest=others.map(t=>`<optgroup label="${TYPES[t]}">${Object.entries(heads()).filter(([,v])=>v[1]===t).map(([key,v])=>`<option value="${esc(key)}" ${key===h?'selected':''}>${esc(v[0])}</option>`).join('')}</optgroup>`).join('');
  // Sundry heads and their sub-heads come first, then the other heads.
  const under=g=>[g,...Object.entries(cfg.heads||{}).filter(([,v])=>v.g===g).map(([id])=>id)],opt=key=>key===h?'':`<option value="${esc(key)}" ${d.th===key?'selected':''}>${esc(hname(key))}</option>`;
  const sundry=SUBS.flatMap(under),fresh=SUBS.find(g=>d.th==='+'+g);
  const transfer=()=>`<label>Transfer head<select id="th" required><option value="">- choose head -</option>${SUBS.map(g=>`<optgroup label="${HEADS[g][0]}">${under(g).map(opt).join('')}${canHead()?`<option value="+${g}" ${fresh===g?'selected':''}>+ New sub-head in ${HEADS[g][0]}</option>`:''}</optgroup>`).join('')}${['liability','asset','income','expense'].map(t=>[t,Object.keys(heads()).filter(key=>htype(key)===t&&!sundry.includes(key)).map(opt).join('')]).filter(x=>x[1]).map(([t,o])=>`<optgroup label="${TYPES[t]}">${o}</optgroup>`).join('')}</select></label>${fresh?`<label>New sub-head in ${HEADS[fresh][0]}<input id="subn" value="${esc(d.subn)}" placeholder="Name of the person or firm"></label><p><button type="button" class="pri" data-act="addsub">Add sub-head</button></p>`:''}`;
  const day=(v,l)=>`<button type="button" data-day="${v}" class="${date===v?'on':''}">${l}</button>`;
  const yesterday=iso(new Date(Date.now()-864e5));
  const tod=between(today,today),total=s=>tod.filter(e=>e.s===s).reduce((t,e)=>t+amt(e),0);
  const recent=all().slice().sort((a,b)=>String(b.d).localeCompare(a.d)||String(b.id).localeCompare(a.id)).slice(0,6);
  return `<div class="entry kind-${k}">
  ${ui.edit?'':`<div class="sum"><div><span>Cash in hand</span><b>₹${fmt(cashAt('9999',true))}</b></div><div><span>Today in</span><b class="in">₹${fmt(total('R'))}</b></div><div><span>Today out</span><b class="out">₹${fmt(total('P'))}</b></div></div>`}
  <form class="card" id="form">${ui.edit?'<h3>Edit entry</h3>':`<div class="kinds">${[['R','↓ Money In','Receipt'],['P','↑ Money Out','Payment'],['T','⇄ Cash ↔ Bank','Deposit / Withdraw']].map(([v,l,m])=>`<button type="button" data-set="kind" data-v="${v}" class="${k===v?'on':''}"><b>${l}</b><small>${m}</small></button>`).join('')}</div>`}
  ${ui.bulk&&!T&&!ui.edit?'':`<label class="amount">Amount<span><em>₹</em><input type="number" id="a" inputmode="decimal" min="0.01" step="0.01" placeholder="0" value="${esc(d.a)}" required></span></label>`}
  ${T?`<label>What are you doing?<select id="dir"><option value="P">Deposit cash into bank</option><option value="R" ${d.dir==='R'?'selected':''}>Withdraw cash from bank</option></select></label><label>Bank<select id="bank">${banks}</select></label>`
  :`<h4>${k==='R'?'Received for':'Spent on'}</h4><div class="tiles">${tiles}</div><input type="hidden" id="h" value="${esc(h)}">
  <label>Other account<select id="otherh"><option value="">${inMain?'- choose only if not listed above -':'-'}</option>${rest}</select></label>
  ${k==='R'&&!ui.bulk&&(h==='diary'||h==='diary_old')?`<label>Diary society / member<select id="m"><option value="">-</option>${[...new Set([+today.slice(0,4),+today.slice(0,4)+1,DV.year,diary[d.m]?.y].filter(Boolean))].flatMap(parties).filter(r=>(!isLocked(r.y)||r.id===d.m)&&r.t!=='sale'&&r.t!=='free').sort((a,b)=>a.n.localeCompare(b.n)||a.y-b.y).map(r=>`<option value="${esc(r.id)}" ${d.m===r.id?'selected':''}>${esc(r.n)} (${esc(r.sub)}) - ${r.y}</option>`).join('')}</select></label>`:''}
  ${ui.edit?'':`<h4>${k==='R'?'Received by':'Paid by'}</h4>`+chips('mode',[['cash','💵 Cash'],['bank','🏦 Bank / Cheque / UPI'],['transfer','🔁 Transfer']])}
  ${ui.mode==='bank'&&!ui.edit?`<label>Bank<select id="bank">${banks}</select></label>`:ui.mode==='transfer'&&!ui.edit?transfer():''}`}
  <h4>Date</h4><div class="chips">${day(today,'Today')}${day(yesterday,'Yesterday')}<input type="date" id="d" aria-label="Date" value="${esc(date)}" required></div>
  ${ui.bulk&&!T&&!ui.edit?`<label>One per line: name then amount<textarea id="lines" placeholder="Kavali PACS 1500">${esc(d.lines)}</textarea></label>`
  :`<label>Note / name<input id="p" list="names" value="${esc(d.p)}" placeholder="Member, society or details"></label><datalist id="names">${[...new Set(all().map(e=>e.p))].map(p=>`<option value="${esc(p)}">`).join('')}</datalist>`}
  ${T||ui.edit?'':`<p><button type="button" class="link" data-set="bulk" data-v="${!ui.bulk}">${ui.bulk?'← Single entry':'+ Add many names at once'}</button></p>`}
  <div class="save"><button class="pri">${ui.edit?'Update':k==='R'?'Save money in':k==='P'?'Save money out':'Save transfer'}</button>${ui.edit?'<button type="button" data-act="cancel">Cancel</button>':''}</div></form>
  ${ui.edit?'':makerWaits()}${ui.edit||!recent.length?'':`<div class="card"><h3>Recent entries</h3><ul class="recent">${recent.map(e=>`<li><i>${ICONS[e.h]||'🏷️'}</i><div><b>${esc(e.p)}</b><small>${esc(hname(e.h))} · ${dmy(e.d)}${num(e.b)?isTransfer(e)?' · Transfer':' · Bank':''}</small></div><strong class="${e.s==='R'?'in':'out'}">${e.s==='R'?'+':'−'}₹${fmt(amt(e))}</strong><span>${canChange(e)?`<button type="button" data-edit="${esc(e.id)}" aria-label="Edit">✎</button><button type="button" data-del="${esc(e.id)}" aria-label="Delete">✕</button>`:''}</span></li>`).join('')}</ul><p><a href="#daybook">See all in Day Book →</a></p></div>`}</div>`;
},
daybook(){
  const es=between(ui.from,ui.to);
  // A diary receipt shows the society or member it came from.
  const from=e=>{const r=diary[e.m];if(!r)return e.p;const n=`${r.n} (${r.t==='member'?officeName(r.sub):r.sub})`;return e.p===r.n||e.p===hname(e.h)?n:`${n} - ${e.p}`};
  let tot=[0,0,0,0];
  const vno={},cnt={};for(const e of all()){const y=+e.d.slice(0,4)-(+e.d.slice(5,7)<4),c=y+e.s;cnt[c]=(cnt[c]||0)+1;vno[e.id]=e.s+'-'+cnt[c]}
  const lines=es.map(e=>{const i=e.s==='R'?0:2;tot[i]+=num(e.c);tot[i+1]+=num(e.b);
    const v=[0,1,2,3].map(j=>j===i&&num(e.c)?fmt(e.c):j===i+1&&num(e.b)?fmt(e.b):'');
    return [dmy(e.d),vno[e.id],esc(from(e)),esc(hname(e.h)),...v,canChange(e)?`<button data-edit="${esc(e.id)}" aria-label="Edit">✎</button> <button data-del="${esc(e.id)}" aria-label="Delete">✕</button>`:'']});
  const op=cashAt(ui.from),cl=cashAt(ui.to,true);
  sheet=[['Day Book',dmy(ui.from),'to',dmy(ui.to)],['Date','Voucher','Particulars','Head','Receipt Cash','Receipt Bank / Transfer','Payment Cash','Payment Bank / Transfer'],...es.map(e=>[dmy(e.d),vno[e.id],from(e),hname(e.h),e.s==='R'?num(e.c):'',e.s==='R'?num(e.b):'',e.s==='P'?num(e.c):'',e.s==='P'?num(e.b):'']),['','','Total','',...tot],['','','Opening cash',op],['','','Closing cash',cl]];
  const dates=[...new Set(es.map(e=>e.d))];
  days=(dates.length?dates:[ui.to]).map(d=>{
    const t=[0,0,0,0],list=es.filter(e=>e.d===d).map(e=>{const i=e.s==='R'?0:2,v=['','','',''];v[i]=num(e.c);v[i+1]=num(e.b);t[i]+=v[i];t[i+1]+=v[i+1];return{p:`${from(e)} (${hname(e.h)})`,v}});
    return{date:dmy(d),list,t,op:cashAt(d),cl:cashAt(d,true)};
  });
  return range()+`<div class="card"><p>Opening cash <b>₹${fmt(op)}</b> · Closing cash <b>₹${fmt(cl)}</b></p>${table(['Date','Vch','Particulars','Head','Rcpt Cash','Rcpt Bank / Transfer','Pay Cash','Pay Bank / Transfer',''],[...lines,row(['','','Total','',...tot.map(fmt),''],'t')],[4,5,6,7])}</div>`;
},
ledger(){
  const h=ui.head;
  const active=new Set(between(ui.from,ui.to).map(e=>e.h)),list=['cash',...Object.keys(heads()).filter(k=>active.has(k)||num(cfg.open[k]))];
  const picks=`<details class="card pick" ${ui.pickOpen?'open':''}><summary>Bulk download (${list.filter(k=>ui.pick.has(k)).length} selected)</summary><label><input type="checkbox" data-pick="*" ${list.every(k=>ui.pick.has(k))?'checked':''}> <b>Select all</b></label><div class="grid">${list.map(k=>`<label><input type="checkbox" data-pick="${esc(k)}" ${ui.pick.has(k)?'checked':''}> ${esc(k==='cash'?'Cash Book':hname(k))}</label>`).join('')}</div><div class="row"><button data-act="bulkxlsx">Download selected (Excel)</button><button data-act="bulkpdf">Download selected (PDF)</button></div></details>`;
  const lname=k=>k==='cash'?'Cash Book':hname(k),shown=h==='all'?list:[h];
  ledgers=shown.map(k=>ledgerSheet(k));sheet=ledgers[0];
  const card=(sh,k)=>`<div class="card">${h==='all'?`<h3>${esc(lname(k))}</h3>`:''}${table(['Date','Particulars','Receipt','Payment','Balance'],sh.slice(2).map(r=>[r[0],esc(r[1]),r[2]===''?'':fmt(r[2]),r[3]===''?'':fmt(r[3]),fmt(r[4])]),[2,3,4])}</div>`;
  return `<div class="row"><label>Head<select data-ui="head"><option value="all" ${h==='all'?'selected':''}>All</option><option value="cash" ${h==='cash'?'selected':''}>Cash Book</option>${headOpts(h,Object.keys(TYPES))}</select></label></div>`+range()+picks+ledgers.map((sh,i)=>card(sh,shown[i])).join('');
},
rp(){
  const es=between(ui.from,ui.to);
  const side=s=>{const g={};for(const e of es.filter(e=>e.s===s))(g[e.h]=g[e.h]||[]).push(e);
    const order=Object.keys(heads());
    return Object.keys(g).sort((a,b)=>order.indexOf(a)-order.indexOf(b)).map((k,i)=>({n:i+1,name:hname(k),total:g[k].reduce((t,e)=>t+amt(e),0),items:ui.detail?g[k]:[]}))};
  const R=side('R'),P=side('P'),op=cashAt(ui.from),cl=cashAt(ui.to,true);
  const tr=R.reduce((s,x)=>s+x.total,0),tp=P.reduce((s,x)=>s+x.total,0);
  const lines=a=>a.flatMap(x=>[[x.n,x.name,x.total],...x.items.map(e=>['',`${dmy(e.d)}  ${e.p}`,amt(e),1])]);
  const L=lines(R),M=lines(P),foot=(t,o,l)=>[['','Total',t],['',l,o],['','Grand Total',t+o]];
  const title=`Receipts & Payments for the period from ${dmy(ui.from)} to ${dmy(ui.to)}`;
  sheet=[[title],[],['Sl. No.','Receipts','Amount Rs.','','Sl. No.','Payments','Amount Rs.'],
    ...Array.from({length:Math.max(L.length,M.length)},(_,i)=>[...(L[i]||['','','']).slice(0,3),'',...(M[i]||['','','']).slice(0,3)])];
  const FL=foot(tr,op,'Opening Balance'),FP=foot(tp,cl,'Closing Balance');
  FL.forEach((f,i)=>sheet.push([...f,'',...FP[i]]));
  const tbl=(name,a,f)=>`<div class="card"><h3>${name}</h3>${table(['#','Particulars','Amount ₹'],[...a.map(r=>row([r[0],esc(r[1]),fmt(r[2])],r[3]?'s':'')),...f.map((r,i)=>row([r[0],r[1],fmt(r[2])],i===1?'':'t'))],[2])}</div>`;
  const diff=tr+op-tp-cl;
  return range()+`<div class="row"><button data-set="detail" data-v="${!ui.detail}">${ui.detail?'Summary view':'Detailed view'}</button></div><h3>${title}</h3>${Math.abs(diff)>.5?`<p class="out">Bank column not tallied by ₹${fmt(diff)}. Check bank entries in Day Book.</p>`:''}<div class="two">${tbl('Receipts',L,FL)}${tbl('Payments',M,FP)}</div>`;
},
pl(){
  const net=periodNet(ui.from,ui.to);
  const side=t=>Object.entries(net).filter(([k])=>htype(k)===t).map(([k,v])=>[hname(k),v]);
  const I=side('income'),E=side('expense'),ti=I.reduce((s,x)=>s+x[1],0),te=E.reduce((s,x)=>s+x[1],0),s=ti-te;
  sheet=[['Income & Expenditure Account',dmy(ui.from),'to',dmy(ui.to)],['Income','Amount'],...I,['Total Income',ti],[],['Expenditure','Amount'],...E,['Total Expenditure',te],[],[s>=0?'Surplus':'Deficit',Math.abs(s)]];
  const tbl=(n,a,t)=>`<div class="card">${table([n,'₹'],[...a.map(x=>[esc(x[0]),fmt(x[1])]),row(['Total',fmt(t)],'t')],[1])}</div>`;
  return range()+`<div class="two">${tbl('Expenditure',E,te)}${tbl('Income',I,ti)}</div><div class="card big ${s>=0?'in':'out'}">${s>=0?'Surplus':'Deficit'} ₹${fmt(Math.abs(s))}</div>`;
},
bs(){
  const H=Object.keys(heads()),openCap=openingCapital();
  const at=(b,cash)=>({A:[['cash','Cash in hand',cash],...H.filter(k=>['bank','asset'].includes(htype(k))).map(k=>[k,hname(k),b[k]||0])],
    L:[['cap','Capital Fund (opening)',openCap],['sur','Surplus / (Deficit) to date',H.reduce((s,k)=>s+(htype(k)==='income'?1:htype(k)==='expense'?-1:0)*(b[k]||0),0)],...H.filter(k=>htype(k)==='liability').map(k=>[k,hname(k),b[k]||0])]});
  const O=at(balances(dayBefore(ui.from)),cashAt(ui.from)),C=at(balances(ui.to),cashAt(ui.to,true));
  const side=k=>C[k].map((x,i)=>[x[0],x[1],O[k][i][2],x[2]]).filter(x=>['cash','cap','sur'].includes(x[0])||x[2]||x[3]).map(x=>x.slice(1));
  const A=side('A'),L=side('L'),total=(list,i)=>list.reduce((s,x)=>s+x[i],0),ta=total(A,2),tl=total(L,2),oa=total(A,1),ol=total(L,1);
  const cols=[`Opening ${dmy(ui.from)}`,`Closing ${dmy(ui.to)}`];
  sheet=[['Balance Sheet from',dmy(ui.from),'to',dmy(ui.to)],['Liabilities',...cols],...L,['Total',ol,tl],[],['Assets',...cols],...A,['Total',oa,ta]];
  const tbl=(n,a,o,c)=>`<div class="card">${table([n,...cols.map(t=>t+' ₹')],[...a.map(x=>[esc(x[0]),fmt(x[1]),fmt(x[2])]),row(['Total',fmt(o),fmt(c)],'t')],[1,2])}</div>`;
  const neg=A.some(x=>x[2]<0)||L.slice(2).some(x=>x[2]<0);
  return range()+(neg?'<p class="out">Some balances are negative: enter bank / FD / creditor opening balances in “Heads & Opening”.</p>':'')+(Math.abs(ta-tl)>.5?`<p class="out">Difference ₹${fmt(ta-tl)}: a bank entry has no matching pair.</p>`:'')+`<div class="two">${tbl('Liabilities',L,ol,tl)}${tbl('Assets',A,oa,ta)}</div>`;
},
trial(){
  const H=Object.keys(heads()),b0=balances(dayBefore(ui.from)),b1=balances(ui.to),openCap=openingCapital();
  const split=(v,debit)=>[(v>=0)===debit?Math.abs(v):0,(v>=0)!==debit?Math.abs(v):0];
  const rows=[['Cash in hand',...split(cashAt(ui.from),true),...split(cashAt(ui.to,true),true)],
    ...H.filter(k=>b0[k]||b1[k]).map(k=>{const d=['bank','asset','expense'].includes(htype(k));return[hname(k),...split(b0[k]||0,d),...split(b1[k]||0,d)]}),
    ['Capital Fund',...split(openCap,false),...split(openCap,false)]];
  const T=[1,2,3,4].map(i=>rows.reduce((s,r)=>s+r[i],0));
  const cols=['Opening Dr','Opening Cr','Closing Dr','Closing Cr'];
  sheet=[['Trial Balance from',dmy(ui.from),'to',dmy(ui.to)],['Ledger',...cols],...rows,['Total',...T]];
  const show=v=>v?fmt(v):'';
  return range()+`<div class="card">${table(['Ledger',...cols.map(t=>t+' ₹')],[...rows.map(r=>[esc(r[0]),...r.slice(1).map(show)]),row(['Total',...T.map(fmt)],'t')],[1,2,3,4])}</div>`;
},
heads(){
  const dis=isAdmin?'':'disabled',log=['maker','🖊️','Maker log','Entries and heads by Makers'],keys=['keys','👆','Fingerprint / passkey','Use in place of the passphrase'];
  const secs=isMaker?[['heads','📒','Account heads','Add or view ledger heads'],keys,log]:[['open','💰','Opening balances','Cash, bank, assets, liabilities'],['heads','📒','Account heads','Add or view ledger heads'],['books','🔐','Backup & security','Lock date, passphrase, backup'],keys,...(isAdmin?[['news','📰','News','Home page news, with image'],['events','📅','Events','Upcoming, on the home page'],['meet','🗓️','Meeting','Agenda, minutes, resolutions'],['users','👥','Users','Add or remove sign-ins'],['ai','🤖','AI usage','Credits used and balance'],['log','🕘','Login log',`${logins.length} sign-ins recorded`],['pass','✅','Pass entries',`${vouchers().length} waiting`],log,['undo','↩️','Reverse entries','Added or deleted entries']]:[])];
  if(!secs.some(x=>x[0]===ui.sec)) ui.sec=secs[0][0];
  const pick=`<div class="opts">${secs.map(([k,i,t,info])=>`<button type="button" data-set="sec" data-v="${k}" class="${ui.sec===k?'on':''}" aria-pressed="${ui.sec===k}"><span>${i}</span><b>${t}</b><small>${info}</small></button>`).join('')}</div>`;
  const panes={
  open:()=>`<div class="card"><h3>Opening balances (before first entry)</h3>${table(['Ledger','Type','Opening ₹'],[['cash',['Cash in hand','asset']],...Object.entries(heads()).filter(([,v])=>['bank','asset','liability'].includes(v[1]))].map(([k,v])=>[esc(v[0]),TYPES[v[1]],`<input type="number" step="0.01" data-open="${esc(k)}" value="${num(cfg.open[k])}" ${dis}>`]))}</div>`,
  heads:()=>`<form class="card" id="newhead"><h3>New account head</h3><div class="row"><label>Name<input id="hn" required></label><label>Type<select id="ht">${Object.entries(TYPES).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}${SUBS.map(g=>`<option value="+${g}">Sub-head in ${HEADS[g][0]}</option>`).join('')}</select></label><button class="pri" ${canHead()?'':'disabled'}>Add</button></div></form>
  <div class="card"><h3>All heads</h3>${table(['Head','Type'],Object.values(heads()).map(v=>[esc(v[0]),TYPES[v[1]]||'']))}</div>`,
  books:()=>`${isAdmin?backupPane():''}<div class="card"><h3>Books & security</h3><p><button data-act="backup">Download full backup</button></p><p class="mu">Signed in: ${esc(me)}. </p>
  <div class="row"><label>Lock entries up to<input type="date" id="lock" value="${esc(cfg.lock)}" ${dis}></label></div>
  ${isAdmin?`<form id="pinf" class="row">${cfg.pinset?'<label>Previous passphrase<input type="password" id="oldpin" autocomplete="off" required></label>':''}<label>${cfg.pinset?'New passphrase':'Passphrase'} for entry and changes (${cfg.pinset?'ON':'OFF'}, 8+ characters)<input type="password" id="pin" autocomplete="new-password" minlength="8" required></label><button class="pri">${cfg.pinset?'Change':'Set'}</button></form>`:''}
  ${isAdmin?`<div class="row"><label>Import backup file<input type="file" id="imp" accept=".json"></label></div>
  ${cfg.enc?'<p>Encryption: ON (AES-256) <button data-act="decrypt">Turn off encryption</button></p>':all().length?'<p class="mu">Encryption: OFF. It can be turned on only before the first entry.</p>':'<form id="encf" class="row"><label>Passphrase (12+ characters)<input type="password" id="pass" autocomplete="new-password" minlength="12" required></label><button class="pri">Turn on encryption</button><p class="out">A lost passphrase cannot be recovered and the data becomes unreadable. Write it down safely. Type OK below to accept.</p><label>Confirm<input id="ok" required pattern="OK"></label></form>'}`:''}</div>`,
  log:()=>`<div class="card"><h3>Login log (last 200)</h3><p><button type="button" data-act="clearlog" class="danger" ${logins.length?'':'disabled'}>Clear log</button></p>${table(['Email','Login','Logout'],logins.map(l=>[esc(l.email),when(l.in),when(l.out)]))}</div>`,
  maker:makerPane,
  keys:keysPane,
  pass:passPane,
  undo:()=>`<div class="card"><h3>Added / deleted entries (last 100)</h3>${table(['When','By','Action','Entry date','Particulars','Head','₹',''],changes.filter(c=>rows[c.id]).map(c=>{const e=rows[c.id],add=c.action==='add';return [when(c.at),esc(c.by),add?'Added':'Deleted',dmy(e.d),esc(e.p),esc(hname(e.h)),fmt(amt(e)),waits(e)?'Waiting':!e.x===add?`<button type="button" data-undo="${esc(c.id)}">${add?'Delete':'Restore'}</button>`:'Reversed']}),[6])}</div>`,
  ai:aiPane,
  news:newsPane,
  events:eventsPane,
  meet:meetPane,
  users:()=>`<form class="card" id="adduser"><h3>Users</h3><div class="row"><label>Google email<input type="email" id="um" required></label><label>Role<select id="ur">${roleOpts('employee',true)}</select></label><button class="pri">Add / update</button></div>
  ${table(['Email','Role',''],users.map(u=>[esc(u.email),u.email===me?ROLE[u.role]||esc(u.role):`<select data-urole="${esc(u.email)}" aria-label="Role of ${esc(u.email)}">${GIVE.some(g=>g[0]===u.role)?'':'<option value="" selected disabled>Choose</option>'}${roleOpts(u.role)}</select>`,u.email===me?'':`<button type="button" data-udel="${esc(u.email)}" aria-label="Remove">✕</button>`]))}</form>`};
  return pick+panes[ui.sec]();
}};

// Waiting entries, with both sides of a bank or transfer entry as one.
function vouchers(){
  const by={};
  for(const e of Object.values(rows))if(waits(e))(by[e.k||e.id]=by[e.k||e.id]||[]).push(e);
  // The side that is not the bank or transfer head comes first.
  const second=e=>/^(Transfer|Into bank|From bank): /.test(e.p);
  return Object.entries(by).map(([k,list])=>({k,list:list.sort((a,b)=>second(a)-second(b))})).sort((a,b)=>a.list[0].d.localeCompare(b.list[0].d)||a.k.localeCompare(b.k));
}
const how=v=>v.list[1]?(isTransfer(v.list[0])?'Transfer: ':'Bank: ')+hname(v.list[1].h):htype(v.list[0].h)==='bank'?'Cash ↔ Bank':'Cash';
function makerWaits(){
  const list=isMaker?vouchers().filter(v=>mine.has(v.list[0].id)):[];
  return list.length?`<div class="card"><h3>Waiting to be passed (${list.length})</h3><p class="mu">Not in the accounts yet. You can correct or delete these until an admin passes them.</p><ul class="recent">${list.map(v=>{const e=v.list[0];return `<li><i>${ICONS[e.h]||'🏷️'}</i><div><b>${esc(e.p)}</b><small>${esc(hname(e.h))} · ${dmy(e.d)} · ${esc(how(v))}</small></div><strong class="${e.s==='R'?'in':'out'}">${e.s==='R'?'+':'−'}₹${fmt(amt(e))}</strong><span>${canChange(e)?`<button type="button" data-edit="${esc(e.id)}" aria-label="Edit">✎</button><button type="button" data-del="${esc(e.id)}" aria-label="Delete">✕</button>`:''}</span></li>`}).join('')}</ul></div>`:'';
}
const picked=()=>vouchers().filter(v=>ui.pass.has(v.k));
function passPane(){
  const list=vouchers(),n=picked().length,t=s=>picked().map(v=>v.list[0]).filter(e=>e.s===s).reduce((x,e)=>x+amt(e),0);
  if(!list.length) return '<div class="card"><h3>Pass entries</h3><p class="mu">No Maker entries are waiting.</p></div>';
  return `<div class="card"><h3>Pass entries</h3><p class="mu">These are not in the accounts yet. Choose the entries, then pass or reject them. The passphrase is asked each time.</p>
  <p><label class="allpass"><input type="checkbox" data-pass="*" ${n===list.length?'checked':''}> <b>Select all (${list.length})</b></label></p>
  ${table(['','Date','Maker','Head','Particulars','Received / paid by','Receipt ₹','Payment ₹'],list.map(v=>{const e=v.list[0];return [`<input type="checkbox" data-pass="${esc(v.k)}" ${ui.pass.has(v.k)?'checked':''} aria-label="Choose ${esc(e.p)}">`,dmy(e.d),esc(waiting[e.id]?.by),esc(hname(e.h)),esc(e.p),esc(how(v)),e.s==='R'?fmt(amt(e)):'',e.s==='P'?fmt(amt(e)):'']}),[6,7])}
  <p>${n} chosen · Receipts <b class="in">₹${fmt(t('R'))}</b> · Payments <b class="out">₹${fmt(t('P'))}</b></p>
  <div class="row"><button type="button" class="pri" data-act="pass" ${n?'':'disabled'}>Pass</button><button type="button" class="danger" data-act="reject" ${n?'':'disabled'}>Reject</button></div></div>`;
}
const passCard=()=>{const n=isAdmin?vouchers().length:0;return n?`<p class="card warn">🖊️ ${n} Maker ${n>1?'entries are':'entry is'} waiting to be passed. <a href="#heads" data-topass>Open</a></p>`:''};
async function passNow(reject){
  noPreview();
  const list=picked().flatMap(v=>v.list);
  if(!list.length) return;
  if(reject&&!confirm(`Reject ${picked().length} chosen? They will not come into the accounts.`)) return;
  editPass='';
  await api('pass',{reject:!!reject,items:list.map(e=>({id:e.id,at:waiting[e.id]?.at}))});
  for(const e of list) rows[e.id].x=reject?1:0;
  ui.pass.clear();render();toast(reject?'Rejected':'Passed into the accounts');
  reload().catch(()=>{});
}

function keysPane(){
  const able=!!window.PublicKeyCredential;
  return `<div class="card"><h3>Fingerprint / passkey</h3><p class="mu">Use your fingerprint, face or screen lock on the phone, and Google Password Manager or Windows Hello on the computer, in place of typing the passphrase. The passphrase is asked once to set it up, and always works too.</p>
  ${!cfg.pinset?'<p class="out">No passphrase is set, so nothing is asked now.</p>':able?`<p><button type="button" class="pri" data-act="addkey">Set up on this device</button></p>`:'<p class="out">This browser does not support passkeys.</p>'}
  ${passkeys.length?table(['Your passkeys','Added',''],passkeys.map(k=>[esc(k.n),when(k.at),`<button type="button" data-dropkey="${esc(k.id)}">Remove</button>`])):''}</div>`;
}

// Entries and heads made by Makers, newest first. A Maker is sent only that Maker's own.
function makerPane(){
  const people=[...new Set(makerLog.map(l=>l.by))].sort(),who=people.includes(ui.maker)?ui.maker:'',list=makerLog.filter(l=>!who||l.by===who);
  const DID={add:'Entry added',update:'Entry edited',delete:'Entry deleted',head:'Head created',pass:'Passed',reject:'Rejected'};
  const line=l=>{
    if(l.action==='head') return [when(l.at),esc(l.by),DID.head,'',esc(heads()[l.id]?hname(l.id):l.p),TYPES[htype(l.id)]||'','',''];
    // With encryption on, the log has no details, so the entry as it is now is shown.
    const e=l.h?l:rows[l.id]&&{...rows[l.id],a:amt(rows[l.id])};
    return [when(l.at),esc(l.by),(DID[l.action]||esc(l.action))+(l.o?`<br><small>by ${esc(l.o)}</small>`:''),dmy(l.d),e?esc(hname(e.h)):'',e?esc(e.p):'',e&&e.s==='R'?fmt(e.a):'',e&&e.s==='P'?fmt(e.a):''];
  };
  return `<div class="card"><h3>Maker log (last 500)</h3>${people.length>1?`<div class="row"><label>Maker<select data-ui="maker"><option value="all">All</option>${people.map(p=>`<option ${p===who?'selected':''}>${esc(p)}</option>`).join('')}</select></label></div>`:''}${list.length?table(['When','Maker','Action','Entry date','Head','Particulars','Receipt ₹','Payment ₹'],list.map(line),[6,7]):'<p class="mu">Nothing recorded yet.</p>'}</div>`;
}

// Free AI credits of the Coop Audit Desk (Cloudflare), counted by the backend after each reading.
let aiUse=null,aiBusy=false;
async function loadAi(){
  if(aiBusy) return;
  aiBusy=true;
  try{
    const [u,s]=await Promise.all([api('aiuse'),fetch('https://connectcoops.sivapnlr80.workers.dev/api/ai').then(r=>r.json()).catch(()=>null)]);
    aiUse={...u.ai,backup:s?!!s.backup:null};
  }catch(e){aiUse={error:e.message}}
  aiBusy=false;
  if(view()==='heads'&&ui.sec==='ai') render();
}
function geminiCard(){
  const g=aiUse.gem||{m:{},lim:{}},int=n=>Math.round(n).toLocaleString('en-IN'),names=[...new Set([...Object.keys(g.m),...Object.keys(g.lim)])];
  const rows=names.map(k=>{const m=g.m[k]||{n:0,tok:0},l=g.lim[k];return [esc(k),int(m.n),int(m.tok),l?int(l):'Not known yet',m.full?'0, finished':l?int(Math.max(0,l-m.n)):'Not known yet']});
  const state=aiUse.backup===null?'<p class="out">Could not check whether the key is set.</p>':aiUse.backup?'<p><b>On.</b> It reads when the Cloudflare credits are finished.</p>':'<p class="out">Off. Add the secret GEMINI_API_KEY in Cloudflare to switch it on.</p>';
  return `<div class="card"><h3>Gemini backup, today</h3>${state}${rows.length?table(['Model','Requests','Tokens','Daily limit','Balance'],rows,[1,2,3,4]):'<p class="mu">Not used today.</p>'}
  <p class="mu">Google does not tell the app the balance. The daily limit shows here after it is reached once; until then see <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noopener">your limits in Google AI Studio</a>. Only requests made through this app are counted. Google's day starts at 1:30 pm in India (12:30 pm in summer).</p></div>`;
}
// Only those who used the AI between the two dates; today alone until other dates are shown.
function peopleCard(){
  const {today:d,days}=aiUse,int=n=>Math.round(n).toLocaleString('en-IN');
  const from=ui.aiFrom||d.day,to=ui.aiTo||d.day,by={};
  // Until the script is updated there are only today's figures.
  for(const [day,e,n,c] of days||Object.keys(d.by).map(e=>[d.day,e,d.by[e],d.nby?.[e]||0])) if(day>=from&&day<=to){const t=by[e]=by[e]||[0,0];t[0]+=n;t[1]+=c}
  const list=Object.entries(by).filter(([,v])=>v[0]||v[1]).sort((a,b)=>b[1][1]-a[1][1]||b[1][0]-a[1][0]);
  const total=list.reduce((t,[,v])=>[t[0]+v[0],t[1]+v[1]],[0,0]);
  const since=(days||[]).reduce((m,r)=>r[0]<m?r[0]:m,d.day);
  return `<div class="card"><h3>By person</h3><div class="row"><label>From<input type="date" data-ui="aiFrom" value="${from}"></label><label>To<input type="date" data-ui="aiTo" value="${to}"></label><button type="button" class="pri" data-act="show">Show</button></div>
  ${list.length?table(['Email','Requests','Credits'],[...list.map(([e,v])=>[esc(e),int(v[0]),int(v[1])]),...(list.length>1?[row(['Total',int(total[0]),int(total[1])],'t')]:[])],[1,2]):'<p class="mu">Nobody used the AI on these dates.</p>'}
  <p class="mu">Use by person is recorded from ${dmy(since)}. A day starts at 5:30 am.</p></div>`;
}
function aiPane(){
  const again='<button type="button" data-act="aiuse">Refresh</button>';
  if(!aiUse){loadAi();return '<div class="card"><h3>AI usage</h3><p class="mu">Loading…</p></div>'}
  if(aiUse.error) return `<div class="card"><h3>AI usage</h3><p class="out">Could not load: ${esc(aiUse.error)}</p>${again}</div>`;
  const {free,each,max,today:d,log}=aiUse,int=n=>Math.round(n).toLocaleString('en-IN'),used=d.n||0,left=d.full?0:Math.max(0,free-used);
  const n=log.reduce((s,r)=>s+r[2],used),c=log.reduce((s,r)=>s+r[3],d.done||0),each1=c?n/c:0,missed=d.all-(d.done||0);
  const tile=(i,t,v,s)=>`<div class="card kpi"><div class="mu"><i>${i}</i>${t}</div><div class="val">${v}</div><small class="mu">${s}</small></div>`;
  return `<div class="kpis">${tile('🔋','Balance today',int(left),`of ${int(free)} free credits`)}${tile('🤖','Used today',int(used),`credits, in ${d.all} request${d.all===1?'':'s'}`)}${tile('📄','Can still read',each1?'about '+int(Math.min(left/each1,max-d.all)):'-',each1?`requests, at ${int(each1)} credits each`:'shown after the first reading')}</div>
  <div class="card"><h3>Today</h3><div class="meter" role="img" aria-label="${int(free-left)} of ${int(free)} credits used"><i style="width:${Math.min(100,(free-left)/free*100)}%"></i></div>
  ${d.full?'<p class="out">Cloudflare says today\'s free credits are finished.</p>':''}${missed>0&&!d.full?`<p class="out">${missed} request${missed===1?' has':'s have'} no credit count, so the real balance may be lower.</p>`:''}
  <p class="mu">Credits start again at 5:30 am. On Cloudflare's Free plan nothing is charged; when they finish, the Gemini backup reads if its key is set in Cloudflare; otherwise reading stops. This is the app's own count${d.est?`, partly estimated (${d.est} request${d.est===1?'':'s'})`:''}; the exact figure is in Cloudflare, under Workers AI. An employee can make ${each} requests a day; admins have no such limit.</p>${again}</div>
  ${geminiCard()}
  ${peopleCard()}
  <div class="card"><h3>Earlier days</h3>${log.length?table(['Date','Requests','Credits'],[...log].reverse().map(r=>[dmy(r[0]),r[1],r[3]?int(r[2]):'Not counted']),[1,2]):'<p class="mu">The daily history starts tomorrow.</p>'}</div>`;
}
// The Day Book keeps its own dates, today until changed; the reports keep the financial year.
let otherRange={from:today,to:today},onBook=false;
function render(){
  if(!ready) return;
  $('who').innerHTML=`Signed in as ${esc(me)} · ${ROLE[role]||''}${role==='admin'?` <label>View as <select id="viewas">${['admin','maker','viewer','reader','employee','guest'].map(r=>`<option value="${r}" ${r===(viewAs||'admin')?'selected':''}>${ROLE[r]}</option>`).join('')}</select></label>`:''}`;
  $('who').classList.toggle('preview',!!viewAs);
  const v=view();
  const link=k=>allowed(k)?`<a href="#${k}" class="${k===v?'on':''}">${VIEWS[k]}</a>`:'';
  // The audit app sits beside the dashboard for everyone the admin has accepted.
  const desk=isGuest?'':'<a href="audit/" data-desk>Coop Audit Desk</a>';
  $('nav').innerHTML=(limited()?`<a href="#home" class="on">Dashboard</a>${desk}<a href="${HOME}">Association website</a>`:MENU.map(k=>k==='reports'?`<details><summary class="${REPORTS.includes(v)?'on':''}">Reports ▾</summary><div>${REPORTS.map(link).join('')}</div></details>`:link(k)+(k==='home'?desk:'')).join(''))+'<button id="out">Sign out</button>';
  if((v==='daybook')!==onBook){const keepRange={from:ui.from,to:ui.to};Object.assign(ui,otherRange);otherRange=keepRange;onBook=!onBook}
  $('main').innerHTML=V[v]();
}
// Typed or picked but not yet saved: the field no longer matches what the page was drawn with.
const changed=el=>el.type==='checkbox'?el.checked!==el.defaultChecked
  :el.tagName==='SELECT'?([...el.options].some(o=>o.defaultSelected)?!el.options[el.selectedIndex]?.defaultSelected:el.selectedIndex>0)
  :el.value!==el.defaultValue;
const clean=el=>{el.defaultValue=el.value};
// New data arrived in the background: never redraw over what the user is filling in.
function refresh(){
  if(!ready) return;
  const a=document.activeElement;
  const busy=(a&&$('main').contains(a)&&/INPUT|TEXTAREA|SELECT/.test(a.tagName))||[...$('main').querySelectorAll('input,textarea,select')].some(changed);
  if(busy){keep();refresh.later=1;return}
  refresh.later=0;render();
}
// Report dates apply together, on Show or Enter: a date box reports a change while its year is still being typed.
function showRange(){
  const boxes=[...$('main').querySelectorAll('input[type=date][data-ui]')];
  if(boxes.some(el=>!el.value||el.value<'2000')) return toast('Enter the full date: day, month and year');
  if(boxes.length>1&&boxes[0].value>boxes[1].value) return toast('From date is after To date');
  for(const el of boxes) ui[el.dataset.ui]=el.value;
  render();
}
document.addEventListener('keydown',ev=>{
  if(ev.key==='Enter'&&ev.target.matches('input[type=date][data-ui]')){ev.preventDefault();showRange()}
});
function keep(){if($('form'))for(const el of $('form').querySelectorAll('input,select,textarea'))ui.draft[el.id]=el.value}

const noPreview=()=>{if(viewAs) throw Error('nothing is saved in View as; choose Administrator first')};
async function save(entries){
  noPreview();
  const list=[];
  for(const [id,e] of Object.entries(entries)){
    const o={id,d:e.d,s:e.s,h:e.h,p:e.p,c:e.c,b:e.b,k:e.k||'',x:e.x&&!waits(e)?1:isMaker?2:0,m:e.m||''};
    e.x=o.x;
    list.push(key?{id,d:o.d,x:o.x,enc:await seal(o)}:o);
  }
  for(let i=0;i<list.length;i+=200) await api('save',{entries:list.slice(i,i+200)});
  for(const [id,e] of Object.entries(entries)) {rows[id]={...e,id};if(isMaker)mine.add(id)}
}
// Weekly backup of an admin's device: into a chosen folder where the browser can, else into Downloads.
// It runs when the app is open and a week has passed. The folder and the date stay on this device.
const WEEK=7*864e5,BK={due:false,busy:false};
const backupName=()=>`APCSNLR_backup_${today}.json`,backupText=()=>JSON.stringify({config:{...cfg,enc:undefined},entries:all(),diary:Object.values(diary)});
const bkState=()=>JSON.parse(localStorage.getItem('backup')||'null');
const bkSave=o=>localStorage.setItem('backup',JSON.stringify(o));
async function writeBackup(ask){
  const s=bkState(),name=backupName(),text=backupText();
  if(s.to==='folder'){
    const dir=await keyStore('readonly',t=>t.get('folder'));
    if(!dir) throw Error('choose the backup folder again');
    let ok=await dir.queryPermission({mode:'readwrite'});
    if(ok!=='granted'&&ask) ok=await dir.requestPermission({mode:'readwrite'});
    if(ok!=='granted') return false;
    const file=await dir.getFileHandle(name,{create:true}),w=await file.createWritable();
    await w.write(text);await w.close();
    if(await(await file.getFile()).text()!==text) throw Error('the backup file could not be checked');
  }else await download(name,text);
  bkSave({...s,at:Date.now()});BK.due=false;
  return true;
}
async function weekly(){
  const s=bkState();
  if(!s||!isAdmin||viewAs||!ready||stale||BK.busy||Date.now()-s.at<WEEK) return;
  BK.busy=true;
  try{
    if(await writeBackup()) toast('Weekly backup saved');
    else if(!BK.due){BK.due=true;refresh()}
  }catch(e){if(!BK.due){BK.due=true;refresh()}}
  finally{BK.busy=false}
}
async function backupSet(act){
  if(act==='bkoff'){localStorage.removeItem('backup');BK.due=false;await keyStore('readwrite',t=>t.delete('folder'));render();return toast('Weekly backup is off on this device')}
  if(act==='bkfolder'){
    const dir=await window.showDirectoryPicker({id:'backup',mode:'readwrite',startIn:'documents'});
    await keyStore('readwrite',t=>t.put(dir,'folder'));bkSave({to:'folder',name:dir.name,at:0});
  }
  if(act==='bkdown') bkSave({to:'downloads',at:0});
  if(await writeBackup(true)) toast('Backup saved');else toast('Allow the folder to save the backup');
  render();
}
const backupCard=()=>isAdmin&&BK.due?'<p class="card warn">💾 The weekly backup is due. <button type="button" class="pri" data-act="bknow">Save backup now</button></p>':'';
function backupPane(){
  const s=bkState(),pick=!!window.showDirectoryPicker;
  const set=`${pick?`<button type="button" class="${s?'':'pri'}" data-act="bkfolder">${s?.to==='folder'?'Change folder':'Choose a folder'}</button>`:''}${s?.to==='downloads'?'':`<button type="button" class="${s||pick?'':'pri'}" data-act="bkdown">Use the Downloads folder</button>`}`;
  return `<div class="card"><h3>Weekly backup: ${s?'ON':'OFF'}</h3><p class="mu">Once a week, when an admin opens the accounts on this device, a backup file is saved by itself. Choose a folder that only you can open: the file can be read by anyone who has it.</p>
  ${s?`<p>Folder <b>${esc(s.to==='folder'?s.name:'Downloads')}</b> · Last backup <b>${s.at?when(s.at):'not yet'}</b>${s.at?` · Next after <b>${dmy(iso(new Date(s.at+WEEK)))}</b>`:''}</p>`:''}
  <div class="row">${s?'<button type="button" class="pri" data-act="bknow">Save backup now</button>':''}${set}${s?'<button type="button" class="danger" data-act="bkoff">Turn off</button>':''}</div></div>`;
}
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const fail=e=>toast('Failed: '+(e?.message||'check network'),true);

async function submit(){
  keep();
  const d=ui.draft,out={},k=ui.kind;
  if(ui.edit){
    const o=kept().find(e=>e.id===ui.edit);
    if(!o) return toast('Entry no longer exists');
    const bank=num(o.b)>0,v=num(d.a),base={d:d.d,p:d.p,m:o.s==='R'&&(d.h==='diary'||d.h==='diary_old')?d.m||'':o.m||''};
    out[o.id]={s:o.s,h:d.h,...base,c:bank?0:v,b:bank?v:0,k:o.k||null,x:0};
    if(o.k) for(const q of kept().filter(e=>e.k===o.k&&e.id!==o.id)) out[q.id]={s:q.s,h:q.h,d:d.d,p:q.p,c:0,b:v,k:q.k,x:0};
  }else if(k==='T'){
    out[newId()]={d:d.d,s:d.dir,h:d.bank,p:d.p||(d.dir==='P'?'Cash deposit':'Cash withdrawal'),c:num(d.a),b:0};
  }else{
    let items=[[d.p||hname(d.h),num(d.a)]];
    if(ui.bulk){
      items=[];
      for(const line of (d.lines||'').split('\n').map(s=>s.trim()).filter(Boolean)){
        const m=line.match(/^(.*?)[\s,:=-]+(?:Rs\.?|₹)?\s*(\d+(?:\.\d+)?)\/?-?$/i);
        if(!m) return toast('Amount missing: '+line);
        items.push([m[1],+m[2]]);
      }
    }
    if(ui.mode==='transfer'){
      if(!d.th||d.th[0]==='+') return toast(d.th?'Add the sub-head first':'Choose the transfer head');
      if(d.th===d.h) return toast('Both heads are the same');
    }
    if(!items.length||items.some(x=>x[1]<=0)) return toast('Enter an amount');
    const link=k==='R'&&(d.h==='diary'||d.h==='diary_old')&&!ui.bulk?d.m||'':'';
    for(const [p,v] of items){
      if(ui.mode==='transfer'){
        const pair=newId();
        out[newId()]={d:d.d,s:k,h:d.h,p,c:0,b:v,k:pair,m:link};
        out[newId()]={d:d.d,s:k==='R'?'P':'R',h:d.th,p:'Transfer: '+p,c:0,b:v,k:pair};
      }else if(ui.mode==='bank'&&d.h!==d.bank){
        const pair=newId();
        out[newId()]={d:d.d,s:k,h:d.h,p,c:0,b:v,k:pair,m:link};
        out[newId()]={d:d.d,s:k==='R'?'P':'R',h:d.bank,p:(k==='R'?'Into bank: ':'From bank: ')+p,c:0,b:v,k:pair};
      }else out[newId()]={d:d.d,s:k,h:d.h,p,c:v,b:0,m:link};
    }
  }
  await save(out);
  toast((ui.edit?'Updated':'Saved')+(isMaker?'. It waits for an admin to pass it':''));
  ui.draft={d:d.d,h:d.h,bank:d.bank,dir:d.dir,th:d.th};
  if(ui.edit){ui.edit=null;if(!isMaker)location.hash='daybook'}
  render();
}

let excelLib;
const excel=()=>window.ExcelJS?Promise.resolve():excelLib||(excelLib=new Promise((ok,no)=>{
  toast('Preparing Excel…',true);
  const s=document.createElement('script');s.src='vendor/exceljs.min.js?v=1';
  s.onload=()=>{$('msg').style.display='none';ok()};
  s.onerror=()=>{excelLib=null;s.remove();no(Error('check network and try again'))};
  document.body.append(s);
}));
async function download(name,data){
  const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

document.addEventListener('click',async ev=>{
  // Close the Reports menu on an outside click or after a choice.
  const menu=$('nav').querySelector('details');
  if(menu&&(!menu.contains(ev.target)||ev.target.closest('a'))) menu.open=false;
  if(ev.target.closest('[data-topass]')) ui.sec='pass';
  if(ev.target.closest('.pick summary')) ui.pickOpen=!ui.pickOpen;
  if(ev.target.closest('a.off,button.off')) return toast('You are not authorized to view');
  const t=ev.target.closest('button');if(!t) return;
  if(t.id==='out') return logout();
  if(t.dataset.bio){
    t.disabled=true;
    try{await bio[t.dataset.bio]()}catch(err){fail(err)}
    t.disabled=false;return;
  }
  if(t.dataset.tab||t.dataset.dact||t.dataset.party||t.dataset.collect) return;
  if(t.dataset.act==='show') showRange();
  else if(t.dataset.head){keep();ui.draft.h=t.dataset.head;render()}
  else if(t.dataset.day){keep();ui.draft.d=t.dataset.day;render()}
  else if(t.dataset.set){keep();const v=t.dataset.v;ui[t.dataset.set]=v==='true'?true:v==='false'?false:v;if(t.dataset.set==='kind')delete ui.draft.h;render()}
  else if(t.dataset.edit){const e=kept().find(x=>x.id===t.dataset.edit);ui.edit=e.id;ui.kind=e.s;ui.bulk=false;ui.draft={d:e.d,h:e.h,p:e.p,a:amt(e),m:e.m||''};location.hash='add';render()}
  else if(t.dataset.del){
    if(t.textContent!=='Sure?'){t.textContent='Sure?';setTimeout(()=>t.textContent='✕',3000);return}
    const e=kept().find(x=>x.id===t.dataset.del),out={};
    for(const q of kept().filter(q=>q.id===e.id||(e.k&&q.k===e.k))){const {id,...r}=q;out[id]={...r,x:1}}
    try{await save(out);toast('Deleted')}catch(err){fail(err)}
  }
  else if(t.dataset.undo){
    if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Sure?';return}
    const e=rows[t.dataset.undo],out={};
    // A bank entry is a pair sharing k, so both sides are reversed together.
    for(const q of Object.values(rows).filter(q=>q.id===e.id||(e.k&&q.k===e.k))){const {id,...r}=q;out[id]={...r,x:e.x?0:1}}
    t.disabled=true;
    try{await save(out);await reload();toast(e.x?'Entry restored':'Entry deleted');render()}catch(err){t.disabled=false;fail(err)}
  }
  else if(t.dataset.udel){
    if(!confirm(`Remove ${t.dataset.udel}?`)) return;
    try{await api('user',{email:t.dataset.udel,role:''});await reload();toast('User removed');render()}catch(err){fail(err)}
  }
  else if(t.dataset.act==='pass'||t.dataset.act==='reject'){
    t.disabled=true;
    try{await passNow(t.dataset.act==='reject')}catch(err){fail(err);reload().catch(()=>{})}
    t.disabled=false;
  }
  else if(t.dataset.act==='addkey'||t.dataset.dropkey){
    if(t.dataset.dropkey&&!confirm('Remove this passkey? The passphrase will be asked on that device.')) return;
    t.disabled=true;
    try{await(t.dataset.dropkey?dropPasskey(t.dataset.dropkey):addPasskey())}catch(err){t.disabled=false;fail(err?.name==='NotAllowedError'?Error('it was cancelled or took too long'):err?.name==='InvalidStateError'?Error('this device already has your passkey'):err)}
  }
  else if(t.dataset.act==='addsub'){
    keep();t.disabled=true;
    try{ui.draft.th=await addSub(ui.draft.th.slice(1),ui.draft.subn||'');ui.draft.subn='';render();toast('Sub-head added')}catch(err){t.disabled=false;fail(err)}
  }
  else if(t.dataset.act==='aiuse'){aiUse=null;render()}
  else if(t.dataset.act==='clearlog'){
    if(!confirm('Clear the whole login log? This cannot be undone.')) return;
    try{await api('clearlog');logins=[];await reload();toast('Login log cleared');render()}catch(err){fail(err)}
  }
  else if(t.dataset.act==='decrypt'){
    if(!confirm('Turn off encryption? All data will be readable in the Google Sheet. It cannot be turned on again once there are entries.')) return;
    try{
      toast('Decrypting… keep this tab open',true);
      await reload();
      await api('decrypt',{
        entries:Object.entries(rows).map(([id,e])=>({id,d:e.d,s:e.s,h:e.h,p:e.p,c:e.c,b:e.b,k:e.k||'',x:num(e.x),m:e.m||''})),
        diary:Object.entries(diary).map(([id,r])=>({id,data:JSON.stringify(r)}))});
      cfg.enc=null;key=null;toast('Encryption is off');render();
    }catch(err){fail(err)}
  }
  else if(t.dataset.act==='cancel'){ui.edit=null;ui.draft={};if(isMaker)render();else location.hash='daybook'}
  else if(t.dataset.act==='bulkxlsx'||t.dataset.act==='bulkpdf'){
    const sheets=['cash',...Object.keys(heads())].filter(k=>ui.pick.has(k)).map(k=>ledgerSheet(k)),name=`APCSNLR_ledgers_${ui.from}_${ui.to}`;
    if(!sheets.length) return toast('Select at least one head');
    if(t.dataset.act==='bulkpdf') exportLedgersPdf(sheets,name);
    else excel().then(()=>exportLedgersXlsx(sheets,name+'.xlsx')).catch(fail);
  }
  else if(view()==='ledger'&&ui.head==='all'&&(t.dataset.act==='xlsx'||t.dataset.act==='pdf')){
    const name=`APCSNLR_ledgers_${ui.from}_${ui.to}`;
    if(t.dataset.act==='pdf') exportLedgersPdf(ledgers,name);
    else excel().then(()=>exportLedgersXlsx(ledgers,name+'.xlsx')).catch(fail);
  }
  else if(t.dataset.act==='xlsx'){
    excel().then(()=>(view()==='daybook'?exportDaybookXlsx(days,`APCSNLR_daybook_${ui.from}_${ui.to}.xlsx`):exportXlsx(sheet,VIEWS[view()].replace(/[^\w &]/g,'').slice(0,30),`APCSNLR_${view()}_${ui.from}_${ui.to}.xlsx`))).catch(fail);
  }
  else if(t.dataset.act==='pdf') (view()==='daybook'?exportDaybookPdf:exportPdf)(view()==='daybook'?days:sheet,`APCSNLR_${view()}_${ui.from}_${ui.to}`);
  else if(t.dataset.act==='backup') download(backupName(),backupText());
  else if(['bkfolder','bkdown','bkoff','bknow'].includes(t.dataset.act)){
    try{await backupSet(t.dataset.act)}catch(err){if(err?.name!=='AbortError')fail(err)}
  }
});
document.addEventListener('submit',async ev=>{
  ev.preventDefault();
  const id=ev.target.id;if(['party','nyf','stockin','issue','eventf','request'].includes(id)) return;
  const b=ev.target.querySelector('button.pri:not([type=button])');b.disabled=true;
  try{
    if(id==='form') await submit();
    else if(id==='unlock'){
      key=await checkPass($('pw').value);lastPass=$('pw').value;await load();
    }else if(id==='adduser'){
      await api('user',{email:$('um').value,role:$('ur').value});await reload();toast('User saved');render();
    }else if(id==='pinf'){
      await api('pin',{pin:$('pin').value,old:$('oldpin')?.value});editPass='';cfg.pinset=true;toast('Passphrase saved');render();
    }else if(id==='encf'){
      const salt=b64(crypto.getRandomValues(new Uint8Array(16))),k=await derive($('pass').value,salt);
      await setCfg({enc:{salt,check:await seal('ok',k)}});key=k;toast('Encryption is on');render();
    }else{
      const n=$('hn').value.trim();
      const t=$('ht').value;
      if(n){if(t[0]==='+')await addSub(t.slice(1),n);else await addHead({n,t});toast('Head added');render()}
    }
  }catch(e){fail(e)}
  b.disabled=false;
});
document.addEventListener('change',async ev=>{
  const t=ev.target;
  try{
    if(t.dataset.pass){
      const k=t.dataset.pass;
      for(const x of k==='*'?vouchers().map(v=>v.k):[k]) ui.pass[t.checked?'add':'delete'](x);
      t.blur();render();
    }
    else if(t.dataset.pick){
      const k=t.dataset.pick;
      const keys=k==='*'?[...$('main').querySelectorAll('[data-pick]')].map(x=>x.dataset.pick).filter(x=>x!=='*'):[k];
      for(const x of keys) ui.pick[t.checked?'add':'delete'](x);
      t.blur();render();
    }
    else if(t.id==='otherh'){if(t.value){keep();ui.draft.h=t.value;t.blur();render()}}
    else if(t.id==='th'){keep();t.blur();render();$('subn')?.focus()}
    else if(t.id==='d'&&view()==='add'){keep();render()}
    else if(t.dataset.urole){
      const email=t.dataset.urole,name=GIVE.find(g=>g[0]===t.value)[1];
      if(t.value==='admin'&&!confirm(`Make ${email} an Admin? An Admin can change everything, including users.`)){render();return}
      t.disabled=true;
      try{await api('user',{email,role:t.value});await reload();toast(`Role changed to ${name}`);render()}catch(err){fail(err);render()}
    }
    else if(t.id==='viewas'){viewAs=t.value==='admin'?'':t.value;setRole();ui.edit=null;location.hash='home';render();scrollTo(0,0);$('viewas').focus()}
    else if(t.dataset.ui){if(t.value&&t.type!=='date'){ui[t.dataset.ui]=t.value;render()}}
    else if(t.dataset.open){await setCfg({open:{...cfg.open,[t.dataset.open]:num(t.value)}});clean(t);toast('Saved')}
    else if(t.id==='lock'){await setCfg({lock:t.value});clean(t);toast(t.value?'Locked':'Unlocked')}
    else if(t.id==='imp'&&t.files[0]){
      const j=JSON.parse(await t.files[0].text());
      toast('Importing: settings… keep this tab open',true);
      await setCfg({open:{...cfg.open,...j.config?.open},heads:{...cfg.heads,...j.config?.heads},diary:{...cfg.diary,...j.config?.diary}});
      toast('Importing: diary list…',true);
      await saveParties(j.diary||[]);
      toast('Importing: cash book entries…',true);
      await save(Object.fromEntries(j.entries.map(e=>[String(e.id),e])));
      toast(`Imported ${j.entries.length} entries`);render();
    }
  }catch(e){fail(e)}
});
document.addEventListener('focusout',()=>setTimeout(()=>{if(refresh.later&&!$('main').contains(document.activeElement)){refresh.later=0;refresh()}},300));
window.addEventListener('hashchange',()=>{if(view()!=='add'&&ui.edit){ui.edit=null;ui.draft={}}if(ready)render()});

const te=new TextEncoder(),td=new TextDecoder();
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function derive(pass,salt){
  const m=await crypto.subtle.importKey('raw',te.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt:unb64(salt),iterations:600000,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(o,k=key){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,te.encode(JSON.stringify(o))));
}
async function open_(k,s){
  const [iv,data]=s.split('.').map(unb64);
  return JSON.parse(td.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},k,data)));
}

async function checkPass(pass){
  const k=await derive(pass,cfg.enc.salt);
  try{await open_(k,cfg.enc.check)}catch{throw Error('wrong passphrase')}
  return k;
}
const rand=n=>crypto.getRandomValues(new Uint8Array(n));
const assertBio=(id,extensions={})=>navigator.credentials.get({publicKey:{challenge:rand(32),allowCredentials:[{type:'public-key',id:unb64(id)}],userVerification:'required',extensions}});
async function prfKey(id,salt){
  const out=(await assertBio(id,{prf:{eval:{first:unb64(salt)}}})).getClientExtensionResults().prf?.results?.first;
  return out?crypto.subtle.importKey('raw',out,'AES-GCM',false,['encrypt','decrypt']):null;
}
function keyStore(mode,op){
  return new Promise((ok,no)=>{
    const open=indexedDB.open('bio',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('k');
    open.onerror=()=>no(open.error);
    open.onsuccess=()=>{const db=open.result,tx=db.transaction('k',mode),r=op(tx.objectStore('k'));tx.oncomplete=()=>{db.close();ok(r.result)};tx.onerror=()=>{db.close();no(tx.error)}};
  });
}
let device='',secret=null,lastPass='';
const bioSaved=()=>{const s=JSON.parse(localStorage.getItem('bio')||'null');return s?.v===2?s:null};
const canBio=async()=>!!await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable();
async function offerBio(){
  if(isGuest||$('ask')||device||bioSaved()||sessionStorage.getItem('bioNo')) return;
  const lock=await canBio();
  if($('ask')) return;
  $('main').insertAdjacentHTML('beforebegin',`<div class="card" id="ask"><p><b>Save this computer?</b> “Save” opens the app without signing in until you press Sign out, so anyone using this computer can see the accounts.${lock?' “Windows / phone lock” asks for your PIN, fingerprint or face each time.':''}</p><div class="row"><button class="pri" data-bio="stay">Save this computer</button>${lock?'<button data-bio="enable">Use Windows / phone lock</button>':''}<button data-bio="later">No</button></div></div>`);
}
// A saved computer opens with its own key, with no Google sign-in.
async function openSaved(){
  const s=await keyStore('readonly',t=>t.get('k')).catch(()=>null);
  if(!s?.device){localStorage.removeItem('bio');return location.reload()}
  secret=s;device=s.device;
  if(!sessionStorage.getItem('sid')) await logIn();
  boot();
}
const bio={
  async stay(){
    const d=(await api('enroll')).device;
    await keyStore('readwrite',s=>s.put({device:d,key},'k'));
    localStorage.setItem('bio',JSON.stringify({v:2,stay:1}));
    device=d;clearTimeout(idle);$('ask').remove();toast('This computer is saved. Sign out to forget it.');
  },
  async enable(){
    const salt=b64(rand(32));
    const c=await navigator.credentials.create({publicKey:{challenge:rand(32),rp:{name:'APCSNLR Accounts'},user:{id:rand(16),name:me,displayName:me},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required'},extensions:{prf:{}}}});
    const id=b64(c.rawId),wrap=c.getClientExtensionResults().prf?.enabled&&(!key||lastPass)?await prfKey(id,salt):null;
    if(!wrap) await assertBio(id);
    const d=(await api('enroll')).device;
    if(!wrap) await keyStore('readwrite',s=>s.put({device:d,key},'k'));
    localStorage.setItem('bio',JSON.stringify(wrap?{v:2,id,salt,data:await seal({device:d,pass:lastPass},wrap)}:{v:2,id}));
    $('ask').remove();toast('Fingerprint login is on for this device');
  },
  later(){sessionStorage.setItem('bioNo','1');$('ask').remove()},
  async login(){
    const s=bioSaved();
    if(s.data) secret=await open_(await prfKey(s.id,s.salt),s.data);
    else{await assertBio(s.id);secret=await keyStore('readonly',t=>t.get('k'))}
    device=secret.device;bump();await logIn();await load();
  },
  async forget(){
    const s=bioSaved();
    if(!s.data) await assertBio(s.id);
    const d=(s.data?await open_(await prfKey(s.id,s.salt),s.data):await keyStore('readonly',t=>t.get('k'))).device;
    device=d;
    try{await api('unenroll')}finally{device=''}
    localStorage.removeItem('bio');await keyStore('readwrite',t=>t.delete('k'));location.reload();
  }
};
function unlockForm(){
  $('main').innerHTML='<form class="card" id="unlock"><label>Encryption passphrase<input type="password" id="pw" required></label><button class="pri">Unlock</button></form>';
}

let token=sessionStorage.getItem('t')||'',idle;
let editPass='',grantAt=0,saving=0;
// A passkey is asked at once only where it was used before; elsewhere the box offers it beside the passphrase.
const unweb=s=>s.replace(/-/g,'+').replace(/_/g,'/'),bytes=s=>Uint8Array.from(atob(unweb(s)),c=>c.charCodeAt(0));
async function usePasskey(){
  const fresh=challenge&&Date.now()-challengeAt<48e4,c=fresh?challenge:(await api('passkey',{op:'challenge'})).challenge;
  challenge='';
  const a=await navigator.credentials.get({publicKey:{challenge:bytes(c),allowCredentials:passkeys.map(k=>({type:'public-key',id:bytes(k.id)})),userVerification:'required',timeout:60000}});
  localStorage.setItem('passkey','1');
  return {id:b64(a.rawId),data:b64(a.response.authenticatorData),client:td.decode(a.response.clientDataJSON),sig:b64(a.response.signature)};
}
const hasPasskey=()=>!!window.PublicKeyCredential&&passkeys.length>0;
async function askPass(){
  if(hasPasskey()&&localStorage.getItem('passkey')) try{return await usePasskey()}catch{}
  return passBox();
}
async function addPasskey(){
  noPreview();
  if(!cfg.pinset) throw Error('set the passphrase first');
  const user=await crypto.subtle.digest('SHA-256',te.encode('entry:'+me));
  const c=await navigator.credentials.create({publicKey:{challenge:rand(32),rp:{name:'APCSNLR Accounts'},user:{id:user,name:me,displayName:'APCSNLR accounts, entries'},pubKeyCredParams:[{type:'public-key',alg:-7}],excludeCredentials:passkeys.map(k=>({type:'public-key',id:bytes(k.id)})),authenticatorSelection:{residentKey:'required',userVerification:'required'}}});
  const name=/iPhone|iPad/.exec(navigator.userAgent)?.[0]||navigator.userAgentData?.platform||(/Android|Windows|Mac/.exec(navigator.userAgent)?.[0])||'Device';
  await api('passkey',{op:'add',id:b64(c.rawId),key:b64(c.response.getPublicKey()),name});
  localStorage.setItem('passkey','1');
  await reload();render();toast('Passkey added. It is asked in place of the passphrase.');
}
async function dropPasskey(id){
  noPreview();
  await api('passkey',{op:'remove',id});
  await reload();render();toast('Passkey removed');
}
const passBox=()=>new Promise((ok,no)=>{
  const d=document.createElement('dialog');d.className='card';
  d.innerHTML='<label>Passphrase<input type="password" autocomplete="off"></label><div class="row"><button type="button" class="pri">OK</button><button type="button">Cancel</button></div>'+(hasPasskey()?'<p><button type="button" class="pk">👆 Use fingerprint / passkey</button></p>':'');
  document.body.append(d);
  const i=d.querySelector('input'),[yes,cancel]=d.querySelectorAll('button');
  const done=v=>{d.close();d.remove();v?ok(v):no(Error('passphrase needed'))};
  const pk=d.querySelector('.pk');
  if(pk) pk.onclick=async()=>{pk.disabled=true;try{done(await usePasskey())}catch{pk.disabled=false;toast('Fingerprint / passkey was not used. Type the passphrase.')}};
  yes.onclick=()=>done(i.value);cancel.onclick=()=>done('');
  i.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();done(i.value)}};
  d.oncancel=e=>{e.preventDefault();done('')};
  d.showModal();
});
// Reading is safe to repeat; a slow or dropped answer is retried. Saving is never retried.
async function post(action,payload){
  const read=action==='load';
  for(let n=1;;n++){
    const stop=new AbortController(),timer=read&&setTimeout(()=>stop.abort(),n*20e3);
    try{
      const res=await fetch(CONFIG.API_URL,{method:'POST',body:JSON.stringify(payload),signal:stop.signal});
      return await res.json();
    }catch(e){
      if(!read||n>=3) throw Error(read?'network is slow or down':'network problem, check before saving again');
      await new Promise(ok=>setTimeout(ok,n*1500));
    }finally{clearTimeout(timer)}
  }
}
async function api(action,body={}){
  const writes=['save','pass','head','diary','config','user','pin','decrypt','clearlog','media','request','decline','telegram','meeting'].includes(action);
  if(writes&&stale) throw Error('still getting the latest data, try again in a moment');
  // The same list as the server's: whatever changes the books or the users needs the passphrase.
  const guarded=['save','pass','head','diary','user','decrypt','clearlog'].includes(action)||action==='passkey'&&body.op==='add'||action==='config'&&Object.keys(body.config).some(k=>k!=='events');
  // What a passkey check opened lasts ten minutes on the server.
  if(String(editPass).startsWith('grant:')&&Date.now()-grantAt>54e4) editPass='';
  if(cfg.pinset&&guarded){editPass=editPass||await askPass();body={...body,pass:editPass}}
  if(writes){toast('Saving…',true);saving++}
  let j;
  try{j=await post(action,{action,...(device?{device}:{token}),...body})}finally{if(writes)saving--}
  if(writes) $('msg').style.display='none';
  if(typeof editPass==='object'){editPass=j.grant||'';grantAt=Date.now()}
  if(j.error==='auth'){if(device)localStorage.removeItem('bio');logout(true);throw Error('sign in again')}
  if(j.error){if(j.error==='Wrong passphrase'){editPass='';if(typeof body.pass==='object')throw Error('passkey not accepted, try again')}throw Error(j.error)}
  return j;
}
async function setCfg(patch){await api('config',{config:patch});Object.assign(cfg,patch)}
// The last answer is kept on this device (removed at sign out) so the pages open at once.
const SAVED='last2';
localStorage.removeItem('last');
const emailOf=t=>{try{return JSON.parse(atob(t.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).email.toLowerCase()}catch{return''}};
let stale=false,loading=null;
async function apply(j){
  me=j.email;tg=j.telegram||tg;meetings=j.meetings||[];users=j.users||[];logins=j.logins||[];changes=j.changes||[];mine=new Set(j.mine||[]);makerLog=j.makerLog||[];waiting=j.waiting||{};passkeys=j.passkeys||[];challenge=stale?'':j.challenge||'';challengeAt=Date.now();role=j.role;requests=j.requests||[];summary=j.summary||null;asked=!!j.request;setRole();
  cfg={open:{},heads:{},lock:'',enc:null,diary:{},...j.config};
  if(cfg.enc&&!key){
    ready=false;
    if(secret){
      const k=secret.key||await derive(secret.pass,cfg.enc.salt);
      try{await open_(k,cfg.enc.check);key=k}catch{}
    }
    if(!key){if(!$('unlock'))unlockForm();return false}
  }
  const next={};
  for(const e of j.entries){
    const o=e.enc?await open_(key,e.enc):e;
    next[e.id]={...o,id:e.id,d:e.d,x:e.x};
  }
  const dn={};
  for(const r of j.diary){const o=r.data[0]==='{'?JSON.parse(r.data):await open_(key,r.data);dn[r.id]=o}
  diary=dn;rows=next;ready=true;refresh();return true;
}
async function showSaved(){
  if(ready) return;
  try{
    const j=JSON.parse(localStorage.getItem(SAVED)||'null');
    if(!j||(!device&&j.email!==emailOf(token))) return;
    stale=true;
    if(await apply(j)) toast('Showing saved data, getting the latest…',true);
  }catch{localStorage.removeItem(SAVED);stale=false}
}
function load(){
  if(!token&&!device) return Promise.resolve();
  return loading||(loading=(async()=>{
    await showSaved();
    const j=await api('load');
    const wasStale=stale;stale=false;
    if(token||device)try{localStorage.setItem(SAVED,JSON.stringify(j))}catch{}
    if(await apply(j)){if(wasStale)$('msg').style.display='none';offerBio();weekly()}
  })().finally(()=>loading=null));
}
// After a change, read again even if a read was already on the way.
const reload=()=>(loading||Promise.resolve()).catch(()=>{}).then(load);
const logIn=()=>api('login').then(j=>sessionStorage.setItem('sid',j.sid||'')).catch(()=>{});
const HOME='https://connectcoops.sivapnlr80.workers.dev/';
function logout(expired){
  // The Audit Desk session lives on the server for hours, so signing out ends it there too.
  if(expired!==true){
    const desk=sessionStorage.getItem('desk');
    if(desk) fetch(CONFIG.API_URL,{method:'POST',body:JSON.stringify({action:'desk',op:'close',session:desk}),keepalive:true}).catch(()=>{});
    sessionStorage.removeItem('desk');
  }
  const sid=sessionStorage.getItem('sid');
  if(sid) fetch(CONFIG.API_URL,{method:'POST',body:JSON.stringify({action:'logout',sid}),keepalive:true}).catch(()=>{});
  sessionStorage.removeItem('sid');sessionStorage.removeItem('seen');localStorage.removeItem(SAVED);
  token='';key=null;rows={};ready=false;sessionStorage.removeItem('t');
  window.google?.accounts.id.disableAutoSelect();
  // Sign out goes to the home page; an expired sign-in stays here to sign in again.
  const go=()=>{if(expired===true) location.reload(); else location.replace(HOME)};
  if(!bioSaved()?.stay) return go();
  // Signing out also forgets a saved computer.
  if(device) fetch(CONFIG.API_URL,{method:'POST',body:JSON.stringify({action:'unenroll',device}),keepalive:true}).catch(()=>{});
  device='';localStorage.removeItem('bio');
  keyStore('readwrite',t=>t.delete('k')).catch(()=>{}).then(go);
}
// Signs out after 5 idle minutes. The time of the last activity is checked too, because a
// sleeping phone or a background tab can hold the timer back.
const IDLE=5*60e3;
let seen=+sessionStorage.getItem('seen')||0;
function bump(){
  if(!(token||device)||bioSaved()?.stay) return;
  const now=Date.now();
  if(seen&&now-seen>=IDLE) return logout();
  if(now-seen<1000) return;
  seen=now;sessionStorage.setItem('seen',now);
  clearTimeout(idle);idle=setTimeout(logout,IDLE);
}
// Opens the audit app with this sign-in, so that it does not ask again.
document.addEventListener('click',async ev=>{
  const a=ev.target.closest('[data-desk]');if(!a||ev.ctrlKey||ev.metaKey) return;
  ev.preventDefault();
  if(unsaved()&&!confirm('Leave this page? What you typed is not saved yet.')) return;
  toast('Opening Coop Audit Desk…',true);
  try{const j=await post('desk',{action:'desk',op:'open',...(device?{device}:{token})});if(j.session)sessionStorage.setItem('desk',j.session)}catch{}
  location.href=a.href;
});
const boot=()=>load().catch(e=>{if(ready)return toast('Could not refresh: '+e.message+'. Showing saved data.',true);$('main').innerHTML=`<div class="card">${esc(e.message)} <button id="out">Sign out</button></div>`});
// Google's sign-in script loads on its own so a slow answer does not hold up the app.
const gsi=new Promise((ok,no)=>{if(window.google?.accounts)return ok();const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;s.onload=ok;s.onerror=no;document.head.append(s)});
window.addEventListener('DOMContentLoaded',()=>{
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(!CONFIG.API_URL||!CONFIG.CLIENT_ID){$('main').innerHTML='<div class="card">Setup pending: fill config.js (see README).</div>';return}
  const init=()=>google.accounts.id.initialize({client_id:CONFIG.CLIENT_ID,auto_select:true,callback:r=>{token=r.credential;sessionStorage.setItem('t',token);bump();$('main').innerHTML='<div class="card">Loading…</div>';logIn();boot()}});
  if(bioSaved()?.stay){$('main').innerHTML='<div class="card">Loading…</div>';openSaved()}
  else if(token){if(seen&&Date.now()-seen>=IDLE)return logout();seen=0;bump();boot();gsi.then(init).catch(()=>{})}
  else{$('main').innerHTML=`<div class="portal">${title('Association accounts','District Unit, SPSR Nellore')}<div class="split even"><section class="card"><h3>Members and employees</h3>${bioSaved()?'<p><button class="pri" data-bio="login">Login with fingerprint / Face ID</button> <button data-bio="forget">Remove fingerprint login</button></p>':''}<p>Sign in with your Google account.</p><div id="gbtn"></div><ul class="who-sees"><li><b>EC members:</b> all accounts and reports</li><li><b>Employees:</b> yearly income and expenses, news and events</li></ul></section><section class="card"><h3>Guests</h3><p>News, events and details of the association are open to everyone, without sign-in.</p><p><a class="btn" href="${HOME}">Go to the association website</a></p><p class="mu">Working in the Cooperation Department? Sign in once and send a request for employee access.</p></section></div></div>`;gsi.then(()=>{init();if($('gbtn'))google.accounts.id.renderButton($('gbtn'),{theme:'outline',size:'large'})}).catch(()=>{if($('gbtn'))$('gbtn').textContent='Google sign-in did not load. Check the network and reload.'})}
  setInterval(()=>{if((ready||stale)&&!document.hidden)load().catch(()=>{})},60000);
});
for(const n of ['click','keydown','touchstart','input','mousemove','scroll']) document.addEventListener(n,bump,{passive:true,capture:true});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)bump()});

document.querySelectorAll('header img').forEach(img => {
  img.tabIndex = 0;
  img.title = 'Home';
  img.setAttribute('role', 'link');
  img.onclick = () => location.href = HOME;
  img.onkeydown = e => { if (e.key === 'Enter') img.onclick(); };
});

// A new release changes the ?v= numbers in index.html. Open pages reload to get it, but
// only when the user comes back or changes page, and never over anything not yet saved.
const versions=doc=>[...doc.querySelectorAll('script[src*="?v="],link[href*="?v="]')].map(e=>e.getAttribute('src')||e.getAttribute('href')).join();
function unsaved(){
  if(saving||document.querySelector('dialog')||[...document.querySelectorAll('input,textarea,select')].some(changed)) return true;
  if(ui.edit||ui.draft.a||ui.draft.p||ui.draft.lines) return true;
  if(Object.keys(drafts).length||Object.keys(REG.desp).length||DV.edit||DV.ny||eventEdit||newImage||dropImage) return true;
  if(!meetDraft) return false;
  const old=meetings.find(x=>x.id===meetDraft.id)||blank();
  return JSON.stringify([meetDraft.t,meetDraft.items])!==JSON.stringify([old.t,old.items]);
}
async function update(){
  if(document.hidden) return;
  try{
    const res=await fetch('index.html',{cache:'no-store'});
    if(!res.ok) return;
    const next=versions(new DOMParser().parseFromString(await res.text(),'text/html'));
    // Reload once for each release, so an old copy from a cache cannot cause a loop.
    if(!next||next===versions(document)||next===sessionStorage.getItem('upd')||unsaved()) return;
    sessionStorage.setItem('upd',next);location.reload();
  }catch{}
}
document.addEventListener('visibilitychange',update);
window.addEventListener('hashchange',update);
