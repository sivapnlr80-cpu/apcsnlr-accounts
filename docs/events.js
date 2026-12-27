// Settings → Events: what scrolls under the flag on the home page. Admin only.
let eventEdit=null;
const eventList=()=>[...(cfg.events||[])].sort((a,b)=>String(a.d).localeCompare(b.d));
function eventsPane(){
  const list=eventList(),e=list.find(x=>x.id===eventEdit)||{};
  return `<form class="card" id="eventf"><h3>${e.id?'Edit news / event':'New news / event'}</h3><div class="row"><label>Date<input type="date" id="ev_d" value="${esc(e.d||'')}"></label><label class="grow">News / Event<input id="ev_t" maxlength="120" value="${esc(e.t||'')}" required></label></div>
  <label>Details (optional)<textarea id="ev_n" maxlength="300">${esc(e.n||'')}</textarea></label>
  <div class="row"><button class="pri">${e.id?'Save changes':'+ Add'}</button>${e.id?'<button type="button" data-evcancel="1">Cancel</button>':''}</div><p class="mu">These scroll under the flag on the home page. Anyone who opens that page can read them.</p></form>
  <div class="card"><h3>News &amp; Events (${list.length})</h3>${list.length?list.map(x=>`<div class="evrow"><div><b>${esc(x.t)}</b><small>${x.d?dmy(x.d):'No date'}${x.n?' · '+esc(x.n):''}</small></div><button type="button" data-evedit="${esc(x.id)}">Edit</button><button type="button" class="danger" data-evdel="${esc(x.id)}">Delete</button></div>`).join(''):'<p class="mu">No news or events yet.</p>'}</div>`;
}
document.addEventListener('submit',async ev=>{
  if(ev.target.id!=='eventf') return;
  ev.preventDefault();
  const b=ev.target.querySelector('button.pri');
  const item={id:eventEdit||newId(),d:$('ev_d').value,t:$('ev_t').value.trim(),n:$('ev_n').value.trim()};
  if(!item.t) return toast('Enter the event');
  b.disabled=true;
  try{
    await setCfg({events:[...(cfg.events||[]).filter(x=>x.id!==item.id),item]});
    eventEdit=null;toast('Event saved');render();
  }catch(err){fail(err);b.disabled=false}
});
document.addEventListener('click',async ev=>{
  const t=ev.target.closest('[data-evedit],[data-evdel],[data-evcancel]');
  if(!t) return;
  if(t.dataset.evdel){
    if(!confirm('Delete this event?')) return;
    try{
      await setCfg({events:(cfg.events||[]).filter(x=>x.id!==t.dataset.evdel)});
      if(eventEdit===t.dataset.evdel) eventEdit=null;
      toast('Event deleted');render();
    }catch(err){fail(err)}
    return;
  }
  eventEdit=t.dataset.evedit||null;render();
  if(eventEdit) $('eventf').scrollIntoView({block:'nearest'});
});
