// Synthetic side-view rocket: body rectangle, triangular nose, one fin, on white.
const RI=require('../src/rocketimg.js'),WS=require('../src/workshop.js');
const w=600,h=200,d=new Uint8ClampedArray(w*h*4).fill(255);
const px=(x,y)=>{const o=(y*w+x)*4;d[o]=d[o+1]=d[o+2]=0;};
const box=(x0,y0,x1,y1)=>{for(let x=x0;x<=x1;x++){px(x,y0);px(x,y1);}for(let y=y0;y<=y1;y++){px(x0,y);px(x1,y);}};
box(150,80,500,120);box(60,80,150,120);
for(let i=0;i<=40;i++){px(60+Math.round(i*2),100-Math.round(20*(1-i/40)*0)-0);}
box(440,120,500,170);
const a=RI.analyze({w,h,data:d});let ok=true;const t=(n,c)=>{console.log((c?'ok   ':'FAIL ')+n);if(!c)ok=false;};
t('analysis succeeds',a.ok);
if(a.ok){const D=RI.toDesign(a,WS,RI.defaultLength(a));t('design has an engine and a tank',D.parts.some(p=>p.kind==='engine')&&D.parts.some(p=>p.kind==='tank'));}
const bad=RI.analyze({w:50,h:50,data:new Uint8ClampedArray(50*50*4).fill(255)});t('blank image is rejected with a reason',!bad.ok&&!!bad.reason);
process.exit(ok?0:1);
