const fs=require('fs'),os=require('os'),path=require('path'),{spawn}=require('child_process'),src=require('../sources');
function runProc(cmd,args,cwd){return new Promise(res=>{let out='',err='';const p=spawn(cmd,args,{cwd,windowsHide:true,env:{PATH:process.env.PATH,HOME:cwd,LANG:'C.UTF-8',PYTHONDONTWRITEBYTECODE:'1'}});
 const t=setTimeout(()=>{p.kill('SIGKILL');err+='\nStopped after 60 seconds.'},60000);
 p.stdout.on('data',d=>{if(out.length<200000)out+=d});p.stderr.on('data',d=>{if(err.length<200000)err+=d});
 p.on('error',x=>{clearTimeout(t);res({missing:x.code==='ENOENT',out,err:x.message})});p.on('close',c=>{clearTimeout(t);res({code:c,out,err})})})}
async function run({lang,code,files,primary}){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bf-'));
 try{const man={},list=Array.isArray(files)?files:[];
  list.forEach(f=>{const n=path.basename(String(f.file));if(n==='script.py'||n==='script.R'||n==='datasets.json')return;fs.writeFileSync(path.join(dir,n),String(f.csv));man[f.name]=n});
  fs.writeFileSync(path.join(dir,'data.csv'),list[primary||0]?String(list[primary||0].csv):'');fs.writeFileSync(path.join(dir,'datasets.json'),JSON.stringify(man));
  const py=lang==='py',file=py?'script.py':'script.R';fs.writeFileSync(path.join(dir,file),String(code));
  const cands=py?[['python3',[file]],['python',[file]]]:[['Rscript',[file]]];let r=null;
  for(const [c,a] of cands){const x=await runProc(c,a,dir);if(!x.missing){r=x;break}}
  if(!r)return{err:py?'Python was not found on the server.':'Rscript was not found on the server.'};
  const rd=(n,enc)=>{try{return fs.statSync(path.join(dir,n)).size<5e6?fs.readFileSync(path.join(dir,n),enc):null}catch(x){return null}};
  const oc=rd('output.csv','utf8'),png=rd('plot.png');if(oc)try{r.outCsv=src.toCsv(src.parseCsv(oc))}catch(x){}if(png)r.img='data:image/png;base64,'+png.toString('base64');return r}
 finally{fs.rmSync(dir,{recursive:true,force:true})}}
async function check(){const t=async(c,a)=>{const r=await runProc(c,a,os.tmpdir());return r.missing?null:(r.out+r.err).trim()},out=[];let py=null,pc=null;
 for(const c of['python3','python']){py=await t(c,['--version']);if(py){pc=c;break}}out.push(py?'Python: '+py:'Python: not installed on the server.');
 if(py){const m=await t(pc,['-c','import pandas,numpy;print("pandas",pandas.__version__,"numpy",numpy.__version__)']);out.push(m&&m.startsWith('pandas')?'Packages: '+m:'Packages: pandas and numpy are not installed on the server.')}
 const r=await t('Rscript',['--version']);out.push(r?'R: '+r.split('\n')[0]:'R: not installed on the server.');return{text:out.join('\n')}}
module.exports={run,check};
