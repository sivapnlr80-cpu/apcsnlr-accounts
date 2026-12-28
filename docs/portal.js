// First page for guests (ask for access) and approved employees (yearly summary, news and events).
const PATHS={cash:'M3 7h18v10H3zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5M6 10v4M18 10v4',bank:'M3 10l9-6 9 6zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18',up:'M4 17l6-6 4 4 6-8M15 7h5v5',down:'M4 7l6 6 4-4 6 8M15 17h5v-5',sum:'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5'};
const svg=k=>`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
const fyName=y=>`${y}-${String(+y+1).slice(2)}`;
const PORTAL={y:null};
const title=(h,p)=>`<div class="title"><h2>${h}</h2><p>${p}</p></div>`;

function noticeCard(){
  const list=[...itemList('event'),...itemList('news')];
  const day=d=>{const t=new Date(d+'T00:00');return `<time datetime="${d}"><b>${t.getDate()}</b>${t.toLocaleString('en-IN',{month:'short'})}<br>${t.getFullYear()}</time>`};
  return `<section class="card"><h3>News and events</h3>${list.length?`<ul class="notices">${list.map(x=>`<li>${x.d?day(x.d):'<time>News</time>'}<div><small>${kindOf(x)==='news'?'News':'Event'}</small><b>${esc(x.t)}</b>${x.n?`<p>${esc(x.n)}</p>`:''}</div></li>`).join('')}</ul>`:'<p class="mu">There are no announcements now.</p>'}</section>`;
}

function summaryCard(){
  const years=Object.keys(summary||{}).sort().reverse();
  if(!years.length) return '<section class="card"><h3>Income and expenses</h3><p class="mu">The yearly summary is not available now.</p></section>';
  const y=years.includes(PORTAL.y)?PORTAL.y:years[0];
  const side=t=>Object.entries(summary[y][t]).filter(x=>x[1]).map(([k,v])=>[HEADS[k]?HEADS[k][0]:t==='income'?'Other receipts':'Other expenses',v]).sort((a,b)=>b[1]-a[1]);
  const I=side('income'),E=side('expense'),ti=sumV(I),te=sumV(E),net=ti-te;
  const part=(name,list,total)=>`<div>${table([name,'Amount ₹'],[...list.map(x=>[esc(x[0]),fmt(x[1])]),row(['Total',fmt(total)],'t')],[1])}</div>`;
  return `<section class="card"><div class="head"><h3>Income and expenses</h3><label class="inline">Financial year <select id="fysel">${years.map(v=>`<option value="${v}" ${v===y?'selected':''}>${fyName(v)}</option>`).join('')}</select></label></div>
  <dl class="figures"><div><dt>Income</dt><dd>₹${fmt(ti)}</dd></div><div><dt>Expenses</dt><dd>₹${fmt(te)}</dd></div><div><dt>${net<0?'Deficit':'Surplus'}</dt><dd class="${net<0?'out':'in'}">₹${fmt(Math.abs(net))}</dd></div></dl>
  <div class="two">${part('Income',I,ti)}${part('Expenses',E,te)}</div>
  <p class="mu">From the association's books${y===fy().slice(0,4)?`, up to ${dmy(today)}`:''}.</p></section>`;
}

const employeePage=()=>`<div class="portal">${title('Employee dashboard','District Unit, SPSR Nellore')}<div class="split">${summaryCard()}${noticeCard()}</div></div>`;

function guestPage(){
  const offices=OFFICES.map(o=>`<option value="${esc(o[1])}">`).join('');
  const form=asked?`<section class="card"><h3>Request sent</h3><p>The association will check your details and approve your access. After approval, sign in again with <b>${esc(me)}</b>.</p></section>`
  :`<form class="card" id="request"><h3>Request employee access</h3><p class="mu">For employees of the Cooperation Department. The association approves each request.</p>
  <label>Full name<input id="rq_name" maxlength="80" autocomplete="name" required></label>
  <label>Designation<input id="rq_cadre" maxlength="80" autocomplete="organization-title" placeholder="e.g. Senior Inspector" required></label>
  <label>Office<input id="rq_office" maxlength="80" list="rq_list" required></label><datalist id="rq_list">${offices}</datalist>
  <button class="pri" ${viewAs?'disabled':''}>Send request</button></form>`;
  return `<div class="portal">${title('Welcome','District Unit, SPSR Nellore')}<div class="split even">${form}${noticeCard()}</div></div>`;
}

// EC dashboard, admins only: who is waiting for access.
function requestCard(){
  if(!isAdmin||!requests.length) return '';
  return `<section class="card"><h3>Access requests (${requests.length})</h3><p class="mu">Approve only people you know. The email is verified by Google; the name and office are as typed.</p><ul class="reqs">${requests.map(r=>`<li><div><b>${esc(r.name)}</b><span>${esc(r.cadre)}, ${esc(r.office)}</span><small>${esc(r.email)} · ${when(r.at)}</small></div><button type="button" class="pri" data-approve="${esc(r.email)}">Approve</button><button type="button" data-decline="${esc(r.email)}">Decline</button></li>`).join('')}</ul></section>`;
}

document.addEventListener('change',ev=>{if(ev.target.id==='fysel'){PORTAL.y=ev.target.value;ev.target.blur();render();$('fysel').focus()}});
document.addEventListener('submit',async ev=>{
  if(ev.target.id!=='request') return;
  ev.preventDefault();
  const b=ev.target.querySelector('button');b.disabled=true;
  try{
    await api('request',{name:$('rq_name').value,cadre:$('rq_cadre').value,office:$('rq_office').value});
    asked=true;render();toast('Request sent');
  }catch(err){fail(err);b.disabled=false}
});
document.addEventListener('click',async ev=>{
  const b=ev.target.closest('[data-approve],[data-decline]');if(!b) return;
  const yes=b.dataset.approve,email=yes||b.dataset.decline;
  if(!yes&&!confirm(`Decline the request from ${email}?`)) return;
  b.disabled=true;
  try{
    await api(yes?'user':'decline',yes?{email,role:'employee'}:{email});
    await reload();toast(yes?'Approved as employee':'Request declined');render();
  }catch(err){fail(err);b.disabled=false}
});
