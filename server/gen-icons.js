/* Writes the app icons (run once: node gen-icons.js). A white B on the brand teal, drawn with plain rectangles. */
const zlib=require('zlib'),fs=require('fs'),path=require('path');
const crcT=(()=>{const t=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
const crc=b=>{let c=0xffffffff;for(const x of b)c=crcT[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0};
const chunk=(t,d)=>{const l=Buffer.alloc(4);l.writeUInt32BE(d.length);const td=Buffer.concat([Buffer.from(t),d]),c=Buffer.alloc(4);c.writeUInt32BE(crc(td));return Buffer.concat([l,td,c])};
function png(S){const G=['XXXX.','X...X','X...X','XXXX.','X...X','X...X','XXXX.'],cell=Math.floor(S*.6/7),w=cell*5,h=cell*7,x0=Math.floor((S-w)/2),y0=Math.floor((S-h)/2),raw=Buffer.alloc((S*4+1)*S);
 for(let y=0;y<S;y++){raw[y*(S*4+1)]=0;for(let x=0;x<S;x++){const gx=Math.floor((x-x0)/cell),gy=Math.floor((y-y0)/cell),on=x>=x0&&y>=y0&&gx<5&&gy<7&&G[gy][gx]==='X',o=y*(S*4+1)+1+x*4;raw[o]=on?255:0x20;raw[o+1]=on?255:0xa7;raw[o+2]=on?255:0xc9;raw[o+3]=255}}
 const ih=Buffer.alloc(13);ih.writeUInt32BE(S,0);ih.writeUInt32BE(S,4);ih[8]=8;ih[9]=6;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ih),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
[192,512].forEach(s=>fs.writeFileSync(path.join(__dirname,'public','icon-'+s+'.png'),png(s)));console.log('icons written');
