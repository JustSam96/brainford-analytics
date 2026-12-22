const path=require('path');process.env.NODE_PATH=path.join(__dirname,'node_modules')+(process.env.NODE_PATH?path.delimiter+process.env.NODE_PATH:'');require('module').Module._initPaths();
const http=require('http'),fs=require('fs'),createCore=require('./core');
function start(opts){opts=opts||{};const E=Object.assign({},process.env,opts.env||{}),dataDir=opts.dataDir||E.BF_DATA||path.join(__dirname,'data'),core=createCore({dataDir,env:E}),pub=path.join(__dirname,'public'),trust=E.BF_TRUST_PROXY==='1',RATE=+E.BF_RATE||900,log=opts.log||console.log;
 const raw=()=>fs.readFileSync(path.join(__dirname,'..','renderer','index.html'),'utf8');
 function page(viewer){let h=raw();h=h.replace('</head>','<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="#20a7c9"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes"><link rel="apple-touch-icon" href="/icon-192.png"><script src="/bf-web.js"></script></head>').replace('<body>',viewer?'<body data-viewer="1">':'<body>');
  return h.replace('</body>','<script>if("serviceWorker" in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){})</script></body>')}
 const hits=new Map(),ipOf=req=>{if(trust){const x=String(req.headers['x-forwarded-for']||'').split(',').map(s=>s.trim()).filter(Boolean);if(x.length)return x[x.length-1]}return req.socket.remoteAddress||''},isHttps=req=>E.BF_HTTPS==='1'||(trust&&req.headers['x-forwarded-proto']==='https');
 const rate=ip=>{const n=Date.now(),h=hits.get(ip)||{n:0,t:n};if(n-h.t>60000){h.n=0;h.t=n}h.n++;hits.set(ip,h);return h.n<=RATE};setInterval(()=>{const n=Date.now();hits.forEach((v,k)=>{if(n-v.t>120000)hits.delete(k)})},60000).unref();
 const hdr=(res,https)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');res.setHeader('Cache-Control','no-store');if(https)res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains')};
 const send=(res,code,obj)=>{const b=JSON.stringify(obj==null?null:obj);res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(b)},text=(res,code,t,type)=>{res.writeHead(code,{'Content-Type':type||'text/plain; charset=utf-8'});res.end(t)};
 const sendFile=(res,f,type)=>{try{const b=fs.readFileSync(f);const h={'Content-Type':type};if(/png/.test(type))h['Cache-Control']='public, max-age=86400';res.writeHead(200,h);res.end(b)}catch(e){text(res,404,'Not found')}};
 const cookies=req=>{const o={};String(req.headers.cookie||'').split(';').forEach(p=>{const i=p.indexOf('=');if(i>0)o[p.slice(0,i).trim()]=p.slice(i+1).trim()});return o};
 const cookie=(v,age,https)=>'bf_sid='+v+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(https?'; Secure':'');
 const body=(req,limit)=>new Promise((res,rej)=>{const ch=[];let n=0;req.on('data',d=>{n+=d.length;if(n>limit){rej(Object.assign(new Error('Too large'),{code:413}));req.destroy()}else ch.push(d)});req.on('end',()=>res(Buffer.concat(ch)));req.on('error',rej)});
 const STATIC={'/bf-web.js':['application/javascript; charset=utf-8','bf-web.js'],'/sw.js':['application/javascript; charset=utf-8','sw.js'],'/manifest.webmanifest':['application/manifest+json','manifest.webmanifest'],'/icon-192.png':['image/png','icon-192.png'],'/icon-512.png':['image/png','icon-512.png']};
 async function handle(req,res){const url=new URL(req.url,'http://x'),p=url.pathname,ip=ipOf(req),https=isHttps(req);hdr(res,https);if(!rate(ip))return send(res,429,{error:'Too many requests. Slow down and try again in a minute.'});
  if(req.method==='GET'){if(p==='/healthz')return text(res,200,'ok');if(p==='/'||p==='/index.html')return text(res,200,page(false),'text/html; charset=utf-8');if(p==='/m'||p==='/m/')return text(res,200,page(true),'text/html; charset=utf-8');
   if(STATIC[p])return sendFile(res,path.join(pub,STATIC[p][1]),STATIC[p][0]);
   if(p.startsWith('/dl/')){const d=core.takeDownload(p.slice(4),core.sessionUser(cookies(req).bf_sid));if(!d)return text(res,404,'This download link has expired. Go back and click Download again.');
    if(d.kind==='file'){res.writeHead(200,{'Content-Type':/pdf$/.test(d.name)?'application/pdf':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':'attachment; filename="'+d.name.replace(/"/g,'')+'"'});return fs.createReadStream(d.path).pipe(res)}
    res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="'+d.name+'"'});const z=core.backup.zipTo(d.id,res);return z.on('error',()=>res.destroy())}
   return text(res,404,'Not found')}
  if(req.method==='POST'&&p.startsWith('/api/')){const ch=decodeURIComponent(p.slice(5));
   if(req.headers['x-bf-client']!=='1')return send(res,403,{error:'Forbidden.'});
   const org=req.headers.origin;if(org){let h;try{h=new URL(org).host}catch(e){}if(h!==((trust&&req.headers['x-forwarded-host'])||req.headers.host))return send(res,403,{error:'Forbidden.'})}
   const sid=cookies(req).bf_sid,out=[],age=Math.floor((+E.BF_SESSION_DAYS||7)*86400),ctx={user:core.sessionUser(sid),sid,ip,setSession:s=>out.push(cookie(s,age,https)),clearSession:()=>out.push(cookie('',0,https))};let r;
   const lim=ch==='upload'?15e6:60e6;if((+req.headers['content-length']||0)>lim){res.setHeader('Connection','close');return send(res,413,{error:'That is too large.'})}
   try{if(ch==='upload'){const buf=await body(req,15e6);r=await core.call('src:upload',{buf,sheet:url.searchParams.get('sheet')||''},ctx)}
    else{if(!/json/.test(req.headers['content-type']||''))return send(res,403,{error:'Forbidden.'});const b=await body(req,60e6);let a=null;try{a=b.length?JSON.parse(b.toString('utf8')):null}catch(e){return send(res,400,{error:'Bad request.'})}r=await core.call(ch,a,ctx)}}
   catch(e){return send(res,e.code===413?413:500,{error:e.code===413?'That is too large.':'Server error.'})}
   if(out.length)res.setHeader('Set-Cookie',out);const code=r&&r.code;if(r&&r.code)delete r.code;return send(res,code||200,r)}
  text(res,405,'Method not allowed')}
 const srv=http.createServer((req,res)=>{handle(req,res).catch(e=>{log('request error: '+e.message);try{send(res,500,{error:'Server error.'})}catch(x){}})});
 srv.headersTimeout=20000;srv.requestTimeout=120000;
 let worker=null,timers=[];
 const api={srv,core,worker:()=>worker,
  listen(port,host,cb){srv.listen(port,host,()=>{
   if(!core.hasUsers())log('FIRST-TIME SETUP: open the site and create the administrator. Setup code: '+core.setupToken);
   const T=E.BF_BACKUP_TIME||'02:00';let last='';if(!opts.noTimers)timers.push(setInterval(()=>{const n=new Date(),hm=String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0');if(hm===T&&last!==n.toDateString()){last=n.toDateString();core.autoBackup()}},30000));
   if(E.BF_WORKER!=='0'&&opts.worker!==false)require('./worker')({core,html:raw(),poll:opts.workerPoll,tickMs:opts.workerTick,log}).then(w=>{worker=w;log('Scheduler started'+(w.charts?'':' (charts in scheduled reports need @resvg/resvg-js)'))}).catch(e=>log('Scheduler failed to start: '+e.message));
   cb&&cb()})},
  close(cb){timers.forEach(clearInterval);if(worker)try{worker.close()}catch(e){}srv.close(cb)}};
 return api}
module.exports={start};
if(require.main===module){const s=start({}),port=+process.env.PORT||3000;s.listen(port,process.env.HOST||'0.0.0.0',()=>console.log('Brainford Analytics server listening on port '+port));process.on('SIGTERM',()=>s.close(()=>process.exit(0)));process.on('SIGINT',()=>s.close(()=>process.exit(0)))}
