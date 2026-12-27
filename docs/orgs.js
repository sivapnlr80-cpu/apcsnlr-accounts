// Fixed offices, divisions and PACS names, and the diaries that follow from a due amount.
const OFFICES=[['Nellore','District Coop. Office, Nellore'],['Nellore','District Coop. Audit Office, Nellore'],['Nellore','Divisional Coop. Officer, Nellore'],['Kavali','Divisional Coop. Officer, Kavali'],['Kandukur','Divisional Coop. Officer, Kandukur']];
const DIVS={Nellore:['Nellore','Rapur','Atmakur','Other Societies'],Kandukur:['Kandukur','Other Societies'],Kavali:['Kavali','Kovur','Udayagiri','Other Societies']};
// From the district's "List of PACS"; offered as name suggestions.
const PACS={
Nellore:'CHINTHA REDDY PALEM,KALIVELA PALEM,KODURUPADU,MADARAJA GUDURU,PEDA CHERUKURU,GUNDLA PALEM,INDUKURU PETA COOP. AGRL. CREDIT SOCIETY,NIDIMUSALI,MANUBOLU,MAMIDIPUDI,KRISHNA PATNAM,PEDURU,THOTA PALLI GUDURU,CHOWTA PALEM,GUDUR NO.24,CHILLAKUR,BUDANAM,THIPPAGUNTAPALEM,THINNELAPUDI,UNUGUNTAPALEM,SIDDAVARAM,KOTHAPALEM,CHITTEDU',
Atmakur:'ATMAKURU SFSCS,BATTEPADU,YENNAWADA,RAJAVOLU,ANANTHA SAGARAM',
Rapur:'RAPUR,CHEJARLA,KALUVOYA,PODALAKURU,SYDAPURAM',
Kavali:'KAVALI,MADDURUPADU,MUSUNURU,SARVAYA PALEM,ALLURU WEST,SNVR PACS (ALLUR),INDUPURU,PURINI,NAGULAVARAM,JALADANKI,KALIGIRI,SIDDANA KONDURU,KUDUMULADINNEPADU,GARIMENAPENTA,GUDAVALLURU,DAGADARTHI,PEDA PUTHEDU',
Udayagiri:'KOTTALA PALLI,KAMMMAVARI PALEM,NANDIPADU,BUDAWADA,BHEEMAVARAM,MARAMREDDY PALLI,VARIKUNTAPADU,VINJAMURU',
Kovur:'PADUGUPADU,BUCHIREDDYPALEM COOP. AGRL. CREDIT SOCIETY,VAVVERU COOP. RURAL CREDIT SOCIETY,DAMARAMADUGU,GANDAVARAM,GUNDALAMMA PALEM,TALAMANCHI,YALLAYA PALEM,SANGAM,DUVVURU,VIDAVALURU,PARLAPALLI,SVD VARINI,MUDIVARTHI'};
const pacsNames=sub=>(PACS[sub]||'').split(',').filter(Boolean).map(n=>/SOCIETY|SFSCS|PACS/.test(n)?n:n+' PACS');
const officeName=s=>/^District Coop\. Audit Offic/i.test(s)?OFFICES[1][1]:/^District Coop\. Offic/i.test(s)?OFFICES[0][1]:s;
const rank=(list,v)=>{const i=list.indexOf(v);return i<0?list.length:i};
// Same order everywhere: offices as listed above, then divisions and sub-divisions.
const orgOrder=(a,b)=>a.t==='member'&&b.t==='member'?rank(OFFICES.map(o=>o[1]),a.sub)-rank(OFFICES.map(o=>o[1]),b.sub)
  :a.t==='society'&&b.t==='society'?rank(Object.keys(DIVS),a.div)-rank(Object.keys(DIVS),b.div)||rank(DIVS[a.div]||[],a.sub)-rank(DIVS[a.div]||[],b.sub):0;
// Societies follow the due-wise table; a member with a due gets the year's member rule.
// Nothing is filled in for an item until stock of it has been added for that year.
const ruleKit=(t,due,c)=>{const none={s:0,bg:0,po:0,bag:0};if(!(due>0))return none;if(t==='member'){const [s,bg,po,bag]=c.mk;return{s,bg,po,bag}}return slabs(c.kit).some(x=>due>=x[0])?kitFor(due,c.kit):none};
const autoKit=(t,due,c)=>{const k=ruleKit(t,due,c),have={s:c.rs,bg:c.rb,po:c.rp,bag:c.rg};return Object.fromEntries(Object.entries(k).map(([f,v])=>[f,num(have[f])>0?v:0]))};

// A society or member with a due but nothing entered gets the diaries the rule gives for that due.
const filled=r=>(r.t==='society'||r.t==='member')&&num(r.due)>0&&!(num(r.s)+num(r.bg)+num(r.po)+num(r.bag))?{...r,...autoKit(r.t,num(r.due),dcfg(r.y))}:r;

// Add / edit form: pick the office, or the division and sub-division, from the fixed lists.
function orgFields(e,R){
  const opt=(list,sel)=>list.map(v=>`<option ${v===sel?'selected':''}>${esc(v)}</option>`).join('');
  const text=(k,l,listId,values=[])=>`<label>${l}<input id="f_${k}" value="${esc(e[k]??'')}" ${listId?`list="${listId}"`:''} required></label>${listId?`<datalist id="${listId}">${values.map(v=>`<option value="${esc(v)}">`).join('')}</datalist>`:''}`;
  if(e.t==='society'){
    const div=DIVS[e.div]?e.div:(e.div=Object.keys(DIVS)[0]),subs=[...new Set([...DIVS[div],...R.filter(r=>r.t==='society'&&r.div===div).map(r=>r.sub)])];
    if(!subs.includes(e.sub)) e.sub=subs[0];
    const key=n=>n.toUpperCase().replace(/PACS|[^A-Z]/g,''),have=new Set(R.filter(r=>r.t==='society').map(r=>key(r.n)));
    return `<label>Division<select id="f_div">${opt(Object.keys(DIVS),div)}</select></label><label>Sub-Division<select id="f_sub">${opt(subs,e.sub)}</select></label>${text('n','Name of the Society','l_pacs',pacsNames(e.sub).filter(n=>!have.has(key(n))))}`;
  }
  if(e.t==='member'){
    const all_=[...new Map([...OFFICES,...R.filter(r=>r.t==='member').map(r=>[r.div,r.sub])].map(o=>[o[1],o])).values()];
    const known=all_.some(o=>o[1]===e.sub);
    if(!e.newOff&&!known){e.div=all_[0][0];e.sub=all_[0][1]}
    return `<label>Name of the Office<select id="f_off">${all_.map(o=>`<option value="${esc(o.join('|'))}" ${!e.newOff&&o[1]===e.sub?'selected':''}>${esc(o[1])}</option>`).join('')}<option value="+" ${e.newOff?'selected':''}>+ New office…</option></select></label>${e.newOff?text('div','Division','l_div',Object.keys(DIVS))+text('sub','Office name'):''}${text('n','Name of the Member')}`;
  }
  return text('div','Division')+text('sub','Group')+text('n','Name');
}
document.addEventListener('input',ev=>{if(ev.target.form?.id==='party'&&ev.target.id.startsWith('f_'))DV.edit[ev.target.id.slice(2)]=ev.target.value});
document.addEventListener('change',ev=>{
  const el=ev.target;
  if(el.form?.id!=='party') return;
  const k=el.id.slice(2),e=DV.edit;
  if(k==='off'){if(el.value==='+'){e.newOff=1;e.div=e.sub=''}else{e.newOff=0;[e.div,e.sub]=el.value.split('|')}}
  else e[k]=el.value;
  if(k==='due'||k==='t'){
    Object.assign(e,autoKit(e.t,num(e.due),dcfg(DV.year)));
    for(const f of ['s','bg','po','bag']) $('f_'+f).value=e[f];
  }
  if(['off','t','div','sub'].includes(k)){el.blur();render()}
});
// Due typed in the list: fill the diaries that go with it and save.
document.addEventListener('change',async ev=>{
  const id=ev.target.dataset.due;
  if(!id||!diary[id]) return;
  const old=diary[id],due=Math.max(0,num(ev.target.value)),cur=parties(DV.year).find(r=>r.id===id);
  const r={...old,due,...autoKit(old.t,due,dcfg(DV.year)),sub:cur.sub};
  const show=x=>{for(const f of ['s','bg','po','bag']){const i=document.querySelector(`[data-qty="${CSS.escape(id)}"][data-k="${f}"]`);if(i){i.value=num(x[f]);clean(i)}}if($('stockstrip'))$('stockstrip').innerHTML=stockStrip(DV.year)};
  const box=ev.target;
  diary[id]=r;show(r);
  try{
    await saveParties([r]);
    clean(box);
    const short=stockLeft(r.y,rows_(r.y)).filter(x=>x[2]<0).map(x=>x[0]);
    toast(short.length?`Saved. Stock is short: ${short.join(', ')}`:'Saved');
    refresh();
  }catch(e){diary[id]=old;ev.target.value=num(old.due);show(old);fail(e)}
});
