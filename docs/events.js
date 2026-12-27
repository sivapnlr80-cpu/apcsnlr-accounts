// Settings → News and Events: what scrolls on the home page. Admin only.
// An event leaves by itself the day after its date; news stays until deleted.
let eventEdit=null,newImage=null,dropImage=false;
const kindOf=x=>x.k==='news'?'news':'event';
const liveItems=()=>(cfg.events||[]).filter(x=>kindOf(x)==='news'||!x.d||x.d>=today);
const itemList=k=>liveItems().filter(x=>kindOf(x)===k).sort((a,b)=>k==='news'?String(b.d).localeCompare(a.d):String(a.d).localeCompare(b.d));
const editReset=()=>{eventEdit=null;newImage=null;dropImage=false};
function itemPane(k){
  const news=k==='news',list=itemList(k),e=list.find(x=>x.id===eventEdit)||{},name=news?'News':'Event';
  if(e.img&&!newImage&&!dropImage) post('image',{action:'image',id:e.img}).then(j=>{const p=$('ev_img');if(p&&j.data&&!newImage&&!dropImage){p.src=j.data;p.hidden=false}}).catch(()=>{});
  const pic=newImage?newImage.data:'';
  return `<form class="card" id="eventf" data-kind="${k}"><h3>${e.id?'Edit':'New'} ${name.toLowerCase()}</h3><div class="row"><label>${news?'Date (optional)':'Event date'}<input type="date" id="ev_d" value="${esc(e.d||'')}" ${news?'':`min="${today}" required`}></label><label class="grow">${name}<input id="ev_t" maxlength="120" value="${esc(e.t||'')}" required></label></div>
  <label>Details (optional)<textarea id="ev_n" maxlength="300">${esc(e.n||'')}</textarea></label>
  ${news?`<label>Images (optional; choose two or more for a collage)<input type="file" id="ev_f" accept="image/*" multiple></label><img id="ev_img" class="evpic" alt="Selected image" ${pic?`src="${pic}"`:'hidden'}>${e.img||newImage?'<p><button type="button" data-evnoimg="1">Remove image</button></p>':''}`:''}
  <div class="row"><button class="pri">${e.id?'Save changes':`+ Add ${name.toLowerCase()}`}</button>${e.id?'<button type="button" data-evcancel="1">Cancel</button>':''}</div>
  <p class="mu">${news?'News stays on the home page until you delete it.':'An event is removed by itself the day after its date.'} Anyone who opens that page can read it.</p></form>
  <div class="card"><h3>${news?'News':'Events'} (${list.length})</h3>${list.length?list.map(x=>`<div class="evrow"><div><b>${esc(x.t)}</b><small>${x.d?dmy(x.d):'No date'}${x.img?' · 🖼 image':''}${x.n?' · '+esc(x.n):''}</small></div><button type="button" data-evedit="${esc(x.id)}">Edit</button><button type="button" class="danger" data-evdel="${esc(x.id)}">Delete</button></div>`).join(''):`<p class="mu">No ${news?'news':'events'} yet.</p>`}</div>`;
}
const newsPane=()=>itemPane('news'),eventsPane=()=>itemPane('event');
async function readPicture(file){
  // A data: address, because the page's security rule does not allow blob: pictures.
  const pic=new Image();
  pic.src=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file)});
  await pic.decode();
  return pic;
}
// Several pictures become one collage of equal tiles; each picture is trimmed evenly to fill its tile.
function collage(pics){
  const W=1200,GAP=8,cols=Math.ceil(Math.sqrt(pics.length)),rows=Math.ceil(pics.length/cols);
  // The tile takes the middle shape of the chosen pictures, so most lose very little.
  const shapes=pics.map(p=>p.width/p.height).sort((a,b)=>a-b),shape=Math.min(1.5,Math.max(.75,shapes[shapes.length>>1]));
  const w=(W-GAP*(cols-1))/cols,h=w/shape,c=document.createElement('canvas'),g=c.getContext('2d');
  c.width=W;c.height=Math.round(rows*h+GAP*(rows-1));
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  pics.forEach((p,i)=>{
    const row=Math.floor(i/cols),inRow=Math.min(cols,pics.length-row*cols);
    // A short last row sits in the middle.
    const x=(W-inRow*w-(inRow-1)*GAP)/2+(i%cols)*(w+GAP);
    const sw=Math.min(p.width,p.height*shape),sh=sw/shape;
    g.drawImage(p,(p.width-sw)/2,(p.height-sh)/2,sw,sh,x,row*(h+GAP),w,h);
  });
  return c;
}
// Shrinks a picture until it fits in the Sheet (under 180,000 characters as a JPEG).
function shrink(pic){
  for(const side of [1200,1000,800,650,500]){
    const scale=Math.min(1,side/Math.max(pic.width,pic.height)),c=document.createElement('canvas'),g=c.getContext('2d');
    c.width=Math.max(1,Math.round(pic.width*scale));c.height=Math.max(1,Math.round(pic.height*scale));
    g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(pic,0,0,c.width,c.height);
    for(const q of [.85,.7,.55]){
      const data=c.toDataURL('image/jpeg',q);
      if(data.length<=180000) return{data,w:c.width,h:c.height};
    }
  }
  throw Error('this picture is too large');
}
document.addEventListener('change',async ev=>{
  if(ev.target.id!=='ev_f'||!ev.target.files[0]) return;
  const files=[...ev.target.files];
  if(files.length>9){ev.target.value='';return toast('Choose 9 pictures or fewer')}
  try{
    const pics=[];
    for(const f of files) pics.push(await readPicture(f));
    newImage=shrink(pics.length>1?collage(pics):pics[0]);dropImage=false;
    $('ev_img').src=newImage.data;$('ev_img').hidden=false;
    if(pics.length>1) toast(`Collage of ${pics.length} pictures ready`);
  }catch(err){ev.target.value='';fail(Error('could not read that picture. Use JPG or PNG'))}
});
document.addEventListener('submit',async ev=>{
  if(ev.target.id!=='eventf') return;
  ev.preventDefault();
  const b=ev.target.querySelector('button.pri'),k=ev.target.dataset.kind,old=liveItems().find(x=>x.id===eventEdit)||{};
  const item={id:eventEdit||newId(),k,d:$('ev_d').value,t:$('ev_t').value.trim(),n:$('ev_n').value.trim()};
  if(!item.t) return toast(k==='news'?'Enter the news':'Enter the event');
  if(k==='event'&&item.d<today) return toast('Pick today or a later date');
  b.disabled=true;
  try{
    if(newImage) Object.assign(item,{img:(await api('media',{data:newImage.data})).id,w:newImage.w,h:newImage.h});
    else if(old.img&&!dropImage) Object.assign(item,{img:old.img,w:old.w,h:old.h});
    await setCfg({events:[...liveItems().filter(x=>x.id!==item.id),item]});
    editReset();toast('Saved');render();
  }catch(err){fail(err);b.disabled=false}
});
document.addEventListener('click',async ev=>{
  const t=ev.target.closest('[data-evedit],[data-evdel],[data-evcancel],[data-evnoimg]');
  if(!t){
    // Leaving the card drops a half-done edit.
    if(ev.target.closest('[data-set="sec"]')&&(eventEdit||newImage||dropImage)){editReset();render()}
    return;
  }
  if(t.dataset.evnoimg){newImage=null;dropImage=true;$('ev_f').value='';$('ev_img').hidden=true;t.hidden=true;return}
  if(t.dataset.evdel){
    if(!confirm('Delete this item?')) return;
    try{
      await setCfg({events:liveItems().filter(x=>x.id!==t.dataset.evdel)});
      if(eventEdit===t.dataset.evdel) editReset();
      toast('Deleted');render();
    }catch(err){fail(err)}
    return;
  }
  editReset();eventEdit=t.dataset.evedit||null;render();
  if(eventEdit) $('eventf').scrollIntoView({block:'nearest'});
});
