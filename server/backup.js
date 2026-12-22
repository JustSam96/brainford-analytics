const fs=require('fs'),path=require('path'),crypto=require('crypto');
const FILES=['users.json','store-bi.json','store-cmt.json','connections.json','mail.json','audit.log'],ID=/^\d{14}-(auto|manual|pre-restore)$/;
module.exports=function(DATA,o){const B=path.join(DATA,'backups'),keep=o.keep||14,sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'),names=()=>FILES.concat(o.keyFile?['secret.key']:[]);
 function list(){let l=[];try{l=fs.readdirSync(B).filter(x=>ID.test(x)).map(id=>{try{const m=JSON.parse(fs.readFileSync(path.join(B,id,'manifest.json'),'utf8'));m.size=Object.keys(m.files).reduce((s,n)=>{try{return s+fs.statSync(path.join(B,id,n)).size}catch(e){return s}},0);return m}catch(e){return null}}).filter(Boolean)}catch(e){}return l.sort((a,b)=>a.id<b.id?1:-1)}
 function prune(){const l=list();l.filter(x=>x.label==='auto').slice(keep).concat(l.filter(x=>x.label==='manual').slice(30),l.filter(x=>x.label==='pre-restore').slice(5)).forEach(x=>fs.rmSync(path.join(B,x.id),{recursive:true,force:true}))}
 function create(label){const stamp=new Date().toISOString().replace(/[-:T]/g,'').slice(0,14);let id=stamp+'-'+label,n=0;while(fs.existsSync(path.join(B,id))){n++;const t=String(+stamp+n);id=t+'-'+label}
  const d=path.join(B,id);fs.mkdirSync(d,{recursive:true,mode:0o700});const man={id,at:new Date().toISOString(),label,files:{}};
  names().forEach(n=>{const f=path.join(DATA,n);if(fs.existsSync(f)){fs.copyFileSync(f,path.join(d,n));man.files[n]=sha(f)}});fs.writeFileSync(path.join(d,'manifest.json'),JSON.stringify(man));prune();return man}
 function verify(id){if(!ID.test(id))throw new Error('Unknown backup.');const d=path.join(B,id);let m;try{m=JSON.parse(fs.readFileSync(path.join(d,'manifest.json'),'utf8'))}catch(e){throw new Error('That backup is missing or damaged.')}
  Object.keys(m.files).forEach(n=>{if(!names().concat(['secret.key']).includes(n)||sha(path.join(d,n))!==m.files[n])throw new Error('Backup check failed: "'+n+'" has been changed or damaged, so it was not restored.')});return m}
 function restore(id){const m=verify(id);create('pre-restore');/* the audit log is never rolled back by a restore */
  Object.keys(m.files).filter(n=>n!=='audit.log').forEach(n=>{const t=path.join(DATA,n)+'.restore';fs.copyFileSync(path.join(B,id,n),t);fs.renameSync(t,path.join(DATA,n))});
  FILES.filter(n=>n!=='audit.log').forEach(n=>{if(!m.files[n]){try{fs.rmSync(path.join(DATA,n))}catch(e){}}});return m}
 function zipTo(id,out){verify(id);const archiver=require('archiver'),a=archiver('zip',{zlib:{level:6}});a.pipe(out);a.directory(path.join(B,id),'brainford-backup-'+id);a.finalize();return a}
 return{create,list,restore,verify,zipTo,prune}};
