const fs=require('fs'),path=require('path'),os=require('os'),crypto=require('crypto');
const U=require('./util'),src=require('../sources'),{mkdocx}=require('../report'),makePdf=require('./pdf'),makeBackup=require('./backup'),scripts=require('./scripts');
const LVL={Gamma:0,Alpha:1,Admin:2};
const NEED={'auth:state':-1,'auth:login':-1,'auth:setup':-1,'auth:logout':0,'auth:passwd':0,'auth:totp:begin':0,'auth:totp:enable':0,'auth:totp:disable':0,'auth:list':2,'auth:save':2,'auth:delete':2,
 'store:get':0,'store:rev':0,'store:patch':1,'cmt:list':0,'cmt:add':0,'cmt:del':0,'audit:log':0,'audit:list':2,
 'conn:list':1,'conn:save':2,'conn:delete':2,'db:query':1,'script:run':1,'script:check':1,'src:url':1,'src:upload':1,'src:gsheet':1,
 'report:export':0,'report:list':1,'report:link':1,'mail:get':2,'mail:save':2,'mail:test':2,'backup:list':2,'backup:create':2,'backup:restore':2,'backup:link':2,
 'app:notify':0,'app:login:get':0,'app:login:set':0,'file:pick':0};
const AUD=new Set(['auth:login','auth:setup','auth:logout','auth:passwd','auth:totp:enable','auth:totp:disable','auth:save','auth:delete','store:patch','db:query','script:run','src:url','src:upload','report:export','conn:save','conn:delete','mail:save','mail:test','cmt:add','cmt:del','audit:log','backup:create','backup:restore','backup:link','report:link']);
const ARR=['ds','ch','db','q','rp','al','mt','nb','wf'],MAPS=['fin','hist'],BADK=/^(__proto__|constructor|prototype)$/,EMAIL=/^\S+@\S+\.\S+$/;
module.exports=function createCore(opt){
 const env=Object.assign({},process.env,opt.env||{}),DATA=opt.dataDir,F=n=>path.join(DATA,n);
 const ALLOW_SCRIPTS=env.BF_ALLOW_SCRIPTS==='1',ALLOW_URL=env.BF_ALLOW_URL!=='0',ALLOW_PRIVATE=env.BF_ALLOW_PRIVATE_URLS==='1',MAXF=+env.BF_LOGIN_MAX||5,LOCK=+env.BF_LOCK_MS||15*60000,IDLE=(+env.BF_IDLE_HOURS||12)*3600e3,ABS=(+env.BF_SESSION_DAYS||7)*864e5;
 [DATA,F('reports'),F('backups'),F('sqlite')].forEach(d=>fs.mkdirSync(d,{recursive:true,mode:0o700}));
 const K=U.keyFrom(DATA),key=K.key,backup=makeBackup(DATA,{keyFile:K.file,keep:+env.BF_BACKUP_KEEP||14});
 let users,store,cmts,sessions,lastH=null;
 const load=()=>{users=U.readJson(F('users.json'),[]);store=U.readJson(F('store-bi.json'),{rev:0,data:{}});cmts=U.readJson(F('store-cmt.json'),{});sessions=U.readJson(F('sessions.json'),{})};load();
 const saveUsers=()=>U.atomicWrite(F('users.json'),JSON.stringify(users)),saveSessions=()=>U.atomicWrite(F('sessions.json'),JSON.stringify(sessions)),saveStore=()=>U.atomicWrite(F('store-bi.json'),JSON.stringify(store));
 const setupToken=env.BF_SETUP_TOKEN||crypto.randomBytes(5).toString('hex');
 /* audit log: each record carries the hash of the one before it */
 const recHash=r=>U.sha([r.p,r.t,r.u,r.ch,r.ok,r.d].join('|'));
 function audit(ch,u,ok,d){try{if(lastH===null){try{const L=fs.readFileSync(F('audit.log'),'utf8').trim().split('\n');lastH=L[0]?JSON.parse(L[L.length-1]).h:''}catch(e){lastH=''}}
  const r={t:new Date().toISOString(),u:u||'',ch,ok:!!ok,d:String(d||'').replace(/\s+/g,' ').slice(0,300),p:lastH};r.h=recHash(r);fs.appendFileSync(F('audit.log'),JSON.stringify(r)+'\n',{mode:0o600});lastH=r.h}catch(e){}}
 const describe=(ch,a,r,ctx)=>{try{if(ch==='db:query')return (a.cfg&&a.cfg.connName||'')+': '+a.sql;if(ch==='script:run')return a.lang+', '+(a.files||[]).length+' dataset(s)';if(ch==='src:url')return a.url;if(ch==='src:upload')return 'Excel upload';
  if(ch==='report:export')return a.fmt+': '+a.title+(a.auto?' (saved on server)':'')+(a.to&&a.to.length?' emailed to '+a.to.join(','):'');if(ch==='conn:save'||ch==='conn:delete')return typeof a==='string'?a:a.name;if(ch==='auth:save')return a.name+' as '+a.role;if(ch==='auth:delete')return String(a);
  if(ch==='auth:login'||ch==='auth:setup')return String(a.name||'')+' from '+ctx.ip;if(ch==='audit:log')return a.action+': '+a.detail;if(ch==='store:patch')return (a.ops||[]).length+' change(s)';if(ch==='mail:test')return String(a&&a.to);if(ch==='cmt:add'||ch==='cmt:del')return String(a.dash);
  if(ch==='backup:create'||ch==='backup:restore'||ch==='backup:link')return String(a&&a.id||'');if(ch==='report:link')return String(a&&a.name)}catch(e){}return ''};
 /* sessions */
 const pub=u=>({name:u.name,role:u.role,rls:u.rls||[],totp:!!(u.totp&&u.totp.on)});
 function newSession(name){const sid=crypto.randomBytes(32).toString('hex');sessions[U.sha(sid)]={u:name,c:Date.now(),l:Date.now()};saveSessions();return sid}
 function sessionUser(sid){if(!sid)return null;const h=U.sha(sid),s=sessions[h];if(!s)return null;const now=Date.now();if(now-s.l>IDLE||now-s.c>ABS){delete sessions[h];saveSessions();return null}
  const u=users.find(x=>x.name===s.u);if(!u){delete sessions[h];saveSessions();return null}if(now-s.l>60000){s.l=now;saveSessions()}return pub(u)}
 const dropSessions=(name,except)=>{Object.keys(sessions).forEach(h=>{if(sessions[h].u===name&&h!==except)delete sessions[h]});saveSessions()};
 const fails=new Map(),ipFails=new Map();
 function failure(k,ip){const x=fails.get(k)||{n:0,until:0};x.n++;if(x.n>=MAXF){x.until=Date.now()+LOCK;x.n=0}fails.set(k,x);const y=ipFails.get(ip)||{n:0,t:Date.now()};if(Date.now()-y.t>LOCK){y.n=0;y.t=Date.now()}y.n++;ipFails.set(ip,y);throw new Error('Wrong username, password or code.')}
 function totpCheck(u,code){const s=U.dec(key,u.totp.secret),now=Math.floor(Date.now()/30000);for(let d=-1;d<=1;d++){const c=now+d;if(c>(u.totp.last||0)&&U.hotp(s,c)===String(code||'').trim()){u.totp.last=c;saveUsers();return true}}return false}
 const checkName=n=>{if(!/^[\w.@-]{2,40}$/.test(n||''))throw new Error('Username must be 2-40 letters, digits or . _ @ -');return n},checkPw=p=>{if(String(p||'').length<8)throw new Error('Password must be at least 8 characters.');return p};
 const mkUser=(name,pw,role)=>{const salt=crypto.randomBytes(16).toString('hex');return{name,role,salt,hash:U.hashPw(pw,salt),rls:[],totp:null}};
 const cleanRls=r=>Array.isArray(r)?r.slice(0,10).map(x=>({col:String(x.col).slice(0,60),val:String(x.val).slice(0,100)})):undefined;
 /* what each role may see of the shared store (enforced here, not in the browser) */
 function rlsCsv(csv,rules){if(!rules.length)return csv;const L=String(csv).split(/\r?\n/),h=L[0].split(',').map(x=>x.trim()),ix=rules.map(r=>h.indexOf(r.col));if(ix.some(i=>i<0))return L[0];return [L[0]].concat(L.slice(1).filter(l=>{const c=l.split(',');return rules.every((r,k)=>(c[ix[k]]||'').trim()===r.val)})).join('\n')}
 function viewFor(u){const d=store.data;if(LVL[u.role]>=1)return d;return{ch:d.ch||[],db:d.db||[],mt:d.mt||[],ds:(d.ds||[]).map(s=>Object.assign({},s,{live:null,csv:rlsCsv(s.csv,u.rls||[])}))}}
 const conns=()=>U.readJson(F('connections.json'),[]),safeName=t=>String(t).replace(/[^\w ]+/g,'').trim().replace(/\s+/g,'-').slice(0,80)||'report';
 const dl=new Map();function mkLink(o,user){const t=crypto.randomBytes(24).toString('hex');dl.set(t,Object.assign({u:user.name,exp:Date.now()+12e4},o));return '/dl/'+t}
 function takeDownload(tok,user){const d=dl.get(tok);dl.delete(tok);if(!d||d.exp<Date.now()||!user||d.u!==user.name)return null;return d}
 const mread=()=>U.readJson(F('mail.json'),null);
 async function sendMail(o){const s=mread();if(!s||!s.host)throw new Error('Email is not set up. An Admin can add the mail server under Settings.');const nm=require('nodemailer');
  const tr=nm.createTransport({host:s.host,port:s.port,secure:s.mode==='ssl',requireTLS:s.mode!=='ssl',auth:s.user?{user:s.user,pass:U.dec(key,s.pw)}:undefined,connectionTimeout:15000,greetingTimeout:15000,socketTimeout:30000});
  return tr.sendMail({from:s.from,to:o.to.join(', '),subject:o.subject,text:o.text,attachments:o.attachments})}
 const H={};
 /* sign-in */
 H['auth:state']=(a,ctx)=>({setup:users.length===0,user:ctx.user||null,server:true,scripts:ALLOW_SCRIPTS});
 H['auth:setup']=(a,ctx)=>{if(users.length)throw new Error('Already set up.');const c=Buffer.from(String(a.code||'')),t=Buffer.from(setupToken);if(c.length!==t.length||!crypto.timingSafeEqual(c,t))throw new Error('The setup code is wrong. It is printed in the server log when the server starts.');
  const u=mkUser(checkName(a.name),checkPw(a.pw),'Admin');users.push(u);saveUsers();ctx.setSession(newSession(u.name));return pub(u)};
 H['auth:login']=(a,ctx)=>{const name=String(a.name||'').trim(),k=ctx.ip+'|'+name.toLowerCase(),f=fails.get(k),y=ipFails.get(ctx.ip);
  if((f&&f.until>Date.now())||(y&&Date.now()-y.t<=LOCK&&y.n>=MAXF*6))throw new Error('Too many failed attempts. Try again in a few minutes.');
  const u=users.find(x=>x.name.toLowerCase()===name.toLowerCase()),h=Buffer.from(U.hashPw(a.pw,u?u.salt:'0'.repeat(32))),g=u?Buffer.from(u.hash):Buffer.alloc(h.length);
  if(!u||h.length!==g.length||!crypto.timingSafeEqual(h,g))return failure(k,ctx.ip);
  if(u.totp&&u.totp.on){if(!a.code)return{need2fa:true};if(!totpCheck(u,a.code))return failure(k,ctx.ip)}
  fails.delete(k);ctx.setSession(newSession(u.name));return pub(u)};
 H['auth:logout']=(a,ctx)=>{if(ctx.sid){delete sessions[U.sha(ctx.sid)];saveSessions()}ctx.clearSession();return true};
 H['auth:passwd']=(a,ctx)=>{const u=users.find(x=>x.name===ctx.user.name),h=Buffer.from(U.hashPw(a.old,u.salt)),g=Buffer.from(u.hash);if(h.length!==g.length||!crypto.timingSafeEqual(h,g))throw new Error('The current password is wrong.');
  u.salt=crypto.randomBytes(16).toString('hex');u.hash=U.hashPw(checkPw(a.pw),u.salt);saveUsers();dropSessions(u.name,ctx.sid?U.sha(ctx.sid):null);return true};
 H['auth:totp:begin']=(a,ctx)=>{const u=users.find(x=>x.name===ctx.user.name),s=U.b32(crypto.randomBytes(20));u.totp={pending:U.enc(key,s),on:false};saveUsers();return{secret:s,uri:'otpauth://totp/Brainford:'+encodeURIComponent(u.name)+'?secret='+s+'&issuer=Brainford&digits=6&period=30'}};
 H['auth:totp:enable']=(a,ctx)=>{const u=users.find(x=>x.name===ctx.user.name);if(!u.totp||!u.totp.pending)throw new Error('Start the setup first.');const s=U.dec(key,u.totp.pending),now=Math.floor(Date.now()/30000);
  for(let d=-1;d<=1;d++)if(U.hotp(s,now+d)===String(a.code||'').trim()){u.totp={secret:U.enc(key,s),on:true,last:now+d};saveUsers();return true}throw new Error('That code is not right. Check the time on your phone and try the next code.')};
 H['auth:totp:disable']=(a,ctx)=>{const u=users.find(x=>x.name===ctx.user.name),h=Buffer.from(U.hashPw(a.pw,u.salt)),g=Buffer.from(u.hash);if(h.length!==g.length||!crypto.timingSafeEqual(h,g))throw new Error('The password is wrong.');u.totp=null;saveUsers();return true};
 H['auth:list']=()=>users.map(pub);
 H['auth:save']=(a)=>{checkName(a.name);if(!LVL.hasOwnProperty(a.role))throw new Error('Unknown role.');const cl=cleanRls(a.rls),u=users.find(x=>x.name.toLowerCase()===a.name.toLowerCase());
  if(u){u.role=a.role;if(cl)u.rls=cl;if(a.reset2fa)u.totp=null;if(a.pw){u.salt=crypto.randomBytes(16).toString('hex');u.hash=U.hashPw(checkPw(a.pw),u.salt);dropSessions(u.name)}}else{const n=mkUser(a.name,checkPw(a.pw),a.role);n.rls=cl||[];users.push(n)}
  if(!users.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');saveUsers();return true};
 H['auth:delete']=(a,ctx)=>{const n=String(a);if(n===ctx.user.name)throw new Error('You cannot delete your own account.');const l=users.filter(x=>x.name!==n);if(!l.some(x=>x.role==='Admin'))throw new Error('At least one Admin is required.');users=l;saveUsers();dropSessions(n);return true};
 /* shared store */
 H['store:get']=(a,ctx)=>({rev:store.rev,data:viewFor(ctx.user)});
 H['store:rev']=()=>({rev:store.rev});
 H['store:patch']=(a)=>{const ops=a.ops;if(!Array.isArray(ops)||ops.length>5000)throw new Error('Bad request.');
  ops.forEach(op=>{if(!op||typeof op!=='object')throw new Error('Bad request.');if(ARR.includes(op.c)){if(op.o==='put'){if(!op.v||typeof op.v!=='object'||typeof op.v.id!=='string')throw new Error('Bad request.')}else if(op.o!=='del'||typeof op.id!=='string')throw new Error('Bad request.')}else if(MAPS.includes(op.c)){if(typeof op.k!=='string'||BADK.test(op.k)||(op.o!=='putk'&&op.o!=='delk'))throw new Error('Bad request.')}else throw new Error('Bad request.')});
  const d=store.data;ops.forEach(op=>{if(ARR.includes(op.c)){const l=d[op.c]=d[op.c]||[];if(op.o==='put'){const i=l.findIndex(x=>x.id===op.v.id);if(i<0)l.push(op.v);else l[i]=op.v}else d[op.c]=l.filter(x=>x.id!==op.id)}else{const m=d[op.c]=d[op.c]||{};if(op.o==='putk')m[op.k]=op.v;else delete m[op.k]}});
  store.rev++;saveStore();return{rev:store.rev,base:store.rev-1}};
 /* comments: the author is always the signed-in user */
 H['cmt:list']=()=>cmts;
 H['cmt:add']=(a,ctx)=>{const t=String(a.text||'').trim().slice(0,1000);if(!t||!a.dash)throw new Error('Write a comment first.');const l=cmts[a.dash]=cmts[a.dash]||[];l.push({id:crypto.randomBytes(5).toString('hex'),u:ctx.user.name,t:new Date().toISOString(),x:t});cmts[a.dash]=l.slice(-200);U.atomicWrite(F('store-cmt.json'),JSON.stringify(cmts));return true};
 H['cmt:del']=(a,ctx)=>{const l=cmts[a.dash]||[],x=l.find(y=>y.id===a.id);if(!x)return true;if(x.u!==ctx.user.name&&ctx.user.role!=='Admin')throw new Error('You can only delete your own comments.');cmts[a.dash]=l.filter(y=>y.id!==a.id);U.atomicWrite(F('store-cmt.json'),JSON.stringify(cmts));return true};
 H['audit:log']=()=>true;
 H['audit:list']=()=>{let L=[];try{L=fs.readFileSync(F('audit.log'),'utf8').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x))}catch(e){}let prev='',ok=true,bad=0;L.forEach((r,i)=>{if(ok&&(r.p!==prev||r.h!==recHash(r))){ok=false;bad=i+1}prev=r.h});return{rows:L.slice(-500),n:L.length,ok,bad}};
 /* databases: only connections an Admin has saved, always read-only */
 H['conn:list']=(a,ctx)=>conns().map(c=>LVL[ctx.user.role]>=2?{name:c.name,engine:c.engine,host:c.host,port:c.port,db:c.db,user:c.user,ssl:c.ssl,file:c.file,ro:true,hasPw:!!c.pw}:{name:c.name,engine:c.engine});
 H['conn:save']=(a)=>{const name=String(a.name||'').trim().slice(0,60);if(!name)throw new Error('Give the connection a name.');if(!['pg','my','ms','sq'].includes(a.engine))throw new Error('Unknown database type.');const l=conns(),old=l.find(x=>x.name===name),o={name,engine:a.engine,host:String(a.host||'').slice(0,200),port:String(a.port||''),db:String(a.db||'').slice(0,100),user:String(a.user||'').slice(0,100),ssl:!!a.ssl,file:a.engine==='sq'?path.basename(String(a.file||'')):'',pw:a.pw?U.enc(key,a.pw):(old?old.pw:'')};
  U.atomicWrite(F('connections.json'),JSON.stringify(l.filter(x=>x.name!==name).concat([o])));return{pwNotSaved:false}};
 H['conn:delete']=(a)=>{U.atomicWrite(F('connections.json'),JSON.stringify(conns().filter(x=>x.name!==a)));return true};
 H['db:query']=(a)=>{const n=a.cfg&&a.cfg.connName;if(!n)throw new Error('Choose a saved connection. An Admin can add connections under SQL, Databases.');const c=conns().find(x=>x.name===n);if(!c)throw new Error('Saved connection "'+n+'" was not found.');
  return src.dbQuery({engine:c.engine,host:c.host,port:c.port,db:c.db,user:c.user,pw:U.dec(key,c.pw),ssl:c.ssl,ro:true,file:c.engine==='sq'?path.join(DATA,'sqlite',path.basename(c.file||'')):undefined},String(a.sql||''))};
 /* data in */
 H['src:url']=async(a)=>{if(!ALLOW_URL)throw new Error('Loading from links is turned off on this server.');const t=await U.safeGet(src.sheetUrl(String(a.url||'')),{token:a.token,allowPrivate:ALLOW_PRIVATE,maxBytes:20e6});return{csv:src.textToCsv(t)}};
 H['src:upload']=async(a)=>{const f=path.join(os.tmpdir(),'bf-up-'+crypto.randomBytes(6).toString('hex')+'.xlsx');fs.writeFileSync(f,a.buf);try{return await src.readExcel(f,a.sheet)}finally{fs.rmSync(f,{force:true})}};
 H['src:gsheet']=()=>({error:'Google sign-in is not available on a shared server. Share the sheet as "Anyone with the link: Viewer" and use Load from link.'});
 /* scripts: off unless the server owner turns them on */
 const OFF='Scripts are turned off on this server. They run arbitrary code, so an administrator should only enable them (BF_ALLOW_SCRIPTS=1) when the server runs inside an isolated container.';
 H['script:run']=(a)=>{if(!ALLOW_SCRIPTS)throw new Error(OFF);return scripts.run(a)};
 H['script:check']=()=>{if(!ALLOW_SCRIPTS)throw new Error(OFF);return scripts.check()};
 /* reports */
 H['report:export']=async(a,ctx)=>{const lv=LVL[ctx.user.role];if((a.auto||(a.to&&a.to.length))&&lv<1)throw new Error('Not allowed for your role.');const pdf=a.fmt==='pdf',title=String(a.title||'Report').slice(0,120),blocks=Array.isArray(a.blocks)?a.blocks.slice(0,2000):[];
  const buf=pdf?await makePdf({title,blocks}):await mkdocx({title,blocks}),base=safeName(title)+'-'+new Date().toISOString().slice(0,10)+(pdf?'.pdf':'.docx');
  if(!a.auto)return{name:base,mime:pdf?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document',b64:buf.toString('base64')};
  let n=base,i=1;while(fs.existsSync(F('reports/'+n)))n=base.replace(/(\.\w+)$/,'-'+(++i)+'$1');fs.writeFileSync(F('reports/'+n),buf);
  const to=(Array.isArray(a.to)?a.to:[]).filter(x=>EMAIL.test(x)).slice(0,20);let mailed=false,mailError;
  if(to.length){try{await sendMail({to,subject:'Brainford report: '+title,text:'Attached: '+title+' ('+new Date().toLocaleString()+').',attachments:[{filename:n,content:buf}]});mailed=true}catch(e){mailError=e.message}}
  return{path:n,mailed,mailError}};
 H['report:list']=()=>fs.readdirSync(F('reports')).filter(n=>/\.(pdf|docx)$/.test(n)).map(n=>{const s=fs.statSync(F('reports/'+n));return{name:n,size:s.size,at:s.mtime.toISOString()}}).sort((x,y)=>x.at<y.at?1:-1).slice(0,200);
 H['report:link']=(a,ctx)=>{const n=path.basename(String(a.name||''));if(!fs.existsSync(F('reports/'+n)))throw new Error('That file no longer exists.');return{url:mkLink({kind:'file',path:F('reports/'+n),name:n},ctx.user)}};
 H['mail:get']=()=>{const s=mread()||{};return{host:s.host,port:s.port,mode:s.mode,user:s.user,from:s.from,hasPw:!!s.pw}};
 H['mail:save']=(a)=>{const old=mread()||{},host=String(a.host||'').trim(),from=String(a.from||'').trim();if(!host||!EMAIL.test(from))throw new Error('Enter the mail server and a valid From address.');
  U.atomicWrite(F('mail.json'),JSON.stringify({host,port:+a.port||587,mode:a.mode==='ssl'?'ssl':'starttls',user:String(a.user||'').trim(),from,pw:a.pw?U.enc(key,a.pw):(old.pw||'')}));return true};
 H['mail:test']=async(a)=>{const to=String((a&&a.to)||'').trim();if(!EMAIL.test(to))throw new Error('Enter a valid address to send the test to.');await sendMail({to:[to],subject:'Brainford Analytics test email',text:'Your email settings work.'});return true};
 /* backups */
 H['backup:list']=()=>backup.list();
 H['backup:create']=()=>backup.create('manual');
 H['backup:restore']=(a,ctx)=>{const m=backup.restore(String(a.id||''));load();sessions={};saveSessions();return{restored:m.id,note:'Everyone has been signed out. Sign in again.'}};
 H['backup:link']=(a,ctx)=>{backup.verify(String(a.id||''));return{url:mkLink({kind:'zip',id:String(a.id),name:'brainford-backup-'+a.id+'.zip'},ctx.user)}};
 H['app:notify']=()=>true;H['app:login:get']=()=>false;H['app:login:set']=()=>true;H['file:pick']=()=>null;
 async function call(ch,a,ctx){const n=NEED[ch];if(n===undefined)return{error:'Unknown request.',code:404};const u=ctx.user;
  if(n>=0&&(!u||LVL[u.role]<n)){if(AUD.has(ch)&&ch!=='audit:log')audit(ch,u&&u.name,false,'denied');return{error:u?'Not allowed for your role.':'Sign in first.',code:u?403:401}}
  let r,ok=true;try{r=await H[ch](a==null?{}:a,ctx)}catch(e){r={error:e.message};ok=false}
  if(AUD.has(ch))audit(ch,(ctx.user&&ctx.user.name)||(a&&a.name)||'',ok&&!(r&&r.error),describe(ch,a||{},r,ctx));return r}
 function autoBackup(){try{return backup.create('auto')}catch(e){audit('backup:create','system',false,e.message)}}
 return{call,sessionUser,takeDownload,backup,autoBackup,setupToken,hasUsers:()=>users.length>0,reload:load,dataDir:DATA,flags:{ALLOW_SCRIPTS},LVL};
};
