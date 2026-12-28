// Meetings: EC members and above read them; admins write them in Settings. Each box line is one item.
VIEWS.meet='Meeting';
MENU.splice(MENU.indexOf('reports'),0,'meet');
let meetings=[],meetEdit=null;
const byDate=()=>[...meetings].sort((a,b)=>String(b.d).localeCompare(a.d));
const points=(head,text)=>{const l=String(text||'').split('\n').map(x=>x.trim()).filter(Boolean);return l.length?`<h4>${head}</h4><ol>${l.map(x=>`<li>${esc(x)}</li>`).join('')}</ol>`:''};
const meetCard=m=>`<article class="card meet"><h3>${esc(m.t)}</h3><p class="mu">${dmy(m.d)}</p>${points('Agenda items',m.agenda)}${m.minutes?`<h4>Minutes</h4><p class="lines">${esc(m.minutes)}</p>`:''}${points('Resolutions',m.resolutions)}</article>`;
V.meet=()=>meetings.length?byDate().map(meetCard).join(''):'<div class="card"><h3>Meetings</h3><p class="mu">No meetings yet.</p></div>';
function meetPane(){
  const m=meetings.find(x=>x.id===meetEdit)||{};
  const box=(id,label,v,max)=>`<label>${label}<textarea id="${id}" maxlength="${max}">${esc(v||'')}</textarea></label>`;
  return `<form class="card" id="meetf"><h3>${m.id?'Edit':'New'} meeting</h3><div class="row"><label>Date<input type="date" id="mt_d" value="${esc(m.d||'')}" required></label><label class="grow">Meeting<input id="mt_t" maxlength="120" value="${esc(m.t||'')}" required></label></div>
  ${box('mt_a','Agenda items (one per line)',m.agenda,5000)}${box('mt_m','Minutes',m.minutes,20000)}${box('mt_r','Resolutions (one per line)',m.resolutions,8000)}
  <div class="row"><button class="pri">${m.id?'Save changes':'+ Add meeting'}</button>${m.id?'<button type="button" data-mtcancel="1">Cancel</button>':''}</div></form>
  <div class="card"><h3>Meetings (${meetings.length})</h3>${byDate().map(x=>`<div class="evrow"><div><b>${esc(x.t)}</b><small>${dmy(x.d)}</small></div><button type="button" data-mtedit="${esc(x.id)}">Edit</button><button type="button" class="danger" data-mtdel="${esc(x.id)}">Delete</button></div>`).join('')||'<p class="mu">No meetings yet.</p>'}</div>`;
}
document.addEventListener('submit',async ev=>{
  if(ev.target.id!=='meetf') return;
  ev.preventDefault();
  const b=ev.target.querySelector('button.pri');
  const meeting={id:meetEdit||newId(),d:$('mt_d').value,t:$('mt_t').value.trim(),agenda:$('mt_a').value.trim(),minutes:$('mt_m').value.trim(),resolutions:$('mt_r').value.trim()};
  if(!meeting.t) return toast('Enter the meeting name');
  b.disabled=true;
  try{
    await api('meeting',{meeting});
    meetings=[...meetings.filter(x=>x.id!==meeting.id),meeting];
    meetEdit=null;toast('Saved');render();
  }catch(err){fail(err);b.disabled=false}
});
document.addEventListener('click',async ev=>{
  const t=ev.target.closest('[data-mtedit],[data-mtdel],[data-mtcancel]');
  if(!t) return;
  if(t.dataset.mtdel){
    if(!confirm('Delete this meeting?')) return;
    try{
      await api('meeting',{remove:t.dataset.mtdel});
      meetings=meetings.filter(x=>x.id!==t.dataset.mtdel);
      if(meetEdit===t.dataset.mtdel) meetEdit=null;
      toast('Deleted');render();
    }catch(err){fail(err)}
    return;
  }
  meetEdit=t.dataset.mtedit||null;render();
  if(meetEdit) $('meetf').scrollIntoView({block:'nearest'});
});
