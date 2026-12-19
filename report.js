const D=require('docx');
const E=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function pdfHtml(r){
 const body=r.blocks.map(b=>b.t==='h'?`<h2>${E(b.x)}</h2>`:b.t==='p'?`<p>${E(b.x)}</p>`:b.t==='li'?`<ul><li>${E(b.x)}</li></ul>`:b.t==='kv'?`<div>${b.x.map(k=>`<span class="kv"><small>${E(k[0])}</small><b>${E(k[1])}</b></span>`).join('')}</div>`:b.t==='img'?`<img src="${b.x}">`:`<table><tr>${b.h.map(h=>`<th>${E(h)}</th>`).join('')}</tr>${b.r.map(x=>`<tr>${x.map(c=>`<td>${E(c)}</td>`).join('')}</tr>`).join('')}</table>`).join('');
 return `<!doctype html><meta charset="utf-8"><style>body{font:12px/1.5 Arial,sans-serif;color:#222;margin:0}.bar{background:#16243e;color:#fff;font:700 18px Arial;padding:10px 14px;border-bottom:4px solid #00accc}h1{color:#16243e;font-size:22px;margin:16px 0 2px}h2{color:#004d6e;font-size:15px;margin:18px 0 6px}.m{color:#777;font-size:10px}table{border-collapse:collapse;width:100%;margin:8px 0;font-size:9.5px}th,td{border-bottom:1px solid #ddd;padding:3px 6px;text-align:right}th:first-child,td:first-child{text-align:left}th{background:#eef3f7;color:#16243e}.kv{display:inline-block;margin:3px 8px 3px 0;padding:5px 10px;border-left:4px solid #00accc;background:#f3f6f9}.kv small{display:block;font-size:9px;color:#666}img{width:100%;margin:6px 0}ul{margin:2px 0;padding-left:20px}tr{page-break-inside:avoid}</style><div class="bar">Brainford Analytics</div><h1>${E(r.title)}</h1><p class="m">Generated ${new Date().toLocaleString()}</p>${body}`;
}
const cell=(t,b)=>new D.TableCell({children:[new D.Paragraph({children:[new D.TextRun({text:String(t),bold:b,size:18})]})]});
function mkdocx(r){
 const ch=[new D.Paragraph({text:r.title,heading:D.HeadingLevel.TITLE}),new D.Paragraph({children:[new D.TextRun({text:'Brainford Analytics - '+new Date().toLocaleString(),color:'777777',size:18})]})];
 r.blocks.forEach(b=>{
  if(b.t==='h')ch.push(new D.Paragraph({text:b.x,heading:D.HeadingLevel.HEADING_2}));
  else if(b.t==='p')ch.push(new D.Paragraph({text:b.x}));
  else if(b.t==='li')ch.push(new D.Paragraph({text:b.x,bullet:{level:0}}));
  else if(b.t==='kv')b.x.forEach(k=>ch.push(new D.Paragraph({children:[new D.TextRun({text:k[0]+': ',bold:true}),new D.TextRun(String(k[1]))]})));
  else if(b.t==='img')ch.push(new D.Paragraph({children:[new D.ImageRun({type:'png',data:Buffer.from(b.x.split(',')[1],'base64'),transformation:{width:560,height:Math.round(560*(b.ar||.346))}})]}));
  else if(b.t==='tb')ch.push(new D.Table({width:{size:100,type:D.WidthType.PERCENTAGE},rows:[new D.TableRow({tableHeader:true,children:b.h.map(x=>cell(x,true))}),...b.r.map(x=>new D.TableRow({children:x.map(c=>cell(c,false))}))]}),new D.Paragraph(''));
 });
 return D.Packer.toBuffer(new D.Document({sections:[{children:ch}]}));
}
module.exports={pdfHtml,mkdocx};
