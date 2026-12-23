const DV={year:+today.slice(0,4),tab:'abstract',div:'',q:'',edit:null};
let diary={};
VIEWS.diary='Diary';
const dcfg=y=>({rs:0,rb:0,rp:0,rg:0,ps:0,pb:0,cs:0,cb:0,share:0,soc:1500,mem:300,kit:'5000:9, 3000:7, 1500:4',...(cfg.diary||{})[y]});
const parties=y=>Object.values(diary).filter(r=>!r.x&&r.y===y);
const collected=()=>{const m={};for(const e of all())if(e.m&&e.s==='R')m[e.m]=(m[e.m]||0)+amt(e);return m};
const rows_=y=>{const got=collected();return parties(y).map(r=>{const rec=num(r.rc)+(got[r.id]||0),tot=num(r.arr)+num(r.due);return{...r,tot,rec,bal:tot-rec}})};
const sum=(a,k)=>a.reduce((s,r)=>s+num(r[k]),0);
const COLS_=['arr','due','tot','rec','bal','s','bg','po','bag'];
const HEAD_=['Arrears','Due this year','Total','Received','Balance','Small','Big','Poster','Bag'];

async function saveParties(list){
  const out=[];
  for(const r of list) out.push({id:r.id,data:key?await seal(r):JSON.stringify(r)});
  for(let i=0;i<out.length;i+=200) await api('diary',{rows:out.slice(i,i+200)});
  for(const r of list) diary[r.id]=r;
}
const smallFor=(due,kit)=>{for(const [a,q] of kit.split(',').map(x=>x.split(':').map(Number)).sort((a,b)=>b[0]-a[0]))if(due>=a)return q||0;return 0};

V.diary=function(){
  if(!canWrite) DV.tab='abstract';
  const y=DV.year,c=dcfg(y),R=rows_(y),dis=isAdmin?'':'disabled';
  const years=[...new Set([y,+today.slice(0,4),...Object.values(diary).map(r=>r.y)])].sort();
  const bar=`<div class="row"><label>Diary year<select data-dv="year">${years.map(v=>`<option ${v===y?'selected':''}>${v}</option>`).join('')}</select></label></div>
  ${canWrite?`<div class="seg">${[['abstract','Abstract'],['list','Societies & Members'],['setup','Stock & Rates']].map(([k,l])=>`<button data-tab="${k}" class="${DV.tab===k?'on':''}">${l}</button>`).join('')}</div>`:''}`;
  const stock=[['Small','rs','s'],['Big','rb','bg'],['Poster','rp','po'],['Bag','rg','bag']].map(([n,a,b])=>[n,num(c[a]),sum(R,b),num(c[a])-sum(R,b)]);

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
    return bar+`<div class="two"><div class="card"><h3>Stock</h3>${table(['Item','From State','Issued','Balance'],stock.map(s=>[s[0],s[1],s[2],`<span class="${s[3]<0?'out':''}">${s[3]}</span>`]),[1,2,3])}</div>
    <div class="card"><h3>State payment</h3>${table(['','₹'],[['Cost (small, big, APJAC share)',fmt(cost)],['Paid (from cash book)',fmt(paid)],row(['Balance',fmt(cost-paid)],'t')],[1])}</div></div>
    <div class="row"><button data-act="xlsx">Download Excel</button><button data-act="pdf">Download PDF</button></div><div class="card">${table(['Division','Office / Sub-division',...HEAD_],lines.map(l=>row([esc(l[0]),esc(l[1]),...l.slice(2,11).map(fmt)],l[11]?'t':'')),[2,3,4,5,6,7,8,9,10])}</div>`;
  }

  if(DV.tab==='list'){
    const e=DV.edit;
    if(e){
      const f=(k,l,t='number')=>`<label>${l}<input id="f_${k}" type="${t}" value="${esc(e[k]??'')}" ${k==='n'||k==='div'||k==='sub'?'required':''}></label>`;
      return bar+`<form class="card" id="party" style="max-width:560px;margin:auto"><h3>${e.id?'Edit':'New society / member'}</h3><label>Type<select id="f_t">${['society','member','other'].map(t=>`<option ${e.t===t?'selected':''}>${t}</option>`).join('')}</select></label>
      ${f('n','Name','text')}${f('div','Division','text')}${f('sub','Office / Sub-division','text')}<div class="grid">${f('arr','Arrears ₹')}${f('due','This year due ₹')}${f('s','Small')}${f('bg','Big')}${f('po','Poster')}${f('bag','Bag')}${f('rc','Received before app ₹')}</div><br>
      <div class="row"><button class="pri">Save</button><button type="button" data-dact="close">Cancel</button>${e.id?'<button type="button" data-dact="remove">Delete</button>':''}</div></form>`;
    }
    const divs=[...new Set(R.map(r=>r.div))].sort();
    const L=R.filter(r=>(!DV.div||r.div===DV.div)&&r.n.toLowerCase().includes(DV.q.toLowerCase()));
    sheet=[[`Diary ${y} Distribution ${DV.div}`],['Sl.','Name','Division','Office / Sub-division',...HEAD_,'Signature of Receiver'],...L.map((r,i)=>[i+1,r.n,r.div,r.sub,...COLS_.map(f=>num(r[f])),'']),['','TOTAL','','',...COLS_.map(f=>sum(L,f))]];
    return bar+`<div class="row"><label>Division<select data-dv="div"><option value="">All</option>${divs.map(d=>`<option ${d===DV.div?'selected':''}>${esc(d)}</option>`).join('')}</select></label><label>Search<input data-dv="q" value="${esc(DV.q)}"></label>${canWrite?'<button data-dact="new">+ Add</button>':''}<button data-act="xlsx">Download Excel</button><button data-act="pdf">Download PDF</button></div>
    <p>Due <b>₹${fmt(sum(L,'tot'))}</b> · Received <b class="in">₹${fmt(sum(L,'rec'))}</b> · Balance <b class="out">₹${fmt(sum(L,'bal'))}</b></p>
    <div class="card">${table(['Name','Due','Received','Balance','S/B/P/Bag',''],L.map(r=>[`${esc(r.n)}<div class="mu">${esc(r.sub)}</div>`,fmt(r.tot),fmt(r.rec),fmt(r.bal),`${num(r.s)}/${num(r.bg)}/${num(r.po)}/${num(r.bag)}`,canWrite?`<button data-collect="${esc(r.id)}">Collect</button> <button data-party="${esc(r.id)}">✎</button>`:'']),[1,2,3])}</div>`;
  }

  const inp=(k,l,t='number')=>`<label>${l}<input type="${t}" data-dc="${k}" value="${esc(c[k])}" ${dis}></label>`;
  return bar+`<div class="card"><h3>${y}: received from State</h3><div class="grid">${inp('rs','Small diaries')}${inp('rb','Big diaries')}${inp('ps','Small billed by State')}${inp('pb','Big billed by State')}${inp('rp','Posters')}${inp('rg','Bags')}${inp('cs','Cost per small ₹')}${inp('cb','Cost per big ₹')}${inp('share','APJAC / other share ₹')}</div></div>
  <div class="card"><h3>Yearly collection and distribution rule</h3><div class="grid">${inp('soc','Society due per year ₹')}${inp('mem','Member due per year ₹')}${inp('kit','Small diaries by society due (due:count)','text')}</div>
  ${isAdmin?`<p class="row"><button data-dact="newyear">Create ${y+1} list from ${y}</button><button data-dact="rates">Apply dues to all in ${y}</button><button data-dact="dist">Distribute to those with nothing issued</button></p><p class="mu">New year carries each balance forward as arrears. Distribution: society = small by rule + 1 poster + 1 bag; member = 1 big + 1 poster + 1 bag; it stops when stock runs out.</p>`:''}</div>${isAdmin&&DV.ny?`
  <form class="card" id="nyf"><h3>Rule for ${y+1}</h3><div class="grid">${[['soc','Society due per year ₹','number'],['mem','Member due per year ₹','number'],['kit','Small diaries by society due (due:count)','text']].map(([k,l,t])=>`<label>${l}<input name="${k}" type="${t}" value="${esc(DV.ny[k])}" required></label>`).join('')}</div>
  <p class="row"><button class="pri">Create ${y+1} list</button><button type="button" data-dact="nycancel">Cancel</button></p></form>`:''}`;
};

document.addEventListener('click',async ev=>{
  const t=ev.target.closest('button');if(!t) return;
  const {tab,dact,party,collect}=t.dataset;
  try{
    if(tab){DV.tab=tab;DV.edit=DV.ny=null;render()}
    else if(party){DV.edit={...diary[party]};render()}
    else if(collect){
      const r=rows_(DV.year).find(r=>r.id===collect);
      ui.edit=null;ui.kind='R';ui.bulk=false;ui.draft={h:'diary',m:r.id,p:r.n,a:r.bal>0?r.bal:''};location.hash='add';
    }
    else if(dact==='new'){DV.edit={t:'society',div:DV.div,y:DV.year,due:dcfg(DV.year).soc};render()}
    else if(dact==='close'){DV.edit=null;render()}
    else if(dact==='newyear'){
      if(parties(DV.year+1).length) return toast(`${DV.year+1} already exists`);
      const {soc,mem,kit}=dcfg(DV.year);DV.ny={soc,mem,kit};render();$('nyf').scrollIntoView();
    }
    else if(dact==='nycancel'){DV.ny=null;render()}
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
          const want=r.t==='society'?{s:smallFor(num(r.due),String(c.kit)),po:1,bag:1}:{bg:1,po:1,bag:1};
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
  if(parties(y+1).length) return toast(`${y+1} already exists`);
  const due=r=>r.t==='society'?(!num(r.due)||num(r.due)===num(c.soc)?n.soc:num(r.due)):num(r.due)&&n.mem;
  await saveParties(rows_(y).filter(r=>r.t!=='other').map(r=>({id:newId(),y:y+1,t:r.t,div:r.div,sub:r.sub,n:r.n,arr:r.bal,due:due(r),s:0,bg:0,po:0,bag:0,rc:0,x:0})));
  await setCfg({diary:{...cfg.diary,[y+1]:{...c,...n,rs:0,rb:0,rp:0,rg:0,ps:0,pb:0}}});
  DV.ny=null;DV.year=y+1;render();
}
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
  for(const k of ['t','n','div','sub'])r[k]=$('f_'+k).value.trim();
  for(const k of ['arr','due','s','bg','po','bag','rc'])r[k]=num($('f_'+k).value);
  try{await saveParties([r]);DV.edit=null;toast('Saved');render()}catch(e){fail(e)}
});
document.addEventListener('change',async ev=>{
  const {dv,dc}=ev.target.dataset,v=ev.target.value;
  try{
    if(dv){if(dv==='year')DV.ny=null;DV[dv]=dv==='year'?+v:v;render()}
    else if(dc){await setCfg({diary:{...cfg.diary,[DV.year]:{...dcfg(DV.year),[dc]:dc==='kit'?v:num(v)}}});toast('Saved')}
  }catch(e){fail(e)}
});
