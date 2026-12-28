// Meetings: EC members and above read them; admins write them in Settings.
VIEWS.meet='Meeting';
MENU.splice(MENU.indexOf('reports'),0,'meet');
const MEET='Executive Committee Meeting';
let meetings=[],meetDraft=null;
const byDate=()=>[...meetings].sort((a,b)=>String(b.d).localeCompare(a.d));
const blank=(d='')=>({id:null,d,t:MEET,items:[{s:'',r:''}]});
const opened=m=>({...m,items:m.items.map(x=>({...x}))});
function meetCard(m){
  const done=m.items.some(x=>x.r);
  return `<article class="card meet"><h3>${esc(m.t)}</h3><p class="mu">${dmy(m.d)} · ${done?'Minutes and resolutions':'Agenda items'}</p>${table(done?['#','Subject','Resolution']:['#','Subject'],m.items.map((x,i)=>[i+1,esc(x.s),...(done?[`<span class="lines">${esc(x.r)}</span>`]:[])]))}</article>`;
}
V.meet=()=>meetings.length?byDate().map(meetCard).join(''):'<div class="card"><h3>Meetings</h3><p class="mu">No meetings yet.</p></div>';
function meetPane(){
  const m=meetDraft=meetDraft||blank();
  return `<form class="card" id="meetf"><h3>${m.id?'Minutes and resolutions':'New meeting'}</h3><div class="row"><label>Meeting date<input type="date" id="mt_d" value="${esc(m.d)}" required></label><label class="grow">Meeting<input id="mt_t" maxlength="120" value="${esc(m.t)}" required></label></div>
  ${m.items.map((x,i)=>`<div class="subj" data-i="${i}"><label>${i+1}. Subject<textarea data-k="s" maxlength="300">${esc(x.s)}</textarea></label><label>Resolution<textarea data-k="r" maxlength="2000">${esc(x.r)}</textarea></label><button type="button" data-mtdrop="${i}" aria-label="Remove subject ${i+1}">✕</button></div>`).join('')}
  <p><button type="button" data-mtadd="1">+ Add subject</button></p>
  <div class="row"><button class="pri">Save</button>${m.id?'<button type="button" data-mtcancel="1">New meeting</button>':''}</div></form>
  <div class="card"><h3>Meetings (${meetings.length})</h3>${byDate().map(x=>`<div class="evrow"><div><b>${esc(x.t)}</b><small>${dmy(x.d)} · ${x.items.length} subjects</small></div><button type="button" data-mtedit="${esc(x.id)}">Edit</button><button type="button" class="danger" data-mtdel="${esc(x.id)}">Delete</button></div>`).join('')||'<p class="mu">No meetings yet.</p>'}</div>`;
}
document.addEventListener('input',ev=>{
  const t=ev.target;
  if(!meetDraft||!t.closest('#meetf')) return;
  if(t.id==='mt_t') meetDraft.t=t.value;
  else if(t.dataset.k) meetDraft.items[t.closest('.subj').dataset.i][t.dataset.k]=t.value;
});
// A date that already has a meeting brings up its subjects.
document.addEventListener('change',ev=>{
  if(ev.target.id!=='mt_d'||!meetDraft) return;
  const d=ev.target.value,found=meetings.find(x=>x.d===d);
  if(found&&found.id!==meetDraft.id){
    const typed=meetDraft.id?[]:meetDraft.items.filter(x=>x.s||x.r);
    meetDraft=opened(found);meetDraft.items.push(...typed);
  }else if(!found&&meetDraft.id) meetDraft=blank(d);
  else{meetDraft.d=d;return}
  render();
});
document.addEventListener('submit',async ev=>{
  if(ev.target.id!=='meetf') return;
  ev.preventDefault();
  const b=ev.target.querySelector('button.pri');
  const items=meetDraft.items.map(x=>({s:x.s.trim(),r:x.r.trim()})).filter(x=>x.s||x.r);
  const meeting={id:meetDraft.id||newId(),d:$('mt_d').value,t:$('mt_t').value.trim(),items};
  if(!meeting.t) return toast('Enter the meeting name');
  if(!items.length||items.some(x=>!x.s)) return toast('Enter the subject');
  b.disabled=true;
  try{
    await api('meeting',{meeting});
    meetings=[...meetings.filter(x=>x.id!==meeting.id),meeting];
    meetDraft=null;toast('Saved');render();
  }catch(err){fail(err);b.disabled=false}
});
document.addEventListener('click',async ev=>{
  const t=ev.target.closest('[data-mtedit],[data-mtdel],[data-mtcancel],[data-mtadd],[data-mtdrop]');
  if(!t) return;
  if(t.dataset.mtdel){
    if(!confirm('Delete this meeting?')) return;
    try{
      await api('meeting',{remove:t.dataset.mtdel});
      meetings=meetings.filter(x=>x.id!==t.dataset.mtdel);
      if(meetDraft?.id===t.dataset.mtdel) meetDraft=null;
      toast('Deleted');render();
    }catch(err){fail(err)}
    return;
  }
  if(t.dataset.mtadd) meetDraft.items.push({s:'',r:''});
  else if(t.dataset.mtdrop){
    const i=+t.dataset.mtdrop,x=meetDraft.items[i];
    if((x.s||x.r)&&!confirm('Remove this subject?')) return;
    meetDraft.items.splice(i,1);
    if(!meetDraft.items.length) meetDraft.items.push({s:'',r:''});
  }else meetDraft=t.dataset.mtedit?opened(meetings.find(x=>x.id===t.dataset.mtedit)):null;
  render();
  if(t.dataset.mtadd) [...$('meetf').querySelectorAll('.subj')].pop().querySelector('textarea').focus();
  else if(t.dataset.mtedit) $('meetf').scrollIntoView({block:'nearest'});
});
