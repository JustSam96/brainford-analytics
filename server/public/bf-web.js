/* Connects the Brainford interface to the shared server. Used by the browser and by the server's own scheduler. */
(function(root,factory){var api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else{root.makeBf=api.makeBf;if(typeof document!=='undefined'&&!root.bf)root.bf=api.browser()}})(typeof self!=='undefined'?self:this,function(){
 var ARR=['ds','ch','db','q','rp','al','mt','nb','wf'],MAPS=['fin','hist'];
 function clone(x){return JSON.parse(JSON.stringify(x))}
 function makeBf(T,env){env=env||{};var snap=null,snapJ=null,rev=0,chain=Promise.resolve(),cb=null,timer=null;
  function index(d){var j={};ARR.forEach(function(c){j[c]={};(d[c]||[]).forEach(function(x){j[c][x.id]=JSON.stringify(x)})});MAPS.forEach(function(c){j[c]={};var m=d[c]||{};Object.keys(m).forEach(function(k){j[c][k]=JSON.stringify(m[k])})});return j}
  function diff(d){var ops=[],cur=index(d);ARR.forEach(function(c){(d[c]||[]).forEach(function(x){if(snapJ[c][x.id]!==cur[c][x.id])ops.push({c:c,o:'put',v:x})});Object.keys(snapJ[c]).forEach(function(id){if(!(id in cur[c]))ops.push({c:c,o:'del',id:id})})});
   MAPS.forEach(function(c){Object.keys(cur[c]).forEach(function(k){if(snapJ[c][k]!==cur[c][k])ops.push({c:c,o:'putk',k:k,v:d[c][k]})});Object.keys(snapJ[c]).forEach(function(k){if(!(k in cur[c]))ops.push({c:c,o:'delk',k:k})})});return{ops:ops,cur:cur}}
  function startPoll(){if(timer||!env.poll)return;timer=setInterval(function(){if(!cb)return;chain=chain.then(function(){return T('store:rev')}).then(function(r){if(!r||r.error||r.rev===rev)return;return T('store:get').then(function(g){if(!g||g.error)return;rev=g.rev;snap=clone(g.data);snapJ=index(snap);if(cb)cb(clone(snap))})}).catch(function(){})},env.poll)}
  var call=function(ch){return function(a){return T(ch,a===undefined?null:a)}};
  var bf={server:true,worker:!!env.worker,
   authState:call('auth:state'),authLogin:call('auth:login'),authSetup:call('auth:setup'),authLogout:call('auth:logout'),authList:call('auth:list'),authSave:call('auth:save'),authDelete:call('auth:delete'),authPasswd:call('auth:passwd'),totpBegin:call('auth:totp:begin'),totpEnable:call('auth:totp:enable'),totpDisable:call('auth:totp:disable'),
   dbQuery:call('db:query'),runScript:call('script:run'),scriptCheck:call('script:check'),connList:call('conn:list'),connSave:call('conn:save'),connDelete:call('conn:delete'),loadUrl:call('src:url'),
   cmtList:call('cmt:list'),cmtAdd:call('cmt:add'),cmtDel:call('cmt:del'),auditLog:call('audit:log'),auditList:call('audit:list'),mailGet:call('mail:get'),mailSave:call('mail:save'),mailTest:call('mail:test'),
   backupList:call('backup:list'),backupCreate:call('backup:create'),backupRestore:call('backup:restore'),backupLink:call('backup:link'),reportList:call('report:list'),reportLink:call('report:link'),
   notify:function(){return Promise.resolve(true)},getLogin:function(){return Promise.resolve(false)},setLogin:function(){return Promise.resolve(true)},pickFile:function(){return Promise.resolve(null)},
   loadGsheet:function(){return T('src:gsheet',null)},
   loadExcel:function(a){return env.upload?env.upload(a):Promise.resolve({error:'Excel upload is not available here.'})},
   exportReport:function(a){return T('report:export',a).then(function(r){if(r&&r.b64){if(env.download)env.download(r.name,r.b64,r.mime);return{path:r.name}}return r})},
   onRemote:function(f){cb=f},
   storeGet:function(){return T('store:get',null).then(function(r){if(!r||r.error)return null;snap=clone(r.data);snapJ=index(snap);rev=r.rev;startPoll();return clone(snap)})},
   storeSet:function(a){chain=chain.then(function(){if(!snap)return true;var v=a.value,d=diff(v);if(!d.ops.length)return true;return T('store:patch',{ops:d.ops}).then(function(r){if(!r||r.error)return r||{error:'Could not save.'};if(r.base===rev)rev=r.rev;snap=clone(v);snapJ=d.cur;return true})}).catch(function(e){return{error:String(e&&e.message||e)}});return chain}};
  return bf}
 function browser(){var T=function(ch,a){return fetch('/api/'+ch,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-BF-Client':'1'},body:JSON.stringify(a===undefined?null:a)}).then(function(r){if(r.status===401&&ch!=='auth:state'&&ch!=='auth:login'&&ch!=='auth:setup'){location.reload();return{error:'Your session has expired. Sign in again.'}}return r.json()}).catch(function(){return{error:'Cannot reach the server. Check your connection.'}})};
  return makeBf(T,{poll:window.__BF_POLL||10000,
   download:function(name,b64,mime){var bin=atob(b64),u=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);var url=URL.createObjectURL(new Blob([u],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(url);a.remove()},4000)},
   upload:function(a){return new Promise(function(res){var i=document.createElement('input');i.type='file';i.accept='.xlsx';i.onchange=function(){var f=i.files[0];if(!f)return res({canceled:true});if(f.size>15e6)return res({error:'That file is larger than 15 MB.'});fetch('/api/upload?sheet='+encodeURIComponent((a&&a.sheet)||''),{method:'POST',credentials:'same-origin',headers:{'X-BF-Client':'1','Content-Type':'application/octet-stream'},body:f}).then(function(r){return r.json()}).then(res).catch(function(){res({error:'Upload failed.'})})};i.click()})}})}
 return{makeBf:makeBf,browser:browser}});
