const fs=require('fs'),path=require('path'),crypto=require('crypto'),dns=require('dns'),net=require('net');
function atomicWrite(f,data){const t=f+'.'+process.pid+'.tmp';fs.writeFileSync(t,data,{mode:0o600});fs.renameSync(t,f)}
function readJson(f,def){try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch(e){return def}}
function keyFrom(dir){const k=process.env.BF_SECRET_KEY;
 if(k){const b=Buffer.from(k,/^[0-9a-f]{64}$/i.test(k)?'hex':'base64');if(b.length!==32)throw new Error('BF_SECRET_KEY must be 32 bytes: 64 hex characters, or base64.');return{key:b,file:false}}
 const f=path.join(dir,'secret.key');if(fs.existsSync(f))return{key:Buffer.from(fs.readFileSync(f,'utf8').trim(),'hex'),file:true};
 const b=crypto.randomBytes(32);fs.writeFileSync(f,b.toString('hex'),{mode:0o600});return{key:b,file:true}}
const enc=(key,s)=>{const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv),ct=Buffer.concat([c.update(String(s),'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),ct]).toString('base64')};
const dec=(key,s)=>{try{const b=Buffer.from(String(s||''),'base64'),d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8')}catch(e){return ''}};
const hashPw=(pw,salt)=>crypto.scryptSync(String(pw==null?'':pw),salt,32).toString('hex');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
/* TOTP (RFC 6238, SHA-1, 6 digits, 30 s) */
const B32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32(buf){let bits='',o='';for(const x of buf)bits+=x.toString(2).padStart(8,'0');for(let i=0;i+5<=bits.length;i+=5)o+=B32[parseInt(bits.slice(i,i+5),2)];return o}
function unb32(s){let bits='';for(const c of String(s).toUpperCase().replace(/=+$/,''))bits+=B32.indexOf(c).toString(2).padStart(5,'0');const o=[];for(let i=0;i+8<=bits.length;i+=8)o.push(parseInt(bits.slice(i,i+8),2));return Buffer.from(o)}
function hotp(secretB32,counter){const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(counter));const h=crypto.createHmac('sha1',unb32(secretB32)).update(b).digest(),o=h[19]&15,n=((h[o]&0x7f)<<24)|(h[o+1]<<16)|(h[o+2]<<8)|h[o+3];return String(n%1e6).padStart(6,'0')}
/* addresses that a server-side fetch must never reach */
function isPrivateIp(ip){ip=String(ip).replace(/^\[|\]$/g,'').toLowerCase();if(ip.includes(':')){if(ip==='::1'||ip==='::')return true;if(ip.startsWith('::ffff:'))return isPrivateIp(ip.slice(7));return /^(fe[89ab]|f[cd])/.test(ip)}
 const p=ip.split('.').map(Number);return p[0]===10||p[0]===127||p[0]===0||(p[0]===169&&p[1]===254)||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168)||(p[0]===100&&p[1]>=64&&p[1]<=127)||p[0]>=224}
function safeGet(u,opt,hops){hops=hops||0;return new Promise((res,rej)=>{let url;try{url=new URL(u)}catch(e){return rej(new Error('That is not a valid link.'))}
 if(!/^https?:$/.test(url.protocol))return rej(new Error('Use an http or https link.'));if(hops>3)return rej(new Error('Too many redirects.'));
 const host=url.hostname.replace(/^\[|\]$/g,'');if(net.isIP(host)&&!opt.allowPrivate&&isPrivateIp(host))return rej(new Error('That address is not allowed (private or internal network).'));
 const lib=url.protocol==='https:'?require('https'):require('http');
 const lookup=(h,o,cb)=>{if(typeof o==='function'){cb=o;o={}}dns.lookup(h,o,(err,addr,fam)=>{if(err)return cb(err);const list=Array.isArray(addr)?addr:[{address:addr,family:fam}];if(!opt.allowPrivate&&list.some(a=>isPrivateIp(a.address)))return cb(new Error('That address is not allowed (private or internal network).'));Array.isArray(addr)?cb(null,addr):cb(null,addr,fam)})};
 const req=lib.get(url,{lookup,timeout:30000,headers:Object.assign({'User-Agent':'BrainfordAnalytics'},opt.token?{Authorization:'Bearer '+opt.token}:{})},r=>{
  if(r.statusCode>=300&&r.statusCode<400&&r.headers.location){r.resume();return res(safeGet(new URL(r.headers.location,url).href,Object.assign({},opt,{token:undefined}),hops+1))}
  if(r.statusCode!==200){r.resume();return rej(new Error('The server answered '+r.statusCode+'.'))}
  const ch=[];let n=0;r.on('data',d=>{n+=d.length;if(n>opt.maxBytes){req.destroy();rej(new Error('The file is larger than '+Math.round(opt.maxBytes/1e6)+' MB.'))}else ch.push(d)});r.on('end',()=>res(Buffer.concat(ch).toString('utf8')));r.on('error',rej)});
 req.on('timeout',()=>req.destroy(new Error('The server took too long to answer.')));req.on('error',rej)})}
module.exports={atomicWrite,readJson,keyFrom,enc,dec,hashPw,sha,b32,unb32,hotp,isPrivateIp,safeGet};
