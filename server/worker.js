/* Runs the real Brainford interface inside the server (no browser) so scheduled reports, alerts and workflows keep running when nobody is signed in. */
const makeBf=require('./public/bf-web.js').makeBf;
module.exports=async function startWorker({core,html,poll,log,tickMs}){const {JSDOM,VirtualConsole}=require('jsdom');let Resvg=null;try{Resvg=require('@resvg/resvg-js').Resvg}catch(e){}
 log=log||console.log;const ctx={user:{name:'scheduler',role:'Alpha',rls:[],totp:false,system:true},ip:'worker',sid:null,setSession(){},clearSession(){}};
 const T=(ch,a)=>ch==='auth:state'?Promise.resolve({setup:false,user:ctx.user,server:true}):core.call(ch,a,ctx);
 const bf=makeBf(T,{worker:true,poll:poll||15000});
 const vc=new VirtualConsole();vc.on('jsdomError',()=>{});
 const dom=new JSDOM(html,{runScripts:'dangerously',url:'http://localhost/',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
  w.matchMedia=()=>({matches:false,addEventListener(){}});w.scrollTo=()=>{};w.bf=bf;if(tickMs)w.__BF_TICK=tickMs;w.addEventListener('error',e=>log('[scheduler] '+e.message));
  /* chart images: rasterise the SVG with resvg instead of a browser canvas */
  w.Image=class{set src(v){const m=/^data:image\/svg\+xml;charset=utf-8,(.*)$/s.exec(v);this.svg=m&&Resvg?decodeURIComponent(m[1]):null;setTimeout(()=>this.svg?this.onload&&this.onload():this.onerror&&this.onerror(),0)}};
  w.HTMLCanvasElement.prototype.getContext=function(){const c=this;return{fillStyle:'',fillRect(){},drawImage(img){c._img=img}}};
  w.HTMLCanvasElement.prototype.toDataURL=function(){const i=this._img;if(!i||!i.svg)return 'data:,';try{return 'data:image/png;base64,'+new Resvg(i.svg,{fitTo:{mode:'width',value:this.width},background:'#ffffff',font:{loadSystemFonts:true}}).render().asPng().toString('base64')}catch(e){return 'data:,'}}}});
 dom.window.document.body.dataset.worker='1';
 return{window:dom.window,close:()=>dom.window.close(),charts:!!Resvg}};
