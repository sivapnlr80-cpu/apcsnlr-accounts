const LETTERHEAD=[['THE ANDHRA PRADESH CO-OPERATIVE SERVICE ASSOCIATION, AMARAVATHI',14],['DISTRICT UNIT: SPSR NELLORE',12],['(REGD.NO.294/1970)',11],['(Recognized by Govt. of A.P. in G.O. Ms. No. 523 GA (Ser.Wel-I) Dept. dt. 25.11.2005) (Read with G.O.Ms.No.372 GAD dated 08.07.1986)',9]];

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
  const img=document.querySelector('header img');
  if(img?.naturalWidth){
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);
    ws.addRow([]).height=52;
    const px=w.map(x=>x*7+5),h=66,wd=h*c.width/c.height;
    let x=(px.reduce((a,b)=>a+b,0)-wd)/2,col=0;
    while(x>px[col]) x-=px[col++];
    ws.addImage(wb.addImage({base64:c.toDataURL(),extension:'png'}),{tl:{nativeCol:col,nativeColOff:Math.round(x*9525),nativeRow:0,nativeRowOff:0},ext:{width:wd,height:h}});
  }
  for(const [t,s] of LETTERHEAD) center(t,s,s>9);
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
