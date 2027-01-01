// Years before this one are closed: view and download only.
const DIARY_FROM=2027,isLocked=y=>y<DIARY_FROM;
const DV={year:Math.max(+today.slice(0,4),DIARY_FROM),cads:{},tab:'abstract',div:'',q:'',edit:null};
let diary={};
// Rows edited in the list and not yet saved, by id.
let drafts={};
VIEWS.diary='Diary';
const dcfg=y=>({rs:0,rb:0,rp:0,rg:0,ps:0,pb:0,cs:0,cb:0,share:0,soc:1500,mem:300,kit:'5000:9, 3000:7, 1500:4',mk:[0,1,1,1],...(cfg.diary||{})[y]});
// Arrears of a society or member who is also in the year before are that year's balance as it
// stands now, so money posted there later still comes off. Without such a row the typed figure stays.
const sameKey=r=>[r.y,r.t,r.t==='society'?r.div:'',r.t==='member'?officeName(r.sub):r.sub,r.n].map(v=>String(v||'').trim().toLowerCase()).join('|');
function carrier(){
  const byId={},byKey={},got=collected();
  for(const r of Object.values(diary)) if(!r.x&&(r.t==='society'||r.t==='member')){byId[r.id]=r;(byKey[sameKey(r)]=byKey[sameKey(r)]||[]).push(r)}
  const prevOf=r=>{
    if(r.t!=='society'&&r.t!=='member') return null;
    if(r.prev) return byId[r.prev]||null;
    const was=byKey[sameKey({...r,y:r.y-1})]||[];
    // Two of the same name cannot be told apart.
    return was.length===1&&(byKey[sameKey(r)]||[]).length<2?was[0]:null;
  };
  const carry=r=>{const p=prevOf(r);return p?{...r,arr:num(carry(p).arr)+num(p.due)-num(p.rc)-(got[p.id]||0)}:r};
  return{prevOf,carry};
}
const parties=y=>Object.values(diary).filter(r=>!r.x&&r.y===y).map(r=>DV.tab==='list'&&drafts[r.id]||r).map(carrier().carry).map(filled).map(r=>r.t==='member'?{...r,sub:officeName(r.sub)}:r).sort(orgOrder);
const collected=()=>{const m={};for(const e of all())if(e.m&&e.s==='R')m[e.m]=(m[e.m]||0)+amt(e);return m};
// Old balance = arrears not yet covered by "Old" receipts; "received before app" goes against arrears first.
const rows_=y=>{
  const got=collected(),old={};
  for(const e of all()) if(e.m&&e.s==='R'&&e.h==='diary_old') old[e.m]=(old[e.m]||0)+amt(e);
  return parties(y).map(r=>{const rec=num(r.rc)+(got[r.id]||0),tot=num(r.arr)+num(r.due),bal=tot-rec,obal=Math.max(0,num(r.arr)-(old[r.id]||0)-num(r.rc));return{...r,tot,rec,bal,obal,nbal:bal-obal}});
};
const sum=(a,k)=>a.reduce((s,r)=>s+num(r[k]),0);
const stockOf=(y,R=rows_(y))=>{const c=dcfg(y);return[['Small','rs','s'],['Big','rb','bg'],['Poster','rp','po'],['Bag','rg','bag']].map(([n,a,b])=>[n,num(c[a]),sum(R,b),num(c[a])-sum(R,b)])};
// Who got what from that year's stock, then the totals and, once saved, what was despatched.
function issuedOf(y,R=rows_(y)){
  const ITEMS=['s','bg','po','bag'],stock=stockOf(y,R),sent=despatched(y,R);
  const by=[['Societies','society'],['Members','member'],['Sale','sale'],['Free','free'],['Others','other']].map(([n,t])=>[n,...ITEMS.map(f=>sum(R.filter(r=>r.t===t),f))]);
  return[...by,['Total issued',...ITEMS.map(f=>sum(R,f))],['Received from State',...stock.map(s=>s[1])],['Stock left',...stock.map(s=>s[3])],...(sent?[['Despatched',...sent,'-','-'],['Balance after despatch',...sent.map((v,i)=>stock[i][1]-v),'-','-']]:[])];
}
const issuedTable=issued=>table(['Issued to','Small','Big','Poster','Bag'],issued.map(l=>row([l[0],...l.slice(1).map(v=>v==='-'?v:fmt(v))],['Total issued','Stock left','Balance after despatch'].includes(l[0])?'t':'')),[1,2,3,4]);
const stockTiles=(y,stock)=>`<div class="grid">${stock.map(s=>`<div><div class="mu">${s[0]}</div><div class="big ${s[3]<0?'out':''}">${fmt(s[3])}</div><div class="mu">of ${fmt(s[1])}</div></div>`).join('')}</div>`;
// Dashboard: the newest diary year that has a list or stock entered.
function stockCard(){
  const years=[...Object.values(diary).filter(r=>!r.x).map(r=>num(r.y)),...Object.entries(cfg.diary||{}).filter(([,c])=>['rs','rb','rp','rg'].some(k=>num(c[k]))).map(([y])=>+y)].filter(Boolean);
  if(!years.length) return '';
  const y=Math.max(...years),R=rows_(y);
  return `<div class="card"><h3>Diary ${y}: stock abstract</h3><p class="mu">Stock left</p>${stockTiles(y,stockOf(y,R))}${issuedTable(issuedOf(y,R))}</div>`;
}
// Old = arrears, New = this year's due, for the latest diary list.
function diaryCard(){
  const years=Object.values(diary).filter(r=>!r.x&&(r.t==='society'||r.t==='member')).map(r=>num(r.y));
  if(!years.length) return '';
  const y=Math.max(...years),R=rows_(y).map(r=>({...r,old:num(r.arr),new:num(r.due)}));
  const types=[['Staff','member'],['Societies','society'],['Others','other']].filter(([,t])=>t!=='other'||R.some(r=>r.t===t&&(r.obal||r.nbal)));
  const bal=list=>[sum(list,'obal'),sum(list,'nbal')],due=[sum(R,'old'),sum(R,'new')],left=bal(R);
  const line=(name,[o,n],cls)=>row([name,fmt(o),fmt(n),fmt(o+n)],cls);
  const pct=sum(due.map(v=>({v})),'v'),got=pct-left[0]-left[1],p=pct?Math.max(0,Math.min(100,Math.round(got/pct*100))):0;
  return `<div class="card"><h3>Diary ${y}</h3><div class="meter"><i style="width:${p}%"></i></div><p class="mu">${p}% collected</p>${table(['₹','Old','New','Total'],[line('Due',due),line('Collection',due.map((d,i)=>d-left[i])),line('Balance',left,'t'),...types.map(([n,t])=>line(n+' balance',bal(R.filter(r=>r.t===t))))],[1,2,3])}</div>`;
}
const COLS_=['arr','due','tot','rec','bal','s','bg','po','bag'];
const HEAD_=['Arrears','Due this year','Total','Received','Balance','Small','Big','Poster','Bag'];

async function saveParties(list,samePass){
  if(!samePass) editPass='';
  // The link to last year's row is kept, so a rename or transfer does not lose it.
  const {prevOf}=carrier();
  list=list.map(r=>{const p=!r.prev&&prevOf(diary[r.id]||r);return p?{...r,prev:p.id}:r});
  const out=[];
  for(const r of list) out.push({id:r.id,data:key?await seal(r):JSON.stringify(r)});
  for(let i=0;i<out.length;i+=200) await api('diary',{rows:out.slice(i,i+200)});
  for(const r of list){diary[r.id]=r;delete drafts[r.id]}
}
const listRows=R=>R.filter(r=>(DV.listOffice?r.t==='member'&&r.sub===DV.listOffice:r.t!=='member'&&(!DV.div||r.div===DV.div))&&r.n.toLowerCase().includes(DV.q.toLowerCase()));
const listSum=L=>`Due <b>₹${fmt(sum(L,'tot'))}</b> · Received <b class="in">₹${fmt(sum(L,'rec'))}</b> · Balance <b class="out">₹${fmt(sum(L,'bal'))}</b>`;
// Slabs are stored as "due:small:big:poster:bag, ..." (poster and bag default to 1 in older rules); a society gets the highest slab its due reaches.
const slabs=kit=>String(kit||'').split(',').filter(x=>x.trim()).map(x=>{const [due,s,bg,po,bag]=x.split(':').map(v=>v.trim()===''?NaN:Number(v));return [due||0,s||0,bg||0,Number.isFinite(po)?po:1,Number.isFinite(bag)?bag:1]});
const slabText=list=>list.map(x=>x.join(':')).join(', ');
const kitFor=(due,kit)=>{const hit=slabs(kit).sort((a,b)=>b[0]-a[0]).find(x=>due>=x[0]);return hit?{s:hit[1],bg:hit[2],po:hit[3],bag:hit[4]}:{s:0,bg:0,po:1,bag:1}};
const slabEditor=(kit,scope,dis='')=>`<h3>Diaries for each society, by its due</h3>${table(['Due ₹ from','Small','Big','Poster','Bag',''],slabs(kit).map((row,i)=>[...row.map((v,j)=>`<input type="number" min="0" data-slab="${i}" data-col="${j}" data-scope="${scope}" value="${v}" aria-label="${['Due','Small','Big','Poster','Bag'][j]}" ${dis}>`),dis?'':`<button type="button" data-dact="slabdel" data-scope="${scope}" data-i="${i}" aria-label="Remove">✕</button>`]))}${dis?'':`<p><button type="button" data-dact="slabadd" data-scope="${scope}">+ Add due amount</button></p>`}`;
async function setKit(scope,list){
  const kit=slabText(list);
  if(scope==='ny') DV.ny.kit=kit;
  else await changeRule({kit})
}
// Saves a rule change and carries it into that year's societies and members. Each due or
// count that still follows the old rule takes the new value; numbers typed by hand stay.
async function changeRule(patch){
  const y=DV.year,old=dcfg(y),now={...old,...patch},rows=[];
  for(const r of Object.values(diary)){
    if(r.x||r.y!==y||(r.t!=='society'&&r.t!=='member')) continue;
    const k=r.t==='society'?'soc':'mem',n={...r};
    if(num(now[k])>0&&num(r.due)===num(old[k])) n.due=num(now[k]);
    if(num(r.s)+num(r.bg)+num(r.po)+num(r.bag)){
      const was=autoKit(r.t,num(r.due),old),next=autoKit(r.t,num(n.due),now);
      for(const f in next) if(num(r[f])===was[f]) n[f]=next[f];
    }
    if(['due','s','bg','po','bag'].some(f=>num(n[f])!==num(r[f]))) rows.push(n);
  }
  editPass='';
  await setCfg({diary:{...cfg.diary,[y]:now}});
  if(rows.length) await saveParties(rows,true);
  toast(rows.length?`Rule saved, ${rows.length} rows updated`:'Rule saved');
}
const kitOf=scope=>slabs(scope==='ny'?DV.ny.kit:dcfg(DV.year).kit);

V.diary=function(){
  // EC members only read: the Abstract and the printed-register view.
  const lock=isLocked(DV.year);
  if(!canWrite||lock){DV.edit=DV.ny=null;if(DV.tab!=='register') DV.tab='abstract'}
  const y=DV.year,c=dcfg(y),R=rows_(y),dis=isAdmin?'':'disabled';
  const years=[...new Set([y,+today.slice(0,4),+today.slice(0,4)+1,...Object.values(diary).map(r=>r.y)])].sort();
  const bar=`<div class="row"><label>Diary year<select data-dv="year">${years.map(v=>`<option ${v===y?'selected':''}>${v}</option>`).join('')}</select></label></div>${lock?`<p class="mu">🔒 ${y} is locked (view only).</p>`:''}
  <div class="seg dtabs">${[['abstract','📊 Abstract'],['list','🏘️ Societies & Members'],['offices','🏢 Offices & Employees'],['setup','📦 Stock & Rates'],['register','🖨️ View / PDF']].filter(([k])=>canWrite&&!lock||k==='abstract'||k==='register').map(([k,l])=>`<button data-tab="${k}" class="${DV.tab===k?'on':''}">${l}</button>`).join('')}</div>`;
  const stock=stockOf(y,R);

  if(DV.tab==='abstract'){
    const g={};for(const r of R)(g[r.div+'|'+r.sub]=g[r.div+'|'+r.sub]||[]).push(r);
    const keys=Object.keys(g).sort(),lines=[];
    for(const d of [...new Set(keys.map(k=>k.split('|')[0]))]){
      for(const k of keys.filter(k=>k.startsWith(d+'|'))) lines.push([d,k.split('|')[1],...COLS_.map(f=>sum(g[k],f))]);
      lines.push([d,'Division total',...COLS_.map(f=>sum(R.filter(r=>r.div===d),f)),1]);
    }
    lines.push(['','GRAND TOTAL',...COLS_.map(f=>sum(R,f)),1]);
    const paid=all().filter(e=>e.h==='diary_dues'&&e.d.startsWith(y+'-')).reduce((s,e)=>s+(e.s==='P'?1:-1)*amt(e),0);
    const cost=num(c.ps||c.rs)*num(c.cs)+num(c.pb||c.rb)*num(c.cb)+num(c.share);
    sheet=[[`Diary ${y} Abstract`],['Division','Office / Sub-division',...HEAD_],...lines.map(l=>l.slice(0,11)),[],['Item','Received from State','Issued','Balance'],...stock,[],['Cost payable to State',cost],['Paid (cash book)',paid],['Balance to pay',cost-paid]];
    const issued=issuedOf(y,R);
    sheet.push([],['Issued to','Small','Big','Poster','Bag'],...issued);
    const left=`<div class="card"><h3>${y}: stock left</h3>${stockTiles(y,stock)}</div>
    <div class="card"><h3>Distribution</h3>${issuedTable(issued)}</div>`;
    return bar+left+`<div class="two"><div class="card"><h3>Stock</h3>${table(['Item','From State','Issued','Balance'],stock.map(s=>[s[0],s[1],s[2],`<span class="${s[3]<0?'out':''}">${s[3]}</span>`]),[1,2,3])}</div>
    <div class="card"><h3>State payment</h3>${table(['','₹'],[['Cost (small, big, APJAC share)',fmt(cost)],['Paid (from cash book)',fmt(paid)],row(['Balance',fmt(cost-paid)],'t')],[1])}</div></div>
    <div class="row"><button data-act="xlsx">Download Excel</button><button data-act="pdf">Download PDF</button></div><div class="card">${table(['Division','Office / Sub-division',...HEAD_],lines.map(l=>row([esc(l[0]),esc(l[1]),...l.slice(2,11).map(fmt)],l[11]?'t':'')),[2,3,4,5,6,7,8,9,10])}</div>`;
  }

  if(DV.tab==='register'&&!DV.edit) return bar+registerView(y);

  if(DV.edit){
    const e=DV.edit;
    const carried=e.id&&carrier().prevOf(e);
    const f=(k,l,t='number')=>`<label>${l}<input id="f_${k}" type="${t}" ${k==='div'||k==='sub'?`list="l_${k}"`:''} value="${esc(e[k]??'')}" ${k==='n'||k==='div'||k==='sub'?'required':''} ${k==='arr'&&carried?'readonly':''}></label>`;
    return bar+`<form class="card" id="party" style="max-width:560px;margin:auto"><h3>${e.id?'Edit':'New society / member'}</h3><label>Type<select id="f_t">${['society','member','other','sale','free'].map(t=>`<option ${e.t===t?'selected':''}>${t}</option>`).join('')}</select></label>
    ${orgFields(e,R)}<div class="grid">${f('arr',carried?`Arrears ₹ (${e.y-1} balance)`:'Arrears ₹')}${f('due','This year due ₹')}${f('s','Small')}${f('bg','Big')}${f('po','Poster')}${f('bag','Bag')}${f('rc','Received before app ₹')}</div><br>
    <div class="row"><button class="pri">Save</button><button type="button" data-dact="close">Cancel</button>${e.id?'<button type="button" data-dact="remove">Delete</button>':''}</div></form>`;
  }

  if(DV.tab==='offices'){
    const key=r=>r.div+'|'+r.sub,label=k=>k.split('|')[1]||'';
    const staff=R.filter(r=>r.t==='member'),offs=[...new Set([...OFFICES.map(o=>o.join('|')),...staff.map(key)])];
    if(!offs.includes(DV.office)) DV.office=offs[0]||'';
    const L=byCadre(staff.filter(r=>key(r)===DV.office).sort((a,b)=>a.n.localeCompare(b.n))),m=L.find(r=>r.id===DV.move);
    const opts=(list,sel)=>list.map(k=>`<option value="${esc(k)}" ${k===sel?'selected':''}>${esc(label(k))}</option>`).join('');
    const move=m&&isAdmin?`<div class="card" id="movecard"><h3>Transfer ${esc(m.n)}</h3><p>Moves with them: Old balance <b>₹${fmt(m.obal)}</b>, New balance <b>₹${fmt(m.nbal)}</b></p><div class="row"><label>To office<select id="moveto"><option value="">-- Choose office --</option>${opts(offs.filter(k=>k!==DV.office),'')}</select></label><button class="pri" data-dact="domove">Transfer</button><button data-dact="nomove">Cancel</button></div><p class="mu">For a new office, use ✎ and type its name.</p></div>`:'';
    const F=['obal','nbal','bal','rec','s','bg','po','bag'];
    sheet=[[`Diary ${y} Employees: ${label(DV.office)}`],['Sl.','Name','Designation','Old balance','New balance','Total balance','Received','Small','Big','Poster','Bag'],...L.map((r,i)=>[i+1,r.n,r.cad||'',...F.map(f=>num(r[f]))]),['','TOTAL','',...F.map(f=>sum(L,f))]];
    return bar+`<div class="row"><label>Office<select data-dv="office">${opts(offs,DV.office)}</select></label>${isAdmin?`<button data-dact="addsociety">+ Add Society</button>${DV.office?'<button data-dact="addstaff">+ Add employee</button><button data-dact="deloffice" class="danger">Delete office</button>':''}`:''}<button data-act="xlsx">Download Excel</button><button data-act="pdf">Download PDF</button></div>${move}
    <p>Employees <b>${L.length}</b> · Old balance <b>₹${fmt(sum(L,'obal'))}</b> · New balance <b>₹${fmt(sum(L,'nbal'))}</b></p><div class="card">${table(['Name','Designation','Old balance','New balance','Total balance',''],L.map(r=>[esc(r.n),canWrite?cadSelect(`data-cad="${esc(r.id)}" aria-label="Designation of ${esc(r.n)}"`,DV.cads[r.id]??r.cad):esc(r.cad),fmt(r.obal),fmt(r.nbal),fmt(r.bal),canWrite?`<button data-collect="${esc(r.id)}">Collect</button>${isAdmin?` <button data-move="${esc(r.id)}">Transfer</button> <button data-party="${esc(r.id)}" aria-label="Edit">✎</button> <button data-delstaff="${esc(r.id)}" class="danger">Delete</button>`:''}`:'']),[2,3,4])}<p><button type="button" class="pri" data-dact="savecads" id="savecads" ${Object.keys(DV.cads).length?'':'hidden'}>Save designations</button></p></div>`;
  }

  if(DV.tab==='list'){
    const divs=[...new Set(R.map(r=>r.div))].sort();
    const offs=[...new Set([...OFFICES.map(o=>o[1]),...R.filter(r=>r.t==='member').map(r=>r.sub)])];
    if(DV.listOffice&&!offs.includes(DV.listOffice)) DV.listOffice='';
    const L=DV.listOffice?byCadre(listRows(R)):listRows(R);
    const head=[`Arrears upto ${y-1}`,`Diary due in ${y}`,...HEAD_.slice(2)];
    sheet=[[`Diary ${y} Distribution ${DV.div}`],['Sl.','Name','Designation','Division','Office / Sub-division',...head,'Signature of Receiver'],...L.map((r,i)=>[i+1,r.n,r.cad||'',r.div,r.sub,...COLS_.map(f=>num(r[f])),'']),['','TOTAL','','','',...COLS_.map(f=>sum(L,f))]];
    return bar+`<div class="row"><label>Name of the Office<select data-dv="listOffice"><option value="">Societies (no office)</option>${offs.map(o=>`<option value="${esc(o)}" ${o===DV.listOffice?'selected':''}>${esc(o)}</option>`).join('')}</select></label><label>Division<select data-dv="div" ${DV.listOffice?'disabled':''}><option value="">All</option>${divs.map(d=>`<option ${d===DV.div?'selected':''}>${esc(d)}</option>`).join('')}</select></label><label>Search<input data-dv="q" value="${esc(DV.q)}"></label>${canWrite?'<button data-dact="new">+ Add</button>':''}<button data-act="xlsx">Download Excel</button><button data-act="pdf">Download PDF</button></div>
    <p id="listsum">${listSum(L)}</p>`+listView(y,L);
  }

  const inp=(k,l,t='number')=>`<label>${l}<input type="${t}" data-dc="${k}" value="${esc(c[k])}" ${dis}></label>`;
  const out=R.filter(r=>r.t==='sale'||r.t==='free');
  const qty=id=>[['s','Diary - Small'],['bg','Diary - Big'],['po','Poster'],['bag','Bag']].map(([k,l])=>`<label>${l}<input type="number" min="0" step="1" id="${id}_${k}" placeholder="0"></label>`).join('');
  const lists=parties(y).some(r=>r.t==='society'||r.t==='member'),prev=parties(y-1).length;
  // One section at a time, picked from the cards on top.
  const made=sum(R,'s')+sum(R,'bg'),cost=num(c.ps||c.rs)*num(c.cs)+num(c.pb||c.rb)*num(c.cb)+num(c.share);
  const secs=[['soc','🏘️','Society rule',`₹${fmt(c.soc)} a year · ${slabs(c.kit).length} due slabs`],
    ['mem','👤','Member rule',`₹${fmt(c.mem)} a year · ${['Small','Big','Poster','Bag'].map((n,i)=>c.mk[i]?`${c.mk[i]} ${n}`:'').filter(x=>x).join(', ')||'nothing'}`],
    ['stock','📦','Stock',`Left: ${fmt(stock[0][3])} small · ${fmt(stock[1][3])} big`],
    ['issue','🎁','Sale / Free',`${out.length} issued`],
    ['state','🏛️','State supply & cost',`${fmt(made)} diaries given · ₹${fmt(cost)}`],
    ...(isAdmin?[['year','🗓️','Year actions',`${y+1} list, dues, distribute`]]:[])];
  if(!secs.some(x=>x[0]===DV.sec)) DV.sec='soc';
  const pick=`<div class="opts">${secs.map(([k,i,t,info])=>`<button type="button" data-sec="${k}" class="${DV.sec===k?'on':''}" aria-pressed="${DV.sec===k}"><span>${i}</span><b>${t}</b><small>${info}</small></button>`).join('')}</div>`;
  const note=`<p class="mu">A change here updates the ${y} societies and members list. Numbers typed by hand are kept.</p>`;
  const panel={
    soc:()=>`<div class="card"><h3>${y}: society rule</h3><div class="grid">${inp('soc','Society due per year ₹')}</div>${slabEditor(c.kit,'c',dis)}${note}</div>`,
    mem:()=>`<div class="card"><h3>${y}: member rule</h3><div class="grid">${inp('mem','Member due per year ₹')}</div><h3>Diaries for each member with a due</h3>${table(['Small','Big','Poster','Bag'],[c.mk.map((v,i)=>`<input type="number" min="0" data-mk="${i}" value="${v}" aria-label="Member ${['Small','Big','Poster','Bag'][i]}" ${dis}>`)])}${note}</div>`,
    stock:()=>`<div class="card"><h3>${y}: stock left</h3><div class="grid">${stock.map(s=>`<div><div class="mu">${s[0]}</div><div class="big ${s[3]<0?'out':''}">${fmt(s[3])}</div><div class="mu">of ${fmt(s[1])}</div></div>`).join('')}</div></div>
      ${isAdmin?`<form class="card" id="stockin"><h3>+ Add stock received (${y})</h3><div class="grid">${qty('in')}</div><br><button class="pri">Add to stock</button></form>`:''}`,
    issue:()=>`<form class="card" id="issue"><h3>Give for Sale / Free (${y})</h3><div class="row"><label>Type<select id="is_t"><option value="sale">Sale</option><option value="free">Free</option></select></label><label>Given to<input id="is_n" required></label><label>Price ₹ (sale)<input type="number" min="0" id="is_price"></label><label>Received ₹<input type="number" min="0" id="is_rc"></label></div><div class="grid">${qty('is')}</div><br><button class="pri">Issue</button><p class="mu">Money from a sale is entered in + Entry under “Sales - Diaries”.</p></form>
      ${out.length?`<div class="card"><h3>Sale / Free issued</h3>${table(['Given to','Type','Small','Big','Poster','Bag',''],out.map(r=>[esc(r.n),r.t==='sale'?'Sale':'Free',...['s','bg','po','bag'].map(f=>fmt(r[f])),`<button data-party="${esc(r.id)}" aria-label="Edit">✎</button>`]),[2,3,4,5])}</div>`:''}`,
    state:()=>`<div class="card"><h3>${y}: total received from State (correct here if wrong)</h3><div class="grid">${inp('rs','Small diaries')}${inp('rb','Big diaries')}${inp('ps','Small billed by State')}${inp('pb','Big billed by State')}${inp('rp','Posters')}${inp('rg','Bags')}${inp('cs','Cost per small ₹')}${inp('cb','Cost per big ₹')}${inp('share','APJAC / other share ₹')}</div></div>`,
    year:()=>`<div class="card"><h3>${y}: year actions</h3><p class="row"><button data-dact="newyear">Create ${y+1} list from ${y}</button><button data-dact="rates">Apply dues to all in ${y}</button><button data-dact="dist">Distribute to those with nothing issued</button></p><p class="mu">New year carries each balance forward as arrears. Distribution: societies by the society rule, members by the member rule; it stops when stock runs out.</p></div>${DV.ny?`
      <form class="card" id="nyf"><h3>Rule for ${y+1}</h3><div class="grid">${[['soc','Society due per year ₹','number'],['mem','Member due per year ₹','number']].map(([k,l,t])=>`<label>${l}<input name="${k}" type="${t}" value="${esc(DV.ny[k])}" required></label>`).join('')}</div>${slabEditor(DV.ny.kit,'ny')}
      <p class="row"><button class="pri">Create ${y+1} list</button><button type="button" data-dact="nycancel">Cancel</button></p></form>`:''}`
  };
  const first=!lists&&prev&&isAdmin?`<div class="card"><p>No societies / members in ${y} yet.</p><button class="pri" data-dact="fromprev">Create ${y} list from ${y-1}</button></div>`:'';
  return bar+first+pick+panel[DV.sec]();
};

document.addEventListener('click',async ev=>{
  const t=ev.target.closest('button');if(!t) return;
  const {tab,dact,party,collect,move,delstaff,sec}=t.dataset;
  // Deleting removes people from the selected diary year only; cash book receipts stay.
  const owes=list=>sum(list,'bal')>0?`\nPending balance ₹${fmt(sum(list,'bal'))} will be removed from the diary totals.`:'';
  try{
    if(delstaff){
      const r=rows_(DV.year).find(r=>r.id===delstaff);
      if(!r||!confirm(`Delete ${r.n} from ${DV.year}?${owes([r])}`)) return;
      await saveParties([{...diary[delstaff],x:1}]);DV.move='';toast('Deleted');render();
    }
    else if(dact==='deloffice'){
      const L=rows_(DV.year).filter(r=>r.t==='member'&&r.div+'|'+r.sub===DV.office);
      if(!L.length||!confirm(`Delete office ${DV.office.split('|')[1]} and its ${L.length} employee(s) from ${DV.year}?${owes(L)}\nTransfer employees first if you want to keep them.`)) return;
      await saveParties(L.map(r=>({...diary[r.id],x:1})));DV.office=DV.move='';toast('Office deleted');render();
    }
    else if(dact==='addsociety'){DV.edit={t:'society',div:DV.office.split('|')[0],sub:'',y:DV.year,due:0};render()}
    else if(sec){DV.sec=sec;DV.ny=null;render()}
    else if(tab){DV.tab=tab;DV.edit=DV.ny=null;render()}
    else if(move){DV.move=move;render();$('movecard').scrollIntoView({block:'center'});$('moveto').focus({preventScroll:true})}
    else if(party){DV.edit={...filled(carrier().carry(drafts[party]||diary[party]))};render()}
    else if(collect){
      const r=rows_(DV.year).find(r=>r.id===collect);
      ui.edit=null;ui.kind='R';ui.bulk=false;ui.draft={h:r.obal>0?'diary_old':'diary',m:r.id,p:r.n,a:r.obal>0?r.obal:r.bal>0?r.bal:''};location.hash='add';
    }
    else if(dact==='savecads'){
      t.disabled=true;
      await saveParties(Object.entries(DV.cads).filter(([id])=>diary[id]).map(([id,cad])=>({...diary[id],cad})));
      DV.cads={};toast('Saved');render();
    }
    else if(dact==='new'){DV.edit={t:'society',div:DV.div,y:DV.year,due:dcfg(DV.year).soc};render()}
    else if(dact==='addstaff'){const [div='',sub='']=DV.office.split('|');DV.edit={t:'member',div,sub,y:DV.year,due:dcfg(DV.year).mem};render()}
    else if(dact==='nomove'){DV.move='';render()}
    else if(dact==='domove'){
      const to=$('moveto').value;
      if(!to) return toast('Choose an office');
      const [div,sub]=to.split('|');
      await saveParties([{...diary[DV.move],div,sub}]);
      // Open the office they went to, so they are seen there with their balances.
      DV.office=to;DV.move='';render();toast('Transferred to '+sub);
    }
    else if(dact==='close'){DV.edit=null;render()}
    else if(dact==='newyear'){
      if(parties(DV.year+1).some(r=>r.t==='society'||r.t==='member')) return toast(`${DV.year+1} already exists`);
      const {soc,mem,kit}=dcfg(DV.year);DV.ny={soc,mem,kit};DV.sec='year';render();$('nyf').scrollIntoView();
    }
    else if(dact==='nycancel'){DV.ny=null;render()}
    else if(dact==='fromprev'){DV.year-=1;const {soc,mem,kit}=dcfg(DV.year);DV.ny={soc,mem,kit};DV.sec='year';render();$('nyf').scrollIntoView()}
    else if(dact==='slabadd'||dact==='slabdel'){
      const {scope,i}=t.dataset,list=kitOf(scope);
      if(dact==='slabadd') list.push([0,0,0,1,1]); else list.splice(+i,1);
      await setKit(scope,list);render();
    }
    else if(dact==='remove'){
      if(t.textContent!=='Sure?'){t.textContent='Sure?';return}
      await saveParties([{...DV.edit,x:1}]);DV.edit=null;render();
    }
    else if(dact){
      if(t.dataset.sure!=='1'){t.dataset.sure='1';t.textContent='Tap again to confirm';return}
      t.disabled=true;
      const y=DV.year,c=dcfg(y);
      if(dact==='rates'){
        await saveParties(parties(y).filter(r=>r.t!=='other'&&num(r.due)>0).map(r=>({...r,due:num(r.t==='society'?c.soc:c.mem)})));
      }else{
        const left={s:num(c.rs),bg:num(c.rb),po:num(c.rp),bag:num(c.rg)};
        for(const r of parties(y))for(const k in left)left[k]-=num(r[k]);
        const out=[];
        for(const r of parties(y).filter(r=>r.t!=='other'&&num(r.due)>0&&!(num(r.s)+num(r.bg)+num(r.po)+num(r.bag)))){
          const want=autoKit(r.t,num(r.due),c);
          for(const k in want){want[k]=Math.max(0,Math.min(want[k],left[k]));left[k]-=want[k]}
          out.push({...r,...want});
        }
        await saveParties(out);toast(`Distributed to ${out.length}`);
      }
      render();
    }
  }catch(e){fail(e)}
});
async function newYear(){
  const y=DV.year,c=dcfg(y),n={soc:num(DV.ny.soc),mem:num(DV.ny.mem),kit:DV.ny.kit};
  if(parties(y+1).some(r=>r.t==='society'||r.t==='member')) return toast(`${y+1} already exists`);
  const due=r=>r.t==='society'?(!num(r.due)||num(r.due)===num(c.soc)?n.soc:num(r.due)):num(r.due)&&n.mem;
  await saveParties(rows_(y).filter(r=>r.t==='society'||r.t==='member').map(r=>({id:newId(),y:y+1,t:r.t,div:r.div,sub:r.sub,n:r.n,cad:r.cad,prev:r.id,arr:r.bal,due:due(r),s:0,bg:0,po:0,bag:0,rc:0,x:0})));
  const had=(cfg.diary||{})[y+1]||{},st=Object.fromEntries(['rs','rb','rp','rg','ps','pb'].map(k=>[k,num(had[k])]));
  await setCfg({diary:{...cfg.diary,[y+1]:{...c,...n,...st,desp:had.desp}}});
  DV.ny=null;DV.year=y+1;render();
}
document.addEventListener('change',ev=>{
  const id=ev.target.dataset.cad;
  if(id){DV.cads[id]=ev.target.value;$('savecads').hidden=false}
});
document.addEventListener('input',ev=>{if(ev.target.form?.id==='nyf')DV.ny[ev.target.name]=ev.target.value});
document.addEventListener('submit',async ev=>{
  if(ev.target.id==='nyf'){
    ev.preventDefault();
    const b=ev.target.querySelector('button.pri');b.disabled=true;
    try{await newYear()}catch(e){fail(e)}
    b.disabled=false;return;
  }
  if(ev.target.id!=='party') return;
  ev.preventDefault();
  const r={...DV.edit,id:DV.edit.id||newId(),x:0};
  r.t=$('f_t').value;r.n=$('f_n').value.trim();
  const off=$('f_off');
  if(off&&off.value!=='+') [r.div,r.sub]=off.value.split('|');
  else{r.div=$('f_div').value.trim();r.sub=$('f_sub').value.trim()}
  delete r.newOff;
  for(const k of ['arr','due','s','bg','po','bag','rc'])r[k]=num($('f_'+k).value);
  try{await saveParties([r]);DV.edit=null;toast('Saved');render()}catch(e){fail(e)}
});
document.addEventListener('submit',async ev=>{
  const id=ev.target.id;
  if(id!=='stockin'&&id!=='issue') return;
  ev.preventDefault();
  const pre=id==='stockin'?'in':'is',q={};
  for(const k of ['s','bg','po','bag']) q[k]=Math.max(0,Math.floor(num($(pre+'_'+k).value)));
  if(!(q.s+q.bg+q.po+q.bag)) return toast('Enter a quantity');
  const b=ev.target.querySelector('button.pri'),y=DV.year,c=dcfg(y);
  b.disabled=true;
  try{
    if(id==='stockin'){
      editPass='';
      await setCfg({diary:{...cfg.diary,[y]:{...c,rs:num(c.rs)+q.s,rb:num(c.rb)+q.bg,rp:num(c.rp)+q.po,rg:num(c.rg)+q.bag}}});
      toast('Stock added');
    }else{
      const t=$('is_t').value,n=$('is_n').value.trim(),R=parties(y);
      const short=[['s','rs','Small'],['bg','rb','Big'],['po','rp','Poster'],['bag','rg','Bag']].filter(([k,f])=>q[k]>num(c[f])-sum(R,k)).map(x=>x[2]);
      if(short.length&&!confirm(`Not enough stock of ${short.join(', ')}. Issue anyway?`)){b.disabled=false;return}
      await saveParties([{id:newId(),y,t,div:t==='sale'?'Sale':'Free',sub:n,n,arr:0,due:t==='sale'?num($('is_price').value):0,rc:t==='sale'?num($('is_rc').value):0,...q,x:0}]);
      toast('Issued');
    }
    b.blur();render();
  }catch(e){b.disabled=false;fail(e)}
});
document.addEventListener('change',async ev=>{
  const el=ev.target,{dv,dc,slab,col,scope,mk}=el.dataset,v=el.value;
  try{
    if(slab){const list=kitOf(scope);list[+slab][+col]=num(v);await setKit(scope,list);if(scope!=='ny'){clean(el);refresh()}}
    else if(mk){const list=[...dcfg(DV.year).mk];list[+mk]=num(v);await changeRule({mk:list});clean(el);refresh()}
    else if(dv){if(dv==='year')DV.ny=null;DV[dv]=dv==='year'?+v:v;render()}
    else if(dc==='soc'||dc==='mem'){await changeRule({[dc]:num(v)});clean(el);refresh()}
    else if(dc){editPass='';await setCfg({diary:{...cfg.diary,[DV.year]:{...dcfg(DV.year),[dc]:num(v)}}});clean(el);toast('Saved')}
  }catch(e){fail(e);if(dc||slab||mk)render()}
});
