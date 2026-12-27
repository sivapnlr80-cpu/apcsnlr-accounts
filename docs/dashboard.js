// Dashboard: KPI tiles, monthly trend and breakdowns, drawn in plain HTML (no data leaves the app).
const DASH={m:-1};
const short=v=>{const a=Math.abs(v),s=v<0?'−':'';return s+'₹'+(a>=1e7?+(a/1e7).toFixed(2)+' Cr':a>=1e5?+(a/1e5).toFixed(2)+' L':a>=1e3?+(a/1e3).toFixed(1)+' K':fmt(a))};
const sumV=a=>a.reduce((s,x)=>s+x[1],0);
function months(){
  const y=+fy().slice(0,4);
  return Array.from({length:12},(_,i)=>{
    const m=(i+3)%12+1,key=(m<4?y+1:y)+'-'+String(m).padStart(2,'0'),net=Object.entries(periodNet(key+'-01',key+'-31'));
    return{key,name:['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m-1],
      inc:sumV(net.filter(([k])=>htype(k)==='income')),exp:sumV(net.filter(([k])=>htype(k)==='expense'))};
  });
}
const kpi=(icon,title,value,note,cls='')=>`<div class="card kpi"><div class="mu"><i>${icon}</i>${title}</div><div class="val ${cls}" title="₹${fmt(value)}">${short(value)}</div><div class="mu note">${note}</div></div>`;
function ranked(title,list,series){
  const total=sumV(list),top=list.slice(0,5),rest=list.slice(5);
  if(rest.length) top.push(['Others',sumV(rest)]);
  const max=Math.max(1,...top.map(x=>x[1]));
  return `<div class="card"><h3>${title}</h3>${top.length?top.map(([k,v])=>`<div class="hbar" title="₹${fmt(v)}"><div><span>${k==='Others'?k:(ICONS[k]||'🏷️')+' '+esc(hname(k))}</span><b>${short(v)} <small>${Math.round(v/(total||1)*100)}%</small></b></div><p><i class="${series}" style="width:${Math.max(1,v/max*100)}%"></i></p></div>`).join(''):'<p class="mu">No entries yet.</p>'}</div>`;
}
V.home=function(){
  const b=balances('9999'),M=months(),now=today.slice(0,7);
  const net=Object.entries(periodNet(fy(),'9999')),of=t=>net.filter(([k,v])=>htype(k)===t&&v>0).sort((a,c)=>c[1]-a[1]);
  const ti=sumV(net.filter(([k])=>htype(k)==='income')),te=sumV(net.filter(([k])=>htype(k)==='expense')),sur=ti-te;
  const cash=cashAt('9999',true),banks=Object.keys(heads()).filter(k=>htype(k)==='bank'),bank=banks.reduce((s,k)=>s+(b[k]||0),0);
  const cur=M.find(x=>x.key===now)||M[11],neg=banks.filter(k=>b[k]<0);
  const max=Math.max(1,...M.map(x=>Math.max(x.inc,x.exp)));
  const sel=DASH.m>=0?DASH.m:Math.max(0,M.findIndex(x=>x.key===now)),s=M[sel];
  const bar=(v,c)=>`<i class="${c}" style="height:${v>0?Math.max(2,v/max*100):0}%"></i>`;
  const trend=`<div class="card"><div class="head"><h3>Income vs Expenses by month</h3><div class="legend"><span><i class="s1"></i>Income</span><span><i class="s2"></i>Expenses</span></div></div>
  <div class="plot"><span class="max mu">${short(max)}</span>${M.map((x,i)=>`<button type="button" class="mcol ${i===sel?'on':''}" data-month="${i}" title="${x.name}: income ₹${fmt(x.inc)}, expenses ₹${fmt(x.exp)}" aria-label="${x.name}: income ₹${fmt(x.inc)}, expenses ₹${fmt(x.exp)}"><span>${bar(x.inc,'s1')}${bar(x.exp,'s2')}</span><small>${x.name}</small></button>`).join('')}</div>
  <p class="readout"><b>${s.name} ${s.key.slice(0,4)}</b> · Income <b>₹${fmt(s.inc)}</b> · Expenses <b>₹${fmt(s.exp)}</b> · Net <b class="${s.inc<s.exp?'out':'in'}">₹${fmt(s.inc-s.exp)}</b></p>
  <details><summary class="mu">View as table</summary>${table(['Month','Income ₹','Expenses ₹'],M.map(x=>[x.name,fmt(x.inc),fmt(x.exp)]),[1,2])}</details></div>`;
  const money=`<div class="card"><h3>Cash & Bank</h3>${table(['Account','Balance ₹'],[['💵 Cash in hand',fmt(cash)],...banks.map(k=>['🏦 '+esc(hname(k)),`<span class="${b[k]<0?'out':''}">${fmt(b[k])}</span>`]),row(['Total',fmt(cash+bank)],'t')],[1])}</div>`;
  return `<div class="dash"><div class="head"><h2>Dashboard</h2><span class="mu">FY ${fy().slice(0,4)}-${String(+fy().slice(0,4)+1).slice(2)} · as on ${dmy(today)}</span></div>
  ${neg.length?`<p class="card warn">⚠ ${neg.map(k=>esc(hname(k))).join(', ')}: balance is negative. Check that the opening balance is entered${isAdmin?' in <a href="#heads">Settings</a>':''}.</p>`:''}
  <div class="kpis">${kpi('💵','Cash in hand',cash,'₹'+fmt(cash))}${kpi('🏦','Bank balance',bank,banks.length+' account(s)',bank<0?'out':'')}${kpi('📈','Income this FY',ti,'This month '+short(cur.inc),'in')}${kpi('📉','Expenses this FY',te,'This month '+short(cur.exp),'out')}${kpi(sur>=0?'✅':'⚠',sur>=0?'Surplus this FY':'Deficit this FY',Math.abs(sur),ti>0?Math.round(sur/ti*100)+'% of income':'',sur>=0?'in':'out')}</div>
  ${trend}<div class="two">${ranked('Income sources',of('income'),'s1')}${ranked('Where money went',of('expense'),'s2')}</div>
  <div class="two">${money}${diaryCard()}</div></div>`;
};
document.addEventListener('click',ev=>{const t=ev.target.closest('[data-month]');if(t){DASH.m=+t.dataset.month;render()}});
