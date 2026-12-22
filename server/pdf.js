const PDFDocument=require('pdfkit');
const S=x=>String(x==null?'':x).replace(/[^\x09\x0a\x20-\x7e\xa0-\xff]/g,'?');
function table(doc,h,rows,W,ensure){const n=h.length,len=h.map((x,i)=>Math.max(String(x).length,4,...rows.slice(0,80).map(r=>String(r[i]==null?'':r[i]).length))),tot=len.reduce((a,b)=>a+b,0);let cw=len.map(l=>Math.max(34,W*l/tot));const k=W/cw.reduce((a,b)=>a+b,0);cw=cw.map(x=>x*k);
 const row=(cells,head)=>{ensure(18);const y=doc.y;let x=42;if(head)doc.rect(42,y-2,W,15).fill('#eef3f7');doc.fillColor(head?'#16243e':'#222').font(head?'Helvetica-Bold':'Helvetica').fontSize(8);
  cells.forEach((c,i)=>{doc.text(S(c),x+3,y,{width:cw[i]-6,height:12,ellipsis:true,lineBreak:false,align:i?'right':'left'});x+=cw[i]});doc.y=y+14;doc.moveTo(42,doc.y-1).lineTo(42+W,doc.y-1).lineWidth(.3).strokeColor('#dddddd').stroke()};
 row(h,true);rows.forEach(r=>{if(doc.y+18>doc.page.height-50){doc.addPage();row(h,true)}row(r,false)});doc.moveDown(.5);doc.x=42;doc.fillColor('#222')}
module.exports=function makePdf(r){return new Promise((res,rej)=>{const doc=new PDFDocument({size:'A4',margin:42,info:{Title:S(r.title),Producer:'Brainford Analytics'}}),ch=[];doc.on('data',c=>ch.push(c));doc.on('end',()=>res(Buffer.concat(ch)));doc.on('error',rej);
 try{const W=doc.page.width-84,ensure=h=>{if(doc.y+h>doc.page.height-50)doc.addPage()};
  doc.rect(0,0,doc.page.width,36).fill('#16243e');doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(14).text('Brainford Analytics',42,11);doc.rect(0,36,doc.page.width,3).fill('#20a7c9');
  doc.fillColor('#16243e').font('Helvetica-Bold').fontSize(20).text(S(r.title),42,58,{width:W});doc.font('Helvetica').fontSize(9).fillColor('#777777').text('Generated '+new Date().toLocaleString(),42,doc.y+2,{width:W});doc.moveDown();doc.fillColor('#222222');
  (r.blocks||[]).forEach(b=>{doc.x=42;
   if(b.t==='h'){ensure(40);doc.moveDown(.6).font('Helvetica-Bold').fontSize(13).fillColor('#004d6e').text(S(b.x),{width:W});doc.fillColor('#222222').font('Helvetica').fontSize(10)}
   else if(b.t==='p'){doc.font('Helvetica').fontSize(10).text(S(b.x),{width:W});doc.moveDown(.4)}
   else if(b.t==='li'){doc.font('Helvetica').fontSize(10).text('\u2022 '+S(b.x),{width:W,indent:8})}
   else if(b.t==='kv'){(b.x||[]).forEach(k=>{doc.font('Helvetica-Bold').fontSize(10).text(S(k[0])+': ',{continued:true,width:W}).font('Helvetica').text(S(k[1]))});doc.moveDown(.4)}
   else if(b.t==='img'){try{const img=Buffer.from(String(b.x).split(',')[1],'base64'),h=W*(b.ar||.35);ensure(h+10);const y=doc.y;doc.image(img,42,y,{width:W});doc.y=y+h+8}catch(e){}}
   else if(b.t==='tb'){table(doc,b.h||[],b.r||[],W,ensure)}});
  doc.end()}catch(e){rej(e)}})};
