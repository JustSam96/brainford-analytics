const {app,BrowserWindow,ipcMain,dialog,shell,safeStorage,Notification}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os'),{spawn}=require('child_process');
const {pdfHtml,mkdocx}=require('./report');
/* Sessions and roles: every channel needs a minimum role (Gamma 0, Alpha 1, Admin 2; -1 = no sign-in needed) */
let sess=null;const LVL={Gamma:0,Alpha:1,Admin:2};
const NEED={'auth:state':-1,'auth:login':-1,'auth:setup':-1,'auth:logout':0,'store:get':0,'report:export':0,'app:notify':0,'app:login:get':0,'store:set':1,'conn:list':1,'conn:save':1,'conn:delete':1,'db:query':1,'script:run':1,'script:check':1,'src:excel':1,'src:url':1,'src:gsheet':1,'file:pick':1,'app:login:set':1,'auth:list':2,'auth:save':2,'auth:delete':2};
const _h=ipcMain.handle.bind(ipcMain);
ipcMain.handle=(ch,fn)=>_h(ch,(e,a)=>{const n=NEED[ch];if(n===undefined||(n>=0&&(!sess||LVL[sess.role]<n)))return {error:'Not allowed for your role.'};return fn(e,a)});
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
  fs.writeFileSync(s.filePath,buf);return {path:s.filePath};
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
ipcMain.handle('auth:state',()=>({setup:uread().length===0,user:sess&&{name:sess.name,role:sess.role}}));
ipcMain.handle('auth:setup',wrap((e,{name,pw})=>{if(uread().length)throw new Error('Already set up.');const u=mkUser(checkName(name),checkPw(pw),'Admin');fs.writeFileSync(uf(),JSON.stringify([u]));sess={name:u.name,role:u.role};return sess}));
ipcMain.handle('auth:login',wrap((e,{name,pw})=>{const u=uread().find(x=>x.name.toLowerCase()===String(name).toLowerCase()),bad=new Error('Wrong username or password.');if(!u)throw bad;const a=Buffer.from(hashPw(pw,u.salt)),b=Buffer.from(u.hash);if(a.length!==b.length||!crypto.timingSafeEqual(a,b))throw bad;sess={name:u.name,role:u.role};return sess}));
ipcMain.handle('auth:logout',()=>{sess=null;return true});
ipcMain.handle('auth:list',wrap(()=>uread().map(u=>({name:u.name,role:u.role}))));
ipcMain.handle('auth:save',wrap((e,{name,pw,role})=>{checkName(name);if(!LVL.hasOwnProperty(role))throw new Error('Unknown role.');const l=uread(),u=l.find(x=>x.name.toLowerCase()===name.toLowerCase());
 if(u){u.role=role;if(pw){u.salt=crypto.randomBytes(16).toString('hex');u.hash=hashPw(checkPw(pw),u.salt)}}else l.push(mkUser(name,checkPw(pw),role));
 if(!l.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');fs.writeFileSync(uf(),JSON.stringify(l));if(sess&&sess.name.toLowerCase()===name.toLowerCase())sess.role=role;return true}));
ipcMain.handle('auth:delete',wrap((e,n)=>{if(sess.name===n)throw new Error('You cannot delete your own account.');const l=uread().filter(x=>x.name!==n);if(!l.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');fs.writeFileSync(uf(),JSON.stringify(l));return true}));
ipcMain.handle('app:notify',(e,a)=>{try{new Notification({title:String(a.title),body:String(a.body)}).show()}catch(x){}return true});
ipcMain.handle('app:login:get',()=>app.getLoginItemSettings().openAtLogin);
ipcMain.handle('app:login:set',(e,b)=>{app.setLoginItemSettings({openAtLogin:!!b});return true});
