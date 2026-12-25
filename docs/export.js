function letterhead(){
  const c=document.createElement('canvas'),x=c.getContext('2d'),l=document.querySelector('header img');
  c.width=2400;c.height=456;x.scale(3,3);x.fillStyle='#fff';x.fillRect(0,0,800,152);
  const put=(img,left)=>{if(!img?.naturalWidth) return;const k=Math.min(120/img.naturalWidth,120/img.naturalHeight),w=img.naturalWidth*k,h=img.naturalHeight*k;x.drawImage(img,left?(120-w)/2:680+(120-w)/2,(144-h)/2,w,h)};
  put(l,1);
  x.textAlign='center';
  for(const [t,y,f,col] of [
    ['THE ANDHRA PRADESH CO-OPERATIVE SERVICE',24,'bold 21px','#0d47a1'],
    ['ASSOCIATION, AMARAVATHI',49,'bold 21px','#0d47a1'],
    ['DISTRICT UNIT: SPSR NELLORE',76,'bold 17px','#e65100'],
    ['(REGD.NO.294/1970)',97,'bold 13px','#b71c1c'],
    ['(Recognized by Govt. of A.P. in G.O. Ms. No. 523 GA (Ser.Wel-I) Dept. dt. 25.11.2005)',118,'11px','#1f2a44'],
    ['(Read with G.O.Ms.No.372 GAD dated 08.07.1986)',133,'11px','#1f2a44']]){x.font=f+' "Trebuchet MS",Arial,sans-serif';x.fillStyle=col;x.fillText(t,400,y,550)}
  'd32f2f f57c00 fbc02d 2e7d32 1565c0 6a1b9a'.split(' ').forEach((h,i)=>{x.fillStyle='#'+h;x.fillRect(i*800/6,147,800/6+1,4)});
  return c.toDataURL();
}

const SIGNS=['TREASURER','SECRETARY','PRESIDENT'];
const signs=()=>`<div class="sign">${SIGNS.map(s=>`<span>${s}</span>`).join('')}</div>`;
const headRow=(b,i)=>!i||(!b[i-1].length&&b[i].every(x=>typeof x==='string'));
const boldRow=r=>r.some(x=>/^(Grand Total|Total.*|Opening.*|Closing.*|Surplus|Deficit|Balance to pay)$/.test(x));

function tableHtml(rows){
  const [head,...body]=rows;
  while(body.length&&!body[0].length) body.shift();
  // Blocks separated by an empty row get their own table when their column counts differ.
  const groups=[];let block=[],wid=0;
  const close=()=>{if(!block.length) return;const g=groups[groups.length-1];if(g&&g.n===wid) g.at.push(...block);else groups.push({n:wid,at:[...block]});block=[];wid=0};
  body.forEach((r,i)=>{block.push(i);if(r.length) wid=Math.max(wid,r.length);else close()});
  close();
  const cell=v=>typeof v==='number'?`<td class="n">${v.toLocaleString('en-IN')}</td>`:`<td${/^\d\d-\d\d-\d{4}$/.test(v)?' class="d"':''}>${esc(v)}</td>`;
  const tr=(i,n)=>{
    const r=body[i],cls=!r.length?'gap':headRow(body,i)?'h':boldRow(r)?'b':'';
    return `<tr class="${cls}">${r.length?Array.from({length:n},(_,j)=>cell(r[j]??'')).join(''):`<td colspan="${n}"></td>`}</tr>`;
  };
  const tables=groups.map(({n,at})=>`<table><thead>${tr(at[0],n)}</thead><tbody>${at.slice(1).map(i=>tr(i,n)).join('')}</tbody></table>`).join('');
  return `<h3>${esc(head.join(' '))}</h3>${tables}${signs()}`;
}
const exportPdf=(rows,name)=>printHtml(tableHtml(rows),name);
// One page (or more) per ledger, each with the letterhead and signatures.
function exportLedgersPdf(sheets,name){
  const head=document.querySelector('header').outerHTML;
  printHtml(sheets.map(s=>`<section class="page">${head}${tableHtml(s)}</section>`).join(''),name,'body>header{display:none!important}');
}

function printHtml(html,name,css=''){
  document.getElementById('print')?.remove();
  const d=document.createElement('div');d.id='print';
  d.innerHTML=(css?`<style>@media print{${css}}</style>`:'')+html;
  document.body.append(d);
  const title=document.title;document.title=name;
  addEventListener('afterprint',()=>{document.title=title},{once:true});
  print();
}

const line={style:'thin'};
function addSheet(wb,w,tab,landscape,fill){
  const ws=wb.addWorksheet(tab,{pageSetup:{paperSize:9,orientation:landscape?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,margins:{left:.4,right:.4,top:.4,bottom:.5,header:.2,footer:.2}},headerFooter:{oddFooter:'&CPage &P of &N'}});
  ws.columns=w.map(width=>({width}));
  const px=Math.round(w.reduce((a,x)=>a+x*7+5,0));
  const image=(base64,height)=>ws.addImage(wb.addImage({base64,extension:'png'}),{tl:{nativeCol:0,nativeColOff:0,nativeRow:ws.rowCount-1,nativeRowOff:0},ext:{width:px,height}});
  ws.addRow([]).height=px*.19*.75+6;
  image(letterhead(),Math.round(px*.19));
  fill(ws);
  ws.addRow([]).height=48;
  const s=document.createElement('canvas'),x=s.getContext('2d');
  s.width=px*3;s.height=60;x.scale(3,3);x.font='bold 13px Arial';
  SIGNS.forEach((t,i)=>{x.textAlign=['left','center','right'][i];x.fillText(t,px*i/2,14)});
  ws.addRow([]).height=20;
  image(s.toDataURL(),20);
}
async function saveBook(wb,file){
  download(file,new Blob([await wb.xlsx.writeBuffer()]));
}

async function workbook(w,tab,landscape,file,fill){
  const wb=new ExcelJS.Workbook();addSheet(wb,w,tab,landscape,fill);await saveBook(wb,file);
}

function addRows(wb,rows,tab){
  const [head,...body]=rows;
  while(body.length&&!body[0].length) body.shift();
  const n=Math.max(...body.map(r=>r.length));
  const len=v=>typeof v==='number'?v.toLocaleString('en-IN').length+3:String(v??'').length;
  let w=Array.from({length:n},(_,i)=>Math.min(45,Math.max(4,...body.map(r=>len(r[i])+2))));
  const sum=()=>w.reduce((a,b)=>a+b,0);
  if(sum()<90){const k=90/sum();w=w.map(x=>x*k)}
  addSheet(wb,w,tab,sum()>100,ws=>{
    const title=ws.addRow([head.join(' ')]);ws.mergeCells(title.number,1,title.number,n);
    title.getCell(1).font={name:'Arial',size:12,bold:true};
    title.getCell(1).alignment={horizontal:'center'};
    ws.addRow([]);
    const top=ws.rowCount+1;
    body.forEach((v,i)=>{
      const r=ws.addRow(v);
      if(!v.length) return;
      const isHead=headRow(body,i),bold=isHead||boldRow(v);
      for(let j=1;j<=n;j++){
        const c=r.getCell(j),num=typeof c.value==='number';
        c.font={name:'Arial',size:10,bold};
        c.alignment={vertical:'middle',wrapText:true,horizontal:isHead?'center':num?'right':'left'};
        if(num) c.numFmt=Number.isInteger(c.value)?'#,##0':'#,##0.00';
        c.border={top:line,bottom:line,left:line,right:line};
        if(isHead) c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE7EBF0'}};
      }
    });
    ws.pageSetup.printTitlesRow=`${top}:${top}`;
  });
}

async function exportXlsx(rows,tab,file){
  const wb=new ExcelJS.Workbook();addRows(wb,rows,tab);await saveBook(wb,file);
}
async function exportLedgersXlsx(sheets,file){
  const wb=new ExcelJS.Workbook(),used=new Set();
  for(const rows of sheets){
    const base=String(rows[0][1]).replace(/[\\\/?*\[\]:]/g,' ').trim().slice(0,28)||'Ledger';
    let tab=base;for(let i=2;used.has(tab.toLowerCase());i++) tab=`${base} ${i}`;
    used.add(tab.toLowerCase());addRows(wb,rows,tab);
  }
  await saveBook(wb,file);
}

function words(n){
  const ones=' One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen'.split(' '),tens='  Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety'.split(' ');
  const two=x=>x<20?ones[x]:tens[x/10|0]+(x%10?'-'+ones[x%10]:'');
  const say=x=>[[1e7,'Crore'],[1e5,'Lakh'],[1e3,'Thousand'],[100,'Hundred']].reduce((out,[u,name])=>{if(x>=u){out.push(say(x/u|0),name);x%=u}return out},[]).concat(two(x)).filter(Boolean).join(' ');
  const p=Math.round(Math.abs(n)*100),r=p/100|0;
  return `${n<0?'Minus ':''}${say(r)||'Zero'} Rupees${p%100?` and ${two(p%100)} Paise`:''} Only`;
}

const money=v=>v.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const cell=(v,o={})=>({v,cs:1,rs:1,a:typeof v==='number'?'right':'center',...o});
function dayGrid({date,list,t,op,cl}){
  const both=v=>[v[0],v[1],v[0]+v[1],v[2],v[3],v[2]+v[3]];
  const sums=(label,o)=>[cell(label,{a:'right',...o}),...both(t).map(v=>cell(v,o))];
  const blank=()=>Array.from({length:7},()=>cell(''));
  const last=(label,a,mid,b,o)=>[cell(label,{a:'right',...o}),cell(a,o),cell(''),cell(mid,{a:'right',...o}),cell(b,o),cell(''),cell('')];
  return [
    [cell(`Date : ${date}`,{a:'left',b:1}),cell('Day Book',{cs:3,b:1}),cell('Cash Counter Name :',{cs:3,a:'right',b:1})],
    [cell('Particulars',{rs:2,b:1}),cell('Receipts',{cs:3,b:1}),cell('Payments',{cs:3,b:1})],
    ['Cash(₹)','Transfer(₹)','Total','Cash(₹)','Transfer(₹)','Total'].map(v=>cell(v,{b:1})),
    blank(),
    ...list.map(({p,v})=>[cell(p,{a:'left'}),...both(v.map(Number)).map((x,i)=>cell(v[i<3?0:2]===''?'':x,{a:'right'}))]),
    sums('Total(₹)',{c:'a00000'}),
    sums('Grand Total',{b:1}),
    last('Opening Balance (₹)',op,'Day end closing cash',cl,{c:'2e7d32'}),
    last('Grand Total',t[0]+op,'Grand Total',t[2]+cl,{b:1}),
  ];
}
const closing=d=>`Day end closing cash : ${words(d.cl)}`,END='**END OF STATEMENT**';

function exportDaybookPdf(days,name){
  const td=c=>`<td colspan="${c.cs}" rowspan="${c.rs}" style="text-align:${c.a};font-weight:${c.b?700:400};color:#${c.c||'000'}">${typeof c.v==='number'?money(c.v):esc(c.v)}</td>`;
  const widths=[34,11,11,11,11,11,11];
  const head=document.querySelector('header').outerHTML;
  printHtml(days.map((d,i)=>`<section class="page">${head}<table class="day"><colgroup>${widths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup>${[[0,3],[3]].map(([x,y],h)=>`<${h?'tbody':'thead'}>${dayGrid(d).slice(x,y).map(r=>`<tr>${r.map(td).join('')}</tr>`).join('')}</${h?'tbody':'thead'}>`).join('')}</table><div class="dayend"><p><b>${closing(d).replace(' : ',' :</b> ')}</p>${i===days.length-1?`<p class="end">${END}</p>`:''}${signs()}</div></section>`).join(''),name,'@page{size:A4 landscape}body>header{display:none!important}');
}

async function exportDaybookXlsx(days,file){
  await workbook([50,15,15,15,15,15,15],'Day Book',true,file,ws=>{
    const whole=(text,o)=>{const r=ws.addRow([text]);ws.mergeCells(r.number,1,r.number,7);r.getCell(1).font={name:'Arial',size:10,bold:!!o.b};r.getCell(1).alignment={horizontal:o.a}};
    for(const d of days){
      ws.addRow([]);
      const start=ws.rowCount+1,used=new Set();
      dayGrid(d).forEach((cells,i)=>{
        const y=start+i;let x=1;
        for(const c of cells){
          while(used.has(`${y},${x}`)) x++;
          for(let r=y;r<y+c.rs;r++)for(let k=x;k<x+c.cs;k++){used.add(`${r},${k}`);ws.getCell(r,k).border={top:line,bottom:line,left:line,right:line}}
          const out=ws.getCell(y,x);
          out.value=c.v;
          out.font={name:'Arial',size:10,bold:!!c.b,color:{argb:'FF'+(c.c||'000000')}};
          out.alignment={horizontal:c.a,vertical:'middle',wrapText:true};
          if(typeof c.v==='number') out.numFmt='#,##0.00';
          if(c.cs>1||c.rs>1) ws.mergeCells(y,x,y+c.rs-1,x+c.cs-1);
          x+=c.cs;
        }
      });
      whole(closing(d),{a:'left'});
    }
    whole(END,{a:'center',b:1});
  });
}
