/* End-to-end: the real interface in a simulated browser talking to the real server, plus the server-side scheduler. */
const Module=require('module'),fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const sent=[];const _l=Module._load;Module._load=function(r,...x){if(r==='nodemailer')return{createTransport:o=>({sendMail:async m=>{sent.push({o,m});return{}}})};return _l.call(this,r,...x)};
const {start}=require('../server'),{JSDOM,VirtualConsole}=require('jsdom');
let pass=0,fail=0;const ok=(l,a,b)=>{const g=String(a)===String(b);g?pass++:fail++;console.log((g?'PASS ':'FAIL ')+l+(g?'':'   expected: '+b+'   got: '+a))},wait=ms=>new Promise(r=>setTimeout(r,ms));
const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'bfe-'));
const srv=start({dataDir,env:{BF_SETUP_TOKEN:'setup-123',BF_REPORT_TEST:'1'},noTimers:true,workerPoll:300,workerTick:1000,log:()=>{}});
function client(base){const jar={};const cf=async(url,o)=>{o=o||{};o.headers=Object.assign({},o.headers,Object.keys(jar).length?{Cookie:Object.entries(jar).map(([k,v])=>k+'='+v).join('; ')}:{});const r=await fetch(new URL(url,base),o);(r.headers.getSetCookie?r.headers.getSetCookie():[]).forEach(c=>{const [kv]=c.split(';'),i=kv.indexOf('='),k=kv.slice(0,i),v=kv.slice(i+1);if(/Max-Age=0/i.test(c))delete jar[k];else jar[k]=v});return r};
 return{cf,api:async(ch,a)=>(await cf('/api/'+ch,{method:'POST',headers:{'Content-Type':'application/json','X-BF-Client':'1'},body:JSON.stringify(a===undefined?null:a)})).json()}}
const wsrc=fs.readFileSync(path.join(__dirname,'..','public','bf-web.js'),'utf8');
async function page(base,c,p){const html=await (await c.cf(p||'/')).text(),errs=[];const vc=new VirtualConsole();vc.on('jsdomError',()=>{});
 const dom=new JSDOM(html,{url:base+(p||'/'),runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){w.fetch=(u,o)=>c.cf(u,o);w.__BF_POLL=300;w.matchMedia=()=>({matches:false,addEventListener(){}});w.scrollTo=()=>{};w.Image=class{set src(v){setTimeout(()=>this.onerror&&this.onerror(),0)}};w.addEventListener('error',e=>errs.push(e.message));w.eval(wsrc)}});
 const w=dom.window,$=i=>w.document.getElementById(i),ev=(el,t)=>el.dispatchEvent(new w.Event(t,{bubbles:true})),click=el=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));
 return{w,$,errs,ev,click,T:t=>click(w.document.querySelector('[data-t='+t+']')),A:a=>w.document.querySelector('[data-a='+a+']'),vis:()=>[...w.document.querySelectorAll('main > section')].filter(s=>!s.hidden).map(s=>s.id).join(),close:()=>w.close()}}
const txt=e=>e.textContent.replace(/\s+/g,' ').trim(),totp=(b32,t)=>{const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of b32)bits+=A.indexOf(c).toString(2).padStart(5,'0');const key=Buffer.from(bits.match(/.{8}/g).map(x=>parseInt(x,2))),ctr=Buffer.alloc(8);ctr.writeBigUInt64BE(BigInt(Math.floor(t/30000)));const h=crypto.createHmac('sha1',key).update(ctr).digest(),o=h[19]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1e6).padStart(6,'0')};
srv.listen(0,'127.0.0.1',async()=>{const base='http://127.0.0.1:'+srv.srv.address().port;try{
 console.log('--- First-time setup in the browser');
 const ca=client(base),A=await page(base,ca);await wait(400);
 ok('setup screen is shown with the setup-code field',!A.$('lg').hidden&&!A.$('lsw').hidden&&!A.$('lcw').hidden,true);
 A.$('lu').value='boss';A.$('lp').value='longpassword';A.$('lc').value='longpassword';A.$('lsc').value='wrong';A.ev(A.$('lgf'),'submit');await wait(300);ok('wrong setup code is explained',/setup code is wrong/.test(A.$('le').textContent),true);
 A.$('lsc').value='setup-123';A.ev(A.$('lgf'),'submit');await wait(900);
 ok('signed in as Admin in server mode',A.w.document.body.dataset.server+'|'+A.w.document.body.dataset.role+'|'+A.$('lg').hidden,'1|Admin|true');
 const adm=client(base);await adm.api('auth:login',{name:'boss',pw:'longpassword'});let st=(await adm.api('store:get')).data;
 ok('the sample workspace was saved on the server',(st.ds||[]).length+','+(st.db||[]).length+','+(st.ch||[]).length,'1,1,5');ok('dashboard shows on the home page of the app',A.$('hrec').textContent.includes('Portfolio overview'),true);
 console.log('--- Users, live updates between people');
 await adm.api('auth:save',{name:'ann',pw:'annspassword',role:'Alpha'});await adm.api('auth:save',{name:'gus',pw:'gusspassword',role:'Gamma',rls:[{col:'branch',val:'Nakuru'}]});
 const cb=client(base),B=await page(base,cb);await wait(400);B.$('lu').value='ann';B.$('lp').value='annspassword';B.ev(B.$('lgf'),'submit');await wait(900);ok('Alpha signs in',B.w.document.body.dataset.role,'Alpha');
 A.T('chart');await wait(50);A.$('cn').value='Added by the boss';A.click(A.A('csave'));await wait(500);
 B.T('chart');await wait(700);ok('Alpha sees the boss\'s new chart without reloading',txt(B.$('csl')).includes('Added by the boss'),true);
 B.$('cn').value='Added by Ann';B.click(B.A('csave'));await wait(500);A.T('dset');A.T('chart');await wait(700);ok('and the boss sees Ann\'s',txt(A.$('csl')).includes('Added by Ann'),true);
 ok('both are on the server',((await adm.api('store:get')).data.ch.map(c=>c.name).filter(n=>/Added/.test(n)).sort().join('|')),'Added by Ann|Added by the boss');
 console.log('--- A view-only user with a row filter');
 const loan='id,branch,balance\nL1,Nakuru,100\nL2,Kisumu,200\nL3,Nakuru,300\nL4,Eldoret,400';
 await adm.api('store:patch',{ops:[{c:'ds',o:'put',v:{id:'dl',name:'Loans',src:'x',csv:loan,at:'2026-12-01',live:null}},{c:'ch',o:'put',v:{id:'cl',name:'Total balance',ds:'dl',type:'big',x:'',g:'',m:[{f:'sum',col:'balance'},{f:'',col:''}],sort:'',lim:30,bins:10}},{c:'db',o:'put',v:{id:'dg',name:'Branch view',c:['cl']}}]});
 const cg=client(base),G=await page(base,cg);await wait(400);G.$('lu').value='gus';G.$('lp').value='gusspassword';G.ev(G.$('lgf'),'submit');await wait(1000);
 G.T('dash');await wait(50);G.w.document.querySelectorAll('[data-a=dopen]').forEach(b=>{if(/Branch view/.test(b.closest('tr').textContent))G.click(b)});await wait(100);
 ok('Gamma\'s total is Nakuru only (100+300)',txt(G.$('dview').querySelector('.bign b')),'400.00');
 const raw=await G.w.bf.storeGet();ok('rows of other branches never reach the Gamma browser',/Kisumu|Eldoret/.test(JSON.stringify(raw)),false);
 G.T('prep');ok('Gamma cannot open Prepare (sent back to Home)',G.vis(),'p-home');
 await adm.api('auth:save',{name:'root',pw:'rootpassword',role:'Admin'});const adm2=client(base);await adm2.api('auth:login',{name:'root',pw:'rootpassword'});
 console.log('--- Account page: change password, two-step sign-in');
 A.T('acct');await wait(100);A.$('apo').value='longpassword';A.$('apn').value='anotherpassword';A.click(A.A('pwchg'));await wait(400);ok('password changed from the page',/Password changed/.test(A.$('apm').textContent),true);
 A.click(A.A('tfbegin'));await wait(400);const secret=txt(A.$('tfsetup').querySelector('code'));ok('setup key shown',/^[A-Z2-7]{32}$/.test(secret),true);A.$('tfc').value=totp(secret,Date.now());A.click(A.A('tfon'));await wait(500);ok('two-step turned on',/is on/.test(A.$('apm').textContent),true);
 const cc=client(base),C=await page(base,cc);await wait(400);C.$('lu').value='boss';C.$('lp').value='anotherpassword';C.ev(C.$('lgf'),'submit');await wait(400);
 ok('login now asks for the code',!C.$('l2w').hidden&&/6-digit/.test(C.$('le').textContent),true);C.$('l2').value=totp(secret,Date.now()+30000);C.ev(C.$('lgf'),'submit');await wait(900);ok('code signs in',C.w.document.body.dataset.role,'Admin');
 console.log('--- Backups page, scheduled reports');
 C.T('bak');await wait(300);C.click(C.A('bakcreate'));await wait(500);ok('backup shows in the list',/manual/.test(txt(C.$('bkl'))),true);
 console.log('--- Phone viewer');
 const cv=client(base);await cv.api('auth:login',{name:'ann',pw:'annspassword'});const V=await page(base,cv,'/m');await wait(900);
 ok('viewer opens straight on the dashboards',V.w.document.body.dataset.viewer+'|'+V.vis(),'1|p-dash');V.T('chart');ok('viewer will not open editing pages',V.vis(),'p-dash');
 ok('viewer hides editing controls even for an editor',!V.$('dlist').querySelector('[data-a=dnew]'),true);
 console.log('--- The server runs scheduled reports by itself');
 const dbs=(await adm2.api('store:get')).data.db,dashId=dbs.find(d=>d.name==='Portfolio overview').id;
 await adm2.api('mail:save',{host:'smtp.x.com',port:'587',mode:'starttls',user:'u',pw:'pw',from:'r@x.com'});
 await adm2.api('store:patch',{ops:[{c:'rp',o:'put',v:{id:'r1',name:'Nightly pack',dash:dashId,fmt:'docx',freq:'daily',dow:'1',t:'00:00',to:'boss@x.com',at:Date.now()-2*864e5,last:0}}]});
 let file=null;for(let i=0;i<30&&!file;i++){await wait(500);file=fs.readdirSync(path.join(dataDir,'reports')).find(f=>/Nightly/.test(f))}
 ok('report file created by the server with nobody asking',!!file,true);
 if(file){const z=cp.execSync('unzip -l '+JSON.stringify(path.join(dataDir,'reports',file)),{encoding:'utf8'});ok('it contains the dashboard charts as images',/word\/media\/image\d+\.png/.test(z),true)}
 ok('and was emailed',sent.length>=1&&/boss@x.com/.test(sent[sent.length-1].m.to),true);
 const au=(await adm2.api('audit:list')).rows;ok('audit shows the scheduler did it',au.some(x=>x.ch==='report:export'&&x.u==='scheduler'&&x.ok),true);
 await wait(600);const rp=(await adm2.api('store:get')).data.rp.find(x=>x.id==='r1');ok('the schedule recorded its own run',rp.last>0&&/Saved/.test(rp.msg||'')&&/emailed/.test(rp.msg||''),true);
 await adm2.api('store:patch',{ops:[{c:'rp',o:'put',v:{id:'r2',name:'Second pack',dash:dashId,fmt:'docx',freq:'daily',dow:'1',t:'00:00',at:Date.now()-2*864e5,last:0}}]});
 let f2=null;for(let i=0;i<30&&!f2;i++){await wait(400);f2=fs.readdirSync(path.join(dataDir,'reports')).find(f=>/Second/.test(f))}await wait(3500);
 ok('a second schedule is picked up live and run once',fs.readdirSync(path.join(dataDir,'reports')).filter(f=>/Second|Nightly/.test(f)).length,2);
 const exps=(await adm2.api('audit:list')).rows.filter(x=>x.ch==='report:export'&&/saved on server/.test(x.d));ok('every scheduled export was made by the server, none by an open browser',exps.length+' by '+[...new Set(exps.map(x=>x.u))].join(','),'2 by scheduler');
 A.T('alerts');await wait(400);ok('saved report files can be downloaded from the app',/Nightly/.test(txt(A.$('rfl')))&&!!A.$('rfl').querySelector('[data-a=rptdl]'),true);
 ok('no page errors in any browser',[A,B,G,C,V].map(x=>x.errs.length).join(','),'0,0,0,0,0');
 [A,B,G,C,V].forEach(x=>x.close());
 }catch(e){console.error('E2E CRASH',e);fail++}
 console.log('\n'+pass+' passed, '+fail+' failed');srv.close(()=>process.exit(fail?1:0))});
