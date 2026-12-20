const {app,BrowserWindow,ipcMain,dialog,shell,safeStorage,Notification}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os'),{spawn}=require('child_process');
const {pdfHtml,mkdocx}=require('./report');
/* Sessions and roles: every channel needs a minimum role (Gamma 0, Alpha 1, Admin 2; -1 = no sign-in needed) */
let sess=null;const LVL={Gamma:0,Alpha:1,Admin:2};
const NEED={'mail:get':2,'mail:save':2,'mail:test':2,'cmt:list':0,'cmt:add':0,'cmt:del':0,'audit:log':0,'audit:list':2,'auth:state':-1,'auth:login':-1,'auth:setup':-1,'auth:logout':0,'store:get':0,'report:export':0,'app:notify':0,'app:login:get':0,'store:set':1,'conn:list':1,'conn:save':1,'conn:delete':1,'db:query':1,'script:run':1,'script:check':1,'src:excel':1,'src:url':1,'src:gsheet':1,'file:pick':1,'app:login:set':1,'auth:list':2,'auth:save':2,'auth:delete':2};
const AUD=new Set(['auth:login','auth:setup','auth:logout','auth:save','auth:delete','db:query','script:run','src:excel','src:url','src:gsheet','report:export','conn:save','conn:delete','app:login:set','audit:log','mail:save','mail:test','cmt:add','cmt:del']);
const af=()=>path.join(app.getPath('userData'),'audit.log');
let lastH=null;
const recHash=r=>crypto.createHash('sha256').update([r.p,r.t,r.u,r.ch,r.ok,r.d].join('|')).digest('hex');
function audit(ch,u,ok,d){try{if(lastH===null){try{const L=fs.readFileSync(af(),'utf8').trim().split('\n');lastH=L[0]?JSON.parse(L[L.length-1]).h:''}catch(e){lastH=''}}
 const r={t:new Date().toISOString(),u:u||'',ch,ok:!!ok,d:String(d||'').replace(/\s+/g,' ').slice(0,300),p:lastH};r.h=recHash(r);fs.appendFileSync(af(),JSON.stringify(r)+'\n');lastH=r.h}catch(e){}}
const describe=(ch,a,r)=>{try{if(ch==='db:query')return (a.cfg.engine||'')+' '+(a.cfg.connName||a.cfg.host||a.cfg.file||'')+': '+a.sql;if(ch==='script:run')return a.lang+', '+(a.files||[]).length+' dataset(s)';if(ch==='src:url')return a.url;if(ch==='src:excel')return 'Excel import';if(ch==='src:gsheet')return 'Google Sheet '+a.sheet;if(ch==='report:export')return a.fmt+': '+a.title+(a.auto?' (scheduled)':'')+(a.to&&a.to.length?' emailed to '+a.to.join(','):'');if(ch==='mail:test')return String(a&&a.to);if(ch==='cmt:add'||ch==='cmt:del')return String(a.dash);if(ch==='conn:save')return a.name;if(ch==='auth:save')return a.name+' as '+a.role;if(ch==='audit:log')return a.action+': '+a.detail;if(ch==='app:login:set')return String(a);if(typeof a==='string')return a;if(a&&a.name)return a.name}catch(e){}return ''};
const _h=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(ch,fn)=>_h(ch,async(e,a)=>{const n=NEED[ch],u0=sess&&sess.name;
 if(n===undefined||(n>=0&&(!sess||LVL[sess.role]<n))){if(AUD.has(ch))audit(ch,u0,false,'denied');return {error:'Not allowed for your role.'}}
 const r=await fn(e,a);if(AUD.has(ch))audit(ch,(sess&&sess.name)||u0||(a&&a.name)||'',!(r&&r.error),describe(ch,a,r));return r});
function createWindow(){
 const w=new BrowserWindow({width:1360,height:900,minWidth:900,backgroundColor:'#16243e',title:'Brainford Analytics',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 w.loadFile(path.join(__dirname,'renderer','index.html'));
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 w.webContents.on('will-navigate',e=>e.preventDefault());
}
app.whenReady().then(()=>{createWindow();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});

/* Databases, files and web sources */
const src=require('./sources'),crypto=require('crypto'),http=require('http');
const wrap=f=>async(e,a)=>{try{return await f(e,a)}catch(x){return {error:x.message}}};
ipcMain.handle('db:query',wrap((e,{cfg,sql})=>{
 if(cfg.connName){const c=cread().find(x=>x.name===cfg.connName);if(!c)throw new Error('Saved connection "'+cfg.connName+'" was not found.');cfg={...c,pw:dec(c.pw),ro:cfg.ro!==false}}
 return src.dbQuery(cfg,sql)}));
ipcMain.handle('file:pick',async(e,k)=>{const s=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openFile'],filters:k==='xlsx'?[{name:'Excel',extensions:['xlsx']}]:[{name:'SQLite',extensions:['sqlite','sqlite3','db']},{name:'All files',extensions:['*']}]});return s.canceled?null:s.filePaths[0]});
ipcMain.handle('src:excel',wrap(async(e,a)=>{const s=await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender),{properties:['openFile'],filters:[{name:'Excel workbook (.xlsx)',extensions:['xlsx']}]});if(s.canceled)return {canceled:true};return src.readExcel(s.filePaths[0],a.sheet)}));
ipcMain.handle('src:url',wrap(async(e,a)=>({csv:await src.fetchText(a.url,a.token)})));
async function gsheet(a){
 if(!a.clientId||!a.clientSecret||!a.sheet)throw new Error('Enter the client ID, client secret and sheet link.');
 const m=/\/d\/([\w-]+)/.exec(a.sheet),id=m?m[1]:a.sheet.trim(),verifier=crypto.randomBytes(32).toString('base64url'),state=crypto.randomBytes(8).toString('hex');
 let redirect;
 const code=await new Promise((res,rej)=>{
  const t=setTimeout(()=>{srv.close();rej(new Error('Sign-in timed out.'))},180000);
  const srv=http.createServer((q,s)=>{const u=new URL(q.url,'http://127.0.0.1');if(u.pathname!=='/cb'){s.statusCode=404;s.end();return}
   s.end('You can close this tab and return to Brainford Analytics.');clearTimeout(t);srv.close();
   const c=u.searchParams.get('code');u.searchParams.get('state')===state&&c?res(c):rej(new Error(u.searchParams.get('error')||'Sign-in was not completed.'))});
  srv.listen(0,'127.0.0.1',()=>{redirect='http://127.0.0.1:'+srv.address().port+'/cb';
   shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:a.clientId,redirect_uri:redirect,response_type:'code',scope:'https://www.googleapis.com/auth/spreadsheets.readonly',code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',state}))})});
 const tr=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code,client_id:a.clientId,client_secret:a.clientSecret,redirect_uri:redirect,grant_type:'authorization_code',code_verifier:verifier})}).then(r=>r.json());
 if(!tr.access_token)throw new Error(tr.error_description||'Google did not grant access.');
 const H={Authorization:'Bearer '+tr.access_token},base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
 let range=a.range&&a.range.trim();
 if(!range){const meta=await fetch(base+'?fields=sheets.properties.title',{headers:H}).then(r=>r.json());if(meta.error)throw new Error(meta.error.message);range="'"+meta.sheets[0].properties.title.replace(/'/g,"''")+"'"}
 const v=await fetch(base+'/values/'+encodeURIComponent(range),{headers:H}).then(r=>r.json());
 if(v.error)throw new Error(v.error.message);
 return src.toCsv(v.values||[]);
}
ipcMain.handle('src:gsheet',wrap(async(e,a)=>({csv:await gsheet(a)})));
/* Saved connections (passwords encrypted with the operating system keychain) */
const cf=()=>path.join(app.getPath('userData'),'connections.json');
const cread=()=>{try{return JSON.parse(fs.readFileSync(cf(),'utf8'))}catch(e){return []}};
const dec=p=>{try{return p&&safeStorage.isEncryptionAvailable()?safeStorage.decryptString(Buffer.from(p,'base64')):''}catch(e){return ''}};
ipcMain.handle('conn:list',()=>cread().map(c=>({...c,pw:dec(c.pw)})));
ipcMain.handle('conn:save',wrap((e,c)=>{const can=safeStorage.isEncryptionAvailable(),l=cread().filter(x=>x.name!==c.name);l.push({...c,pw:c.pw&&can?safeStorage.encryptString(c.pw).toString('base64'):''});fs.writeFileSync(cf(),JSON.stringify(l,null,1));return {pwNotSaved:!!c.pw&&!can}}));
ipcMain.handle('conn:delete',(e,n)=>{fs.writeFileSync(cf(),JSON.stringify(cread().filter(x=>x.name!==n)));return true});

/* Python and R */
function runProc(cmd,args,cwd){return new Promise(res=>{
 let out='',err='';const p=spawn(cmd,args,{cwd,windowsHide:true});
 const t=setTimeout(()=>{p.kill();err+='\nStopped after 60 seconds.'},60000);
 p.stdout.on('data',d=>{if(out.length<200000)out+=d});p.stderr.on('data',d=>{if(err.length<200000)err+=d});
 p.on('error',x=>{clearTimeout(t);res({missing:x.code==='ENOENT',out,err:x.message})});
 p.on('close',c=>{clearTimeout(t);res({code:c,out,err})});
})}
ipcMain.handle('script:run',async(e,{lang,code,files,primary})=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bf-'));
 try{
  const man={},list=Array.isArray(files)?files:[];
  list.forEach(f=>{const n=path.basename(String(f.file));fs.writeFileSync(path.join(dir,n),String(f.csv));man[f.name]=n});
  fs.writeFileSync(path.join(dir,'data.csv'),list[primary||0]?String(list[primary||0].csv):'');
  fs.writeFileSync(path.join(dir,'datasets.json'),JSON.stringify(man));
  const py=lang==='py',file=py?'script.py':'script.R';fs.writeFileSync(path.join(dir,file),code);
  const cands=py?(process.platform==='win32'?[['python',[file]],['py',[file]]]:[['python3',[file]],['python',[file]]]):[['Rscript',[file]]];
  let r=null;
  for(const [c,a] of cands){const x=await runProc(c,a,dir);if(!x.missing){r=x;break}}
  if(!r)return {err:py?'Python was not found. Install Python 3 from python.org (on Windows tick "Add python.exe to PATH"), then run: pip install pandas numpy matplotlib':'Rscript was not found. Install R from cran.r-project.org.'};
  const rd=(n,enc)=>{try{return fs.statSync(path.join(dir,n)).size<5e6?fs.readFileSync(path.join(dir,n),enc):null}catch(x){return null}};
  const oc=rd('output.csv','utf8'),png=rd('plot.png');
  if(oc)try{r.outCsv=src.toCsv(src.parseCsv(oc))}catch(x){}
  if(png)r.img='data:image/png;base64,'+png.toString('base64');
  return r;
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
ipcMain.handle('script:check',wrap(async()=>{
 const t=async(c,a)=>{const r=await runProc(c,a,os.tmpdir());return r.missing?null:(r.out+r.err).trim()},out=[];
 let py=null,pc=null;for(const c of(process.platform==='win32'?['python','py']:['python3','python'])){py=await t(c,['--version']);if(py){pc=c;break}}
 out.push(py?'Python: '+py:'Python: not found. Install Python 3 from python.org.');
 if(py){const m=await t(pc,['-c','import pandas,numpy;print("pandas",pandas.__version__,"numpy",numpy.__version__)']);out.push(m&&m.startsWith('pandas')?'Packages: '+m:'Packages: pandas and numpy are missing. Run: '+pc+' -m pip install pandas numpy matplotlib')}
 const r=await t('Rscript',['--version']);out.push(r?'R: '+r.split('\n')[0]:'R: not found. Install R from cran.r-project.org.');
 return {text:out.join('\n')};
}));

/* PDF and Word reports */
ipcMain.handle('report:export',async(e,a)=>{
 try{
  const pdf=a.fmt==='pdf',base=a.title.replace(/[^\w ]+/g,'').trim().replace(/\s+/g,'-')+'-'+new Date().toISOString().slice(0,10);
  const s=a.auto?{filePath:(()=>{const d=path.join(app.getPath('documents'),'Brainford Reports');fs.mkdirSync(d,{recursive:true});return path.join(d,base+(pdf?'.pdf':'.docx'))})()}:await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender),{defaultPath:base+(pdf?'.pdf':'.docx'),filters:[pdf?{name:'PDF',extensions:['pdf']}:{name:'Word document',extensions:['docx']}]});
  if(s.canceled)return {canceled:true};
  let buf;
  if(pdf){
   const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bf-')),f=path.join(dir,'r.html');fs.writeFileSync(f,pdfHtml(a));
   const w=new BrowserWindow({show:false,webPreferences:{javascript:false,sandbox:true}});
   try{await w.loadFile(f);buf=await w.webContents.printToPDF({pageSize:'A4',printBackground:true,margins:{top:.5,bottom:.5,left:.5,right:.5}})}finally{w.destroy();fs.rmSync(dir,{recursive:true,force:true})}
  }else buf=await mkdocx(a);
  fs.writeFileSync(s.filePath,buf);
  const to=(Array.isArray(a.to)?a.to:[]).filter(x=>/^\S+@\S+\.\S+$/.test(x)).slice(0,20);let mailed=false,mailError;
  if(to.length){try{await sendMail({to,subject:'Brainford report: '+a.title,text:'Attached: '+a.title+' ('+new Date().toLocaleString()+').',attachments:[{filename:path.basename(s.filePath),content:buf}]});mailed=true}catch(x){mailError=x.message}}
  return {path:s.filePath,mailed,mailError};
 }catch(x){return {error:x.message}}
});

/* App storage (datasets, charts, dashboards) */
const sf=k=>path.join(app.getPath('userData'),'store-'+String(k).replace(/\W/g,'')+'.json');
ipcMain.handle('store:get',(e,k)=>{try{return JSON.parse(fs.readFileSync(sf(k),'utf8'))}catch(x){return null}});
ipcMain.handle('store:set',wrap((e,{key,value})=>{fs.writeFileSync(sf(key),JSON.stringify(value));return true}));

/* Accounts (scrypt-hashed passwords) and desktop integration */
const uf=()=>path.join(app.getPath('userData'),'users.json');
const uread=()=>{try{return JSON.parse(fs.readFileSync(uf(),'utf8'))}catch(e){return []}};
const hashPw=(pw,salt)=>crypto.scryptSync(String(pw),salt,32).toString('hex');
const mkUser=(name,pw,role)=>{const salt=crypto.randomBytes(16).toString('hex');return {name,role,salt,hash:hashPw(pw,salt)}};
const checkName=n=>{if(!/^[\w.@-]{2,40}$/.test(n||''))throw new Error('Username must be 2-40 letters, digits or . _ @ -');return n};
const checkPw=p=>{if(String(p||'').length<8)throw new Error('Password must be at least 8 characters.');return p};
ipcMain.handle('auth:state',()=>({setup:uread().length===0,user:sess&&{name:sess.name,role:sess.role,rls:sess.rls||[]}}));
ipcMain.handle('auth:setup',wrap((e,{name,pw})=>{if(uread().length)throw new Error('Already set up.');const u=mkUser(checkName(name),checkPw(pw),'Admin');fs.writeFileSync(uf(),JSON.stringify([u]));sess={name:u.name,role:u.role,rls:u.rls||[]};return sess}));
ipcMain.handle('auth:login',wrap((e,{name,pw})=>{const u=uread().find(x=>x.name.toLowerCase()===String(name).toLowerCase()),bad=new Error('Wrong username or password.');if(!u)throw bad;const a=Buffer.from(hashPw(pw,u.salt)),b=Buffer.from(u.hash);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))throw bad;sess={name:u.name,role:u.role,rls:u.rls||[]};return sess}));
ipcMain.handle('auth:logout',()=>{sess=null;return true});
ipcMain.handle('auth:list',wrap(()=>uread().map(u=>({name:u.name,role:u.role,rls:u.rls||[]}))));
ipcMain.handle('auth:save',wrap((e,{name,pw,role,rls})=>{checkName(name);const clean=Array.isArray(rls)?rls.slice(0,10).map(x=>({col:String(x.col).slice(0,60),val:String(x.val).slice(0,100)})):undefined;if(!LVL.hasOwnProperty(role))throw new Error('Unknown role.');const l=uread(),u=l.find(x=>x.name.toLowerCase()===name.toLowerCase());
 if(u){u.role=role;if(clean)u.rls=clean;if(pw){u.salt=crypto.randomBytes(16).toString('hex');u.hash=hashPw(checkPw(pw),u.salt)}}else{const nu=mkUser(name,checkPw(pw),role);nu.rls=clean||[];l.push(nu)}
 if(!l.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');fs.writeFileSync(uf(),JSON.stringify(l));if(sess&&sess.name.toLowerCase()===name.toLowerCase())sess.role=role;return true}));
ipcMain.handle('auth:delete',wrap((e,n)=>{if(sess.name===n)throw new Error('You cannot delete your own account.');const l=uread().filter(x=>x.name!==n);if(!l.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');fs.writeFileSync(uf(),JSON.stringify(l));return true}));
ipcMain.handle('app:notify',(e,a)=>{try{new Notification({title:String(a.title),body:String(a.body)}).show()}catch(x){}return true});
ipcMain.handle('app:login:get',()=>app.getLoginItemSettings().openAtLogin);
ipcMain.handle('app:login:set',(e,b)=>{app.setLoginItemSettings({openAtLogin:!!b});return true});

/* Audit log: tamper-evident (each record carries the hash of the one before it) */
ipcMain.handle('audit:log',()=>true);
ipcMain.handle('audit:list',wrap(()=>{let L=[];try{L=fs.readFileSync(af(),'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x))}catch(e){}
 let prev='',ok=true,bad=0;L.forEach((r,i)=>{if(ok&&(r.p!==prev||r.h!==recHash(r))){ok=false;bad=i+1}prev=r.h});
 return {rows:L.slice(-500),n:L.length,ok,bad}}));

/* Email delivery (SMTP password is encrypted with the operating system keychain) */
const mf=()=>path.join(app.getPath('userData'),'mail.json');
const mread=()=>{try{return JSON.parse(fs.readFileSync(mf(),'utf8'))}catch(e){return null}};
async function sendMail(o){const s=mread();if(!s||!s.host)throw new Error('Email is not set up. An Admin can add SMTP settings under Settings.');const nm=require('nodemailer');
 const tr=nm.createTransport({host:s.host,port:s.port,secure:s.mode==='ssl',requireTLS:s.mode!=='ssl',auth:s.user?{user:s.user,pass:dec(s.pw)}:undefined,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000});
 return tr.sendMail({from:s.from,to:o.to.join(', '),subject:o.subject,text:o.text,attachments:o.attachments})}
ipcMain.handle('mail:get',wrap(()=>{const s=mread()||{};return {host:s.host,port:s.port,mode:s.mode,user:s.user,from:s.from,hasPw:!!s.pw}}));
ipcMain.handle('mail:save',wrap((e,a)=>{const old=mread()||{};let pw=old.pw||'';
 if(a.pw){if(!safeStorage.isEncryptionAvailable())throw new Error('This computer cannot encrypt the password, so it will not be stored. Check that the operating system keychain is available.');pw=safeStorage.encryptString(String(a.pw)).toString('base64')}
 const host=String(a.host||'').trim(),from=String(a.from||'').trim();if(!host||!/^\S+@\S+\.\S+$/.test(from))throw new Error('Enter the SMTP server and a valid From address.');
 fs.writeFileSync(mf(),JSON.stringify({host,port:+a.port||587,mode:a.mode==='ssl'?'ssl':'starttls',user:String(a.user||'').trim(),from,pw}));return true}));
ipcMain.handle('mail:test',wrap(async(e,a)=>{const to=String((a&&a.to)||'').trim();if(!/^\S+@\S+\.\S+$/.test(to))throw new Error('Enter a valid address to send the test to.');await sendMail({to:[to],subject:'Brainford Analytics test email',text:'Your email settings work.'});return true}));
/* Dashboard comments: the author is always the signed-in user */
const cmf=()=>sf('cmt'),cmr=()=>{try{return JSON.parse(fs.readFileSync(cmf(),'utf8'))}catch(e){return {}}};
ipcMain.handle('cmt:list',()=>cmr());
ipcMain.handle('cmt:add',wrap((e,{dash,text})=>{const t=String(text||'').trim().slice(0,1000);if(!t||!dash)throw new Error('Write a comment first.');const c=cmr();(c[dash]=c[dash]||[]).push({id:crypto.randomBytes(5).toString('hex'),u:sess.name,t:new Date().toISOString(),x:t});c[dash]=c[dash].slice(-200);fs.writeFileSync(cmf(),JSON.stringify(c));return true}));
ipcMain.handle('cmt:del',wrap((e,{dash,id})=>{const c=cmr(),l=c[dash]||[],x=l.find(y=>y.id===id);if(!x)return true;if(x.u!==sess.name&&sess.role!=='Admin')throw new Error('You can only delete your own comments.');c[dash]=l.filter(y=>y.id!==id);fs.writeFileSync(cmf(),JSON.stringify(c));return true}));
