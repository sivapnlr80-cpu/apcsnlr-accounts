function letterhead(){
  const c=document.createElement('canvas'),x=c.getContext('2d'),[l,r]=document.querySelectorAll('header img');
  c.width=2400;c.height=456;x.scale(3,3);x.fillStyle='#fff';x.fillRect(0,0,800,152);
  const put=(img,left)=>{if(!img?.naturalWidth) return;const k=Math.min(120/img.naturalWidth,120/img.naturalHeight),w=img.naturalWidth*k,h=img.naturalHeight*k;x.drawImage(img,left?(120-w)/2:680+(120-w)/2,(144-h)/2,w,h)};
  put(l,1);put(r);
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
const headRow=(b,i)=>!i||(!b[i-1].length&&b[i].every(x=>typeof x==='string'));
const boldRow=r=>r.some(x=>/^(Grand Total|Total.*|Opening.*|Closing.*|Surplus|Deficit|Balance to pay)$/.test(x));

function exportPdf(rows,name){
  const [head,...body]=rows;
  while(body.length&&!body[0].length) body.shift();
  const n=Math.max(...body.map(r=>r.length));
  const tr=(r,i)=>{
    const h=headRow(body,i);
    const cls=!r.length?'gap':h?'h':boldRow(r)?'b':'';
    return `<tr class="${cls}">${r.length?Array.from({length:n},(_,j)=>{const v=r[j]??'';return typeof v==='number'?`<td class="n">${v.toLocaleString('en-IN')}</td>`:`<td>${esc(v)}</td>`}).join(''):`<td colspan="${n}"></td>`}</tr>`;
  };
  document.getElementById('print')?.remove();
  const d=document.createElement('div');d.id='print';
  d.innerHTML=`<h3>${esc(head.join(' '))}</h3><table><thead>${tr(body[0],0)}</thead><tbody>${body.map((r,i)=>i?tr(r,i):'').join('')}</tbody></table><div class="sign">${SIGNS.map(s=>`<span>${s}</span>`).join('')}</div>`;
  document.body.append(d);
  const title=document.title;document.title=name;
  addEventListener('afterprint',()=>{document.title=title},{once:true});
  print();
}

async function exportXlsx(rows,tab,file){
  const [head,...body]=rows;
  while(body.length&&!body[0].length) body.shift();
  const n=Math.max(...body.map(r=>r.length));
  const len=v=>typeof v==='number'?v.toLocaleString('en-IN').length+3:String(v??'').length;
  let w=Array.from({length:n},(_,i)=>Math.min(45,Math.max(4,...body.map(r=>len(r[i])+2))));
  const sum=()=>w.reduce((a,b)=>a+b,0);
  if(sum()<90){const k=90/sum();w=w.map(x=>x*k)}
  const wb=new ExcelJS.Workbook(),ws=wb.addWorksheet(tab,{pageSetup:{paperSize:9,orientation:sum()>100?'landscape':'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,margins:{left:.4,right:.4,top:.4,bottom:.5,header:.2,footer:.2}},headerFooter:{oddFooter:'&CPage &P of &N'}});
  ws.columns=w.map(width=>({width}));

  const center=(text,size,bold=true)=>{
    const r=ws.addRow([text]);ws.mergeCells(r.number,1,r.number,n);
    r.getCell(1).font={name:'Arial',size,bold};
    r.getCell(1).alignment={horizontal:'center',vertical:'middle',wrapText:true};
    r.height=Math.ceil(text.length*size/8/sum())*size*1.4+3;
  };
  const hw=Math.round(w.reduce((a,x)=>a+x*7+5,0));
  ws.addRow([]).height=hw*.19*.75+6;
  ws.addImage(wb.addImage({base64:letterhead(),extension:'png'}),{tl:{nativeCol:0,nativeColOff:0,nativeRow:0,nativeRowOff:0},ext:{width:hw,height:Math.round(hw*.19)}});
  center(head.join(' '),12);
  ws.addRow([]);

  const top=ws.rowCount+1,line={style:'thin'};
  body.forEach((v,i)=>{
    const r=ws.addRow(v);
    if(!v.length) return;
    const isHead=headRow(body,i);
    const bold=isHead||boldRow(v);
    for(let j=1;j<=n;j++){
      const c=r.getCell(j),num=typeof c.value==='number';
      c.font={name:'Arial',size:10,bold};
      c.alignment={vertical:'middle',wrapText:true,horizontal:isHead?'center':num?'right':'left'};
      if(num) c.numFmt=Number.isInteger(c.value)?'#,##0':'#,##0.00';
      c.border={top:line,bottom:line,left:line,right:line};
      if(isHead) c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFE7EBF0'}};
    }
  });
  ws.addRow([]).height=48;
  const s=document.createElement('canvas'),sw=Math.round(w.reduce((a,x)=>a+x*7+5,0)),x=s.getContext('2d');
  s.width=sw*3;s.height=60;x.scale(3,3);x.font='bold 13px Arial';
  SIGNS.forEach((t,i)=>{x.textAlign=['left','center','right'][i];x.fillText(t,sw*i/2,14)});
  ws.addImage(wb.addImage({base64:s.toDataURL(),extension:'png'}),{tl:{nativeCol:0,nativeColOff:0,nativeRow:ws.rowCount,nativeRowOff:0},ext:{width:sw,height:20}});
  ws.addRow([]).height=20;
  ws.pageSetup.printTitlesRow=`${top}:${top}`;
  download(file,new Blob([await wb.xlsx.writeBuffer()]));
}
