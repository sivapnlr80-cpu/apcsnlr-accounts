// Diary distribution register, laid out like the association's yearly Excel file.
const REG={part:'abstract',desp:{}};
// Despatch counts typed in the Abstract: {office or division: [small, big + bag]}, saved with the year.
const despSaved=y=>dcfg(y).desp;
const despNow=y=>REG.desp[y]||despSaved(y)||{};
const despTotal=(y,i,names)=>names.reduce((s,n)=>s+num((despNow(y)[n]||[])[i]),0);
const dash=v=>num(v)?fmt(v):'-';
const group=(list,key)=>list.reduce((m,r)=>((m[key(r)]=m[key(r)]||[]).push(r),m),{});
const isStaff=r=>r.t==='member',isSoc=r=>r.t==='society',isExtra=r=>!isStaff(r)&&!isSoc(r);
const cells=(tag,list)=>list.map(c=>`<${tag}${typeof c==='object'?` ${c.a}>${c.v}`:`>${c}`}</${tag}>`).join('');
const tr=(list,cls='')=>`<tr class="${cls}">${cells('td',list)}</tr>`;
const wide=(n,text,cls)=>`<tr class="${cls}"><td colspan="${n}">${text}</td></tr>`;
const th=(text,attr='')=>({v:text,a:attr});
const grid=(widths,head,body)=>`<table class="reg"><colgroup>${widths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup><thead>${head.map(r=>`<tr>${cells('th',r)}</tr>`).join('')}</thead><tbody>${body}</tbody></table>`;
const money3=a=>[sum(a,'arr'),sum(a,'due'),sum(a,'tot')].map(fmt);
const counts=a=>['s','bg','po','bag'].map(f=>dash(sum(a,f)));

function abstractLines(R){
  const offices=Object.entries(group(R.filter(isStaff),r=>r.sub));
  const socs=Object.entries(group(R.filter(isSoc),r=>r.div)).map(([d,a])=>[`Societies in ${d} Division`,a]);
  const extra=Object.entries(group(R.filter(isExtra),r=>r.t==='sale'||r.t==='free'?'Sale & Free':r.sub));
  return [...offices,...socs,...extra];
}
// Saved despatch totals [small, big], or null when none are saved. Each big goes with its bag, so "Big + Bag" counts bigs.
const despatched=(y,R)=>despSaved(y)?[0,1].map(i=>abstractLines(R).reduce((s,[n])=>s+num((despSaved(y)[n]||[])[i]),0)):null;
function abstractPart(y,R,c,edit){
  const lines=abstractLines(R);
  const desp=despNow(y),names=lines.map(l=>l[0]),show=v=>num(v)?fmt(v):'';
  const box=(name,i)=>edit?`<input type="number" min="0" step="1" data-dl="${esc(name)}" data-di="${i}" value="${num((desp[name]||[])[i])||''}" aria-label="${i?'Big + Bag':'Small'} despatched, ${esc(name)}">`:show((desp[name]||[])[i]);
  const totals=[0,1].map(i=>({v:show(despTotal(y,i,names)),a:`id="desp${i}"`}));
  const row_=(n,name,a,d,cls)=>tr([n,esc(name),...money3(a),...counts(a),...d,fmt(sum(a,'rec')),fmt(sum(a,'bal'))],cls);
  const have=[c.rs,c.rb,c.rp,c.rg].map(num),used=['s','bg','po','bag'].map(f=>sum(R,f)),sent=[0,1].map(i=>despTotal(y,i,names));
  const small=num(c.ps||c.rs),big=num(c.pb||c.rb),cs=num(c.cs),cb=num(c.cb),share=num(c.share),cost=small*cs+big*cb+share;
  const paid=all().filter(e=>e.h==='diary_dues'&&e.d.startsWith(y+'-')),paidSum=paid.reduce((s,e)=>s+(e.s==='P'?1:-1)*amt(e),0);
  const sumLine=(a,b,cls='')=>tr([a,{v:fmt(b),a:'class="n"'}],cls);
  return `<h3>A B S T R A C T</h3>`+grid([5,23,9,9,9,6,5,6,5,5,6,8,8],
    [[th('Sl. No.','rowspan="2"'),th('Name of the Office','rowspan="2"'),th(`Arrears upto ${y-1} Rs.`,'rowspan="2"'),th(`Diary due in ${y} Rs.`,'rowspan="2"'),th('Total amount due Rs.','rowspan="2"'),th('No. of Diaries issued','colspan="4"'),th('No. of Diaries despatched','colspan="2"'),th('Amount received Rs.','rowspan="2"'),th('Balance Rs.','rowspan="2"')],
     ['Small','Big','Poster','Bag','Small','Big + Bag']],
    lines.map(([n,a],i)=>row_(i+1,n,a,[box(n,0),box(n,1)])).join('')+row_('','TOTAL :-',R,totals,'b')
    +tr([th('DIARIES RECEIVED :-','colspan="5"'),...have.map(dash),'','','',''],'b')
    +tr([th('BALANCE AVAILABLE :-','colspan="5"'),...have.map((v,i)=>fmt(v-used[i])),'','','',''],'b')
    +(edit||despSaved(y)?tr([th('DIARIES DESPATCHED :-','colspan="5"'),...[0,1].map(i=>({v:dash(sent[i]),a:`id="sent${i}"`})),'','','','','',''],'b')
    +tr([th('BALANCE AFTER DESPATCH :-','colspan="5"'),...[0,1].map(i=>({v:fmt(have[i]-sent[i]),a:`id="left${i}"`})),'','','','','',''],'b'):''))
  +`<table class="reg cost"><tbody>${sumLine(`Small ${fmt(small)} @ Rs.${fmt(cs)}`,small*cs)}${sumLine(`Big ${fmt(big)} @ Rs.${fmt(cb)}`,big*cb)}${sumLine('APJAC / other share',share)}${sumLine('TOTAL :-',cost,'b')}${paid.map(e=>sumLine('Paid '+dmy(e.d),(e.s==='P'?1:-1)*amt(e))).join('')}${sumLine('Balance',cost-paidSum,'b')}</tbody></table>`+signs();
}
// Rows are cut into sheets here, so the screen and the PDF have the same pages. Names sit in the table head of every sheet.
const PER_PAGE=14,SALE_ROWS=28;
const sheets=(a,size=PER_PAGE)=>Array.from({length:Math.ceil(a.length/size)},(_,i)=>a.slice(i*size,(i+1)*size));
const nameRow=(n,text)=>[th(text,`colspan="${n}" class="nm"`)];
// Each sub-division starts on its own page; the division's grand total stands on the last one.
function divisionPart(y,div,list){
  const subs=Object.entries(group(list,r=>r.sub));
  return subs.flatMap(([sub,a],n)=>sheets(a).map((part,k,all_)=>grid([4,23,8,8,8,4.5,4,5,4,23.5,8],
    [nameRow(11,`Name of the Division :- ${esc(div.toUpperCase())}`),nameRow(11,`Name of the Sub-Division :- ${esc(sub.toUpperCase())}`),
     [th('Sl. No.','rowspan="2"'),th('Name of the Society','rowspan="2"'),th(`Arrears upto ${y-1} Rs.`,'rowspan="2"'),th(`Diary due in ${y} Rs.`,'rowspan="2"'),th('Total amount due Rs.','rowspan="2"'),th('No. of Diaries issued','colspan="4"'),th('Signature of the Receiver','rowspan="2"'),th('Amount received Rs.','rowspan="2"')],['Small','Big','Poster','Bag']],
    part.map((r,i)=>tr([k*PER_PAGE+i+1,esc(r.n),fmt(r.arr),fmt(r.due),fmt(r.tot),...counts([r]),'',r.rec?fmt(r.rec):''],'sg')).join('')
      +(k===all_.length-1?tr(['','Sub-Total :-',...money3(a),...counts(a),'',fmt(sum(a,'rec'))],'b')
        +(n===subs.length-1?tr(['','Grand Total :-',...money3(list),...counts(list),'',fmt(sum(list,'rec'))],'b'):''):''))));
}
function officePart(y,office,a){
  return sheets(byCadre(a)).map((part,k,all_)=>grid([4,23,8,8,8,6,5.5,5.5,23,9],
    [nameRow(10,`Name of the Office :- ${esc(office)}`),[th('Sl. No.','rowspan="2"'),th('Name of the Member','rowspan="2"'),th('Amount subscription due (Rs.)','colspan="3"'),th('No. of Diaries','rowspan="2"'),th('No. of Poster','rowspan="2"'),th('No. of Bags','rowspan="2"'),th('Signature of the Receiver','rowspan="2"'),th('Amount received Rs.','rowspan="2"')],['Upto '+(y-1),y,'Total']],
    part.map((r,i)=>tr([k*PER_PAGE+i+1,esc(r.n)+(r.cad?`<br><small>${esc(r.cad)}</small>`:''),dash(r.arr),dash(r.due),dash(r.tot),dash(num(r.s)+num(r.bg)),dash(r.po),dash(r.bag),'',r.rec?fmt(r.rec):''],'sg')).join('')
    +(k===all_.length-1?tr(['','Sub-Total :-',...money3(a),dash(sum(a,'s')+sum(a,'bg')),dash(sum(a,'po')),dash(sum(a,'bag')),'',fmt(sum(a,'rec'))],'b'):'')));
}
function salePart(y,list){
  return sheets(list,SALE_ROWS).map((part,k,all_)=>grid([6,34,9,7,7,7,10,10,10],
    [nameRow(9,'SALABLE &amp; OTHER FREE DISTRIBUTION'),[th('Sl. No.','rowspan="2"'),th('Name of the Person','rowspan="2"'),th('Sale / Free','rowspan="2"'),th('No. of Diaries issued','colspan="3"'),th('Diary Price Rs.','rowspan="2"'),th('Amount received Rs.','rowspan="2"'),th('Balance Rs.','rowspan="2"')],['Small','Big','Bag']],
    part.map((r,i)=>tr([k*SALE_ROWS+i+1,esc(r.n),r.t==='sale'?'Sale':r.t==='free'?'Free':esc(r.sub),dash(r.s),dash(r.bg),dash(r.bag),fmt(r.tot),fmt(r.rec),fmt(r.bal)])).join('')
    +(k===all_.length-1?tr(['','TOTAL :-','',dash(sum(list,'s')),dash(sum(list,'bg')),dash(sum(list,'bag')),fmt(sum(list,'tot')),fmt(sum(list,'rec')),fmt(sum(list,'bal'))],'b'):'')));
}
// [key, menu label, pages]
function registerParts(y,edit){
  const R=rows_(y),extra=R.filter(isExtra),offices=Object.entries(group(R.filter(isStaff),r=>r.sub));
  return [['abstract','Abstract',[abstractPart(y,R,dcfg(y),edit)]],
    ...Object.entries(group(R.filter(isSoc),r=>r.div)).map(([d,a])=>['div:'+d,d+' Division societies',divisionPart(y,d,a)]),
    ...(offices.length?[['off','Offices & members',offices.flatMap(([o,a])=>officePart(y,o,a))]]:[]),
    ...(extra.length?[['sale','Sale & Free',salePart(y,extra)]]:[])];
}
function registerPages(y,edit){
  const parts=registerParts(y,edit);
  if(!parts.some(p=>p[0]===REG.part)) REG.part='all';
  return {parts,wish:`<h4 class="wish">WISH YOU A HAPPY NEW YEAR - ${y}</h4>`,pages:parts.filter(p=>REG.part==='all'||p[0]===REG.part).flatMap(p=>p[2])};
}
// Download is offered only for saved despatch figures.
const despReady=y=>!!despSaved(y)&&!REG.desp[y];
function despBar(y){
  if(!isAdmin) return `<span>${despReady(y)?'Despatch figures are saved':'Download opens after the admin saves the despatch figures'}</span>`;
  const dirty=!!REG.desp[y];
  return `<span>${dirty?'<b>Despatch entry not saved</b>':despSaved(y)?'Despatch saved':'Enter despatched diaries and Save to download'}</span><button type="button" data-desp="clear" ${dirty?'':'disabled'}>Clear</button><button type="button" class="pri" data-desp="save" ${despReady(y)?'disabled':''}>Save</button>`;
}
function registerView(y){
  if(!parties(y).length) return `<div class="card">No list for ${y} yet. Create it in Stock &amp; Rates.</div>`;
  const {parts,wish,pages}=registerPages(y,isAdmin&&!isLocked(y));
  return `<div class="row"><label>Show<select data-regpart><option value="all">Full book</option>${parts.map(p=>`<option value="${esc(p[0])}" ${p[0]===REG.part?'selected':''}>${esc(p[1])}</option>`).join('')}</select></label><button type="button" class="pri" data-reg="pdf" id="regpdf" ${despReady(y)||isLocked(y)?'':'hidden'}>Download PDF</button></div>${pages.map(p=>`<div class="card scroll regview">${wish}${p}</div>`).join('')}${canWrite&&!isLocked(y)?`<div class="savebar" id="despbar">${despBar(y)}</div>`:''}`;
}
document.addEventListener('change',ev=>{if(ev.target.matches('[data-regpart]')){REG.part=ev.target.value;ev.target.blur();render()}});
document.addEventListener('click',ev=>{
  if(!ev.target.closest('[data-reg]')) return;
  const head=document.querySelector('header').outerHTML;
  const {wish,pages}=registerPages(DV.year);
  // The letterhead sits in a table head so the browser repeats it on every printed page.
  printHtml(pages.map(p=>`<section class="page"><table class="pg"><thead><tr><td>${head}${wish}</td></tr></thead><tbody><tr><td>${p}</td></tr></tbody></table></section>`).join(''),`APCSNLR_diary_${DV.year}`,'@page{size:A4 portrait;margin:8mm}body>header{display:none!important}');
});

// Societies & Members: the register layout on screen, with distribution, edit and delete in place.
const stockLeft=(y,R)=>{const c=dcfg(y);return [['Small','rs','s'],['Big','rb','bg'],['Poster','rp','po'],['Bag','rg','bag']].map(([n,a,b])=>[n,num(c[a]),num(c[a])-sum(R,b)])};
const stockStrip=y=>`<b>${y} stock left</b>${stockLeft(y,rows_(y)).map(([n,have,left])=>`<span>${n} <b class="${left<0?'out':''}">${fmt(left)}</b><small> / ${fmt(have)}</small></span>`).join('')}`;
function listView(y,L){
  const qty=r=>['s','bg','po','bag'].map((k,i)=>canWrite?`<input type="number" min="0" step="1" data-qty="${esc(r.id)}" data-k="${k}" value="${num(r[k])}" aria-label="${['Small','Big','Poster','Bag'][i]} for ${esc(r.n)}">`:dash(r[k]));
  const act=r=>canWrite?`<button type="button" data-collect="${esc(r.id)}">Collect</button> <button type="button" data-party="${esc(r.id)}" aria-label="Edit">✎</button> <button type="button" data-delstaff="${esc(r.id)}" class="danger" aria-label="Delete">✕</button>`:'';
  const total=(label,a,cls='b')=>tr(['',label,...money3(a),...counts(a),fmt(sum(a,'rec')),fmt(sum(a,'bal')),''],cls);
  const line=(r,i)=>tr([i+1,esc(r.n)+(r.cad?`<br><small>${esc(r.cad)}</small>`:''),fmt(r.arr),canWrite&&!isExtra(r)?`<input type="number" min="0" step="100" data-due="${esc(r.id)}" value="${num(r.due)}" aria-label="Diary due for ${esc(r.n)}">`:fmt(r.due),fmt(r.tot),...qty(r),fmt(r.rec),fmt(r.bal),{v:act(r),a:'class="act"'}]);
  const head=name=>[[th('Sl. No.','rowspan="2"'),th(name,'rowspan="2"'),th(`Arrears upto ${y-1} Rs.`,'rowspan="2"'),th(`Diary due in ${y} Rs.`,'rowspan="2"'),th('Total amount due Rs.','rowspan="2"'),th('No. of Diaries issued','colspan="4"'),th('Amount received Rs.','rowspan="2"'),th('Balance Rs.','rowspan="2"'),th('','rowspan="2"')],['Small','Big','Poster','Bag']];
  const box=(title,name,body)=>`<div class="card scroll list"><h3>${title}</h3><table class="reg"><thead>${head(name).map(h=>`<tr>${cells('th',h)}</tr>`).join('')}</thead><tbody>${body}</tbody></table></div>`;
  const socs=Object.entries(group(L.filter(isSoc),r=>r.div)).map(([d,a])=>box(`Name of the Division :- ${esc(d.toUpperCase())}`,'Name of the Society',
    Object.entries(group(a,r=>r.sub)).map(([s,b])=>wide(12,`Name of the Sub-Division:- ${esc(s.toUpperCase())}`,'h')+b.map(line).join('')+total('Sub-Total :-',b)).join('')+total('Grand Total :-',a)));
  const offices=Object.entries(group(L.filter(isStaff),r=>r.sub)).map(([o,a])=>box(`Name of the Office :- ${esc(o)}`,'Name of the Member',byCadre(a).map(line).join('')+total('Sub-Total :-',a)));
  const extra=L.filter(isExtra);
  return `<div class="stockbar" id="stockstrip">${stockStrip(y)}</div>${socs.join('')}${offices.join('')}${extra.length?box('Sale, Free &amp; Others','Name',extra.map(line).join('')+total('TOTAL :-',extra)):''}${L.length?'':'<div class="card">Nothing to show.</div>'}${canWrite?`<div class="savebar" id="savebar">${saveBar()}</div>`:''}`;
}
// Edits in the list are shown at once and kept as drafts until Save; Clear drops them.
const saveBar=()=>{const n=Object.keys(drafts).length;return `<span>${n?`<b>${n}</b> row${n>1?'s':''} changed, not saved`:'No unsaved changes'}</span><button type="button" data-draft="clear" ${n?'':'disabled'}>Clear</button><button type="button" class="pri" data-draft="save" ${n?'':'disabled'}>Save</button>`};
// Updates the figures where they are, so the cursor and the buttons stay put.
function repaint(){
  const L=listRows(rows_(DV.year)),tmp=document.createElement('div');tmp.innerHTML=listView(DV.year,L);
  const now=$('main').querySelectorAll('.list td'),next=tmp.querySelectorAll('.list td');
  if(now.length!==next.length) return render();
  next.forEach((td,i)=>{
    const a=now[i].querySelector('input'),b=td.querySelector('input');
    if(a&&b){if(a.value!==b.getAttribute('value'))a.value=b.getAttribute('value')}
    else if(!td.classList.contains('act')&&now[i].innerHTML!==td.innerHTML) now[i].innerHTML=td.innerHTML;
  });
  $('stockstrip').innerHTML=stockStrip(DV.year);$('listsum').innerHTML=listSum(L);$('savebar').innerHTML=saveBar();
}
document.addEventListener('change',ev=>{
  const {qty,k,due}=ev.target.dataset,id=qty||due;
  if(!id||!diary[id]) return;
  const old=filled(diary[id]),base=filled(drafts[id]||diary[id]),v=Math.max(0,Math.floor(num(ev.target.value)));
  const r=due?{...base,due:v,...autoKit(base.t,v,dcfg(DV.year))}:{...base,[k]:v};
  if(['due','s','bg','po','bag'].every(f=>num(r[f])===num(old[f]))) delete drafts[id]; else drafts[id]=r;
  ev.target.value=v;repaint();
});
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('button[data-draft]');if(!b) return;
  if(b.dataset.draft==='clear'){drafts={};render();return toast('Changes cleared')}
  b.disabled=true;
  try{
    await saveParties(Object.values(drafts));
    const short=stockLeft(DV.year,rows_(DV.year)).filter(x=>x[2]<0).map(x=>x[0]);
    render();toast(short.length?`Saved. Stock is short: ${short.join(', ')}`:'Saved');
  }catch(e){b.disabled=false;fail(e)}
});

document.addEventListener('change',ev=>{
  const {dl,di}=ev.target.dataset;if(dl===undefined) return;
  const y=DV.year,all_={...despNow(y)},pair=[...(all_[dl]||[0,0])],v=Math.max(0,Math.floor(num(ev.target.value)));
  pair[+di]=v;all_[dl]=pair;ev.target.value=v||'';
  const same=n=>[0,1].every(i=>num((all_[n]||[])[i])===num(((despSaved(y)||{})[n]||[])[i]));
  if(despSaved(y)&&Object.keys(all_).every(same)) delete REG.desp[y]; else REG.desp[y]=all_;
  const names=[...document.querySelectorAll('[data-di="0"]')].map(el=>el.dataset.dl);
  [0,1].forEach(i=>{const n=despTotal(y,i,names);$('desp'+i).textContent=n?fmt(n):'';$('sent'+i).textContent=dash(n);$('left'+i).textContent=fmt(num(dcfg(y)[i?'rb':'rs'])-n)});
  $('despbar').innerHTML=despBar(y);$('regpdf').hidden=!despReady(y);
});
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('button[data-desp]');if(!b) return;
  const y=DV.year;
  if(b.dataset.desp==='clear'){delete REG.desp[y];render();return toast('Changes cleared')}
  b.disabled=true;
  try{
    editPass='';
    await setCfg({diary:{...cfg.diary,[y]:{...dcfg(y),desp:despNow(y)}}});
    delete REG.desp[y];render();toast('Despatch saved');
  }catch(e){b.disabled=false;fail(e)}
});
