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

// A drawing sheet: a small flat side view plus a bigger tilted (3D) view. The flat side view must be the one that is read.
{const w2=700,h2=500,d2=new Uint8ClampedArray(w2*h2*4).fill(255);
 const p2=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w2||y>=h2)return;const o=(y*w2+x)*4;d2[o]=d2[o+1]=d2[o+2]=0;};
 const ln=(a,b,c,e)=>{const n=Math.max(Math.abs(c-a),Math.abs(e-b))*2+1;for(let i=0;i<=n;i++)p2(a+(c-a)*i/n,b+(e-b)*i/n);};
 const bx=(x0,y0,x1,y1)=>{ln(x0,y0,x1,y0);ln(x0,y1,x1,y1);ln(x0,y0,x0,y1);ln(x1,y0,x1,y1);};
 bx(40,60,360,100);bx(360,60,360,100);               // flat side view: body tube
 for(let i=0;i<=30;i++){ln(360+i*3,60+i*.6,360+i*3,100-i*.6);} // open-tip nose
 ln(360,60,450,80);ln(360,100,450,80);
 ln(60,300,460,420);ln(60,340,460,460);ln(60,300,60,340);ln(460,420,460,460); // tilted body, bigger bounding box
 const b2=RI.analyze({w:w2,h:h2,data:d2});
 t('flat side view chosen over tilted view',b2.ok&&b2.length<420&&b2.radius<30);}
process.exit(ok?0:1);
