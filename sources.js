const fs=require('fs'),path=require('path');
const q=v=>String(v==null?'':v).replace(/[,\r\n]+/g,' ').trim();
const toCsv=rows=>rows.map(r=>Array.from(r,q).join(',')).join('\n');
function parseCsv(t){t=t.replace(/^\uFEFF/,'');const rows=[];let r=[],f='',iq=false;
 for(let i=0;i<t.length;i++){const c=t[i];
  if(iq){if(c==='"'){if(t[i+1]==='"'){f+='"';i++}else iq=false}else f+=c}
  else if(c==='"')iq=true;else if(c===','){r.push(f);f=''}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&t[i+1]==='\n')i++;r.push(f);rows.push(r);r=[];f=''}else f+=c}
 if(f!==''||r.length){r.push(f);rows.push(r)}return rows.filter(x=>x.some(y=>y!==''))}
function flat(o,p,out){if(o&&typeof o==='object'&&!Array.isArray(o)&&!(o instanceof Date)){for(const k of Object.keys(o))flat(o[k],p?p+'.'+k:k,out)}else out[p||'value']=Array.isArray(o)?JSON.stringify(o):o;return out}
function jsonToCsv(j){const a=Array.isArray(j)?j:Object.values(j||{}).find(Array.isArray);if(!a||!a.length)throw new Error('No list of records found in the JSON.');
 const rows=a.map(x=>flat(x,'',{})),keys=[];rows.slice(0,500).forEach(r=>Object.keys(r).forEach(k=>{if(!keys.includes(k))keys.push(k)}));
 return toCsv([keys].concat(rows.map(r=>keys.map(k=>r[k]))))}
function sheetUrl(u){if(/\/d\/e\/|output=csv/.test(u))return u;const m=/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(u);if(!m)return u;const g=/[#?&]gid=(\d+)/.exec(u);return 'https://docs.google.com/spreadsheets/d/'+m[1]+'/export?format=csv'+(g?'&gid='+g[1]:'')}
function textToCsv(t){
 if(t.length>20e6)throw new Error('The file is larger than 20 MB.');
 if(/^\s*</.test(t))throw new Error('The link returned a web page, not data. For a Google Sheet, share it as "Anyone with the link: Viewer", or use Sign in with Google.');
 return /^\s*[\[{]/.test(t)?jsonToCsv(JSON.parse(t)):toCsv(parseCsv(t))}
async function fetchText(url,token){
 const u=new URL(sheetUrl(url));if(!/^https?:$/.test(u.protocol))throw new Error('Use an http or https link.');
 const r=await fetch(u,{headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(30000),redirect:'follow'});
 if(!r.ok)throw new Error('The server answered '+r.status+'.');
 return textToCsv(await r.text())}
async function readExcel(file,sheet){
 const ExcelJS=require('exceljs'),wb=new ExcelJS.Workbook();await wb.xlsx.readFile(file);
 const ws=(sheet&&wb.getWorksheet(sheet))||wb.worksheets[0];if(!ws)throw new Error('No sheet found in this file.');
 const cv=v=>v==null?'':v instanceof Date?v.toISOString().slice(0,10):typeof v==='object'?(v.result!==undefined?cv(v.result):v.richText?v.richText.map(x=>x.text).join(''):v.text!==undefined?v.text:v.error||''):v;
 const rows=[];ws.eachRow({includeEmpty:false},r=>rows.push(Array.from(r.values.slice(1),cv)));
 return {csv:toCsv(rows),sheet:ws.name}}
const cv=v=>v instanceof Date?v.toISOString():(v!==null&&typeof v==='object'?(Buffer.isBuffer(v)?'[binary]':JSON.stringify(v)):v);
const cap=x=>({cols:x.cols,rows:x.rows.slice(0,50000).map(r=>Array.from(r,cv))});
async function dbQuery(cfg,sql){
 const e=cfg.engine||'pg';
 if(e==='sq'){
  if(!cfg.file)throw new Error('Choose a SQLite file first.');
  const init=require('sql.js'),SQL=await init({locateFile:f=>path.join(path.dirname(require.resolve('sql.js')),f)}),db=new SQL.Database(fs.readFileSync(cfg.file));
  try{const res=db.exec(sql),l=res[res.length-1];return l?cap({cols:l.columns,rows:l.values}):{cols:[],rows:[]}}finally{db.close()}}
 if(e==='pg'){
  const {Client}=require('pg'),c=new Client({host:cfg.host,port:+cfg.port||5432,database:cfg.db,user:cfg.user,password:cfg.pw,ssl:cfg.ssl?true:undefined,connectionTimeoutMillis:10000,statement_timeout:60000,options:cfg.ro?'-c default_transaction_read_only=on':undefined});
  try{await c.connect();let r=await c.query({text:sql,rowMode:'array'});if(Array.isArray(r))r=r[r.length-1];return cap({cols:(r.fields||[]).map(f=>f.name),rows:r.rows||[]})}finally{c.end().catch(()=>{})}}
 if(e==='my'){
  const my=require('mysql2/promise'),c=await my.createConnection({host:cfg.host,port:+cfg.port||3306,user:cfg.user,password:cfg.pw,database:cfg.db,ssl:cfg.ssl?{}:undefined,connectTimeout:10000});
  try{if(cfg.ro)await c.query('SET SESSION TRANSACTION READ ONLY');const [rows,f]=await c.query({sql,rowsAsArray:true});
   if(!Array.isArray(rows))return {cols:['affected_rows'],rows:[[rows.affectedRows]]};return cap({cols:(f||[]).map(x=>x.name),rows})}finally{await c.end()}}
 if(e==='ms'){
  if(cfg.ro&&(!/^\s*(select|with)\b/i.test(sql)||/\b(into|insert|update|delete|drop|alter|exec|execute|merge|truncate)\b/i.test(sql)))throw new Error('Read-only is on: only SELECT queries are allowed.');
  const ms=require('mssql'),pool=await new ms.ConnectionPool({server:cfg.host,port:+cfg.port||1433,user:cfg.user,password:cfg.pw,database:cfg.db,options:{encrypt:!!cfg.ssl,trustServerCertificate:!cfg.ssl},connectionTimeout:10000,requestTimeout:60000}).connect();
  try{const rq=pool.request();rq.arrayRowMode=true;const r=await rq.query(sql),rs=r.recordsets&&r.recordsets.length?r.recordsets[r.recordsets.length-1]:[];
   return cap({cols:rs.columns?Object.values(rs.columns).sort((a,b)=>a.index-b.index).map(c=>c.name):[],rows:rs})}finally{await pool.close()}}
 throw new Error('Unknown database type.')}
module.exports={toCsv,parseCsv,jsonToCsv,sheetUrl,textToCsv,fetchText,readExcel,dbQuery};
