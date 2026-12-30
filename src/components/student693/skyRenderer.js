// Original Meridian animation. Keep the canvas renderer byte-for-byte identical.
export function mountMeridian(canvas, reduceOrbit) {
const state = { reduceOrbit }
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
function sky(el){
 let ctx=el.getContext("2d"),banner=el.parentElement,raf,stop=false,t=0,then=0,moving=false,w,h,X,Y,R,sea,bg,globe;
 const tau=2*Math.PI,{cos,sin,abs,pow,max,min,sqrt}=Math;
 let seed=3;
 function rand(){seed=seed*16807%2147483647;return seed/2147483647}
 function layer(w,h){let a=document.createElement('canvas');a.width=w;a.height=h;return a.getContext('2d')}
 function grad(c,x,y,r,list){let g=c.createRadialGradient(x,y,0,x,y,r);for(let [p,k] of list)g.addColorStop(p,k);return g}
 function dot(c,x,y,r,color){c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,tau);c.fill()}
 function glow(c,x,y,r,tone){dot(c,x,y,r,grad(c,x,y,r,[[0,tone],[1,'transparent']]))}
 function setup(){
 seed=8;w=el.width=Math.round(banner.clientWidth*1.5);h=el.height=Math.round(banner.clientHeight*1.5);
 if(!w||!h)return;
 const mob=w/1.5<720;X=w*(mob?.68:.733);Y=h*(mob?.675:.428);R=Math.min(w*.152,h*(mob?.152:.288));sea=Y+R*1.275;
 bg=layer(w,h);
 bg.fillStyle=grad(bg,X+.48*R,sea-12,3.15*R,[[0,'#fff1c3'],[.12,'#ffc986'],[.25,'#bd7951'],[.39,'#754c3c'],[.54,'#3a3540'],[.76,'#1e242e'],[1,'#11151a']]);bg.fillRect(0,0,w,h);
 for(let i=0;i<6200;i++){let x=w*rand(),y=rand()*sea;
 dot(bg,x,y,rand()*.95+.2,'rgba(255,235,209,'+(.68*rand()**6)+')')}
 for(let i=0;i<32;i++){
 let x=X+(rand()-.5)*R*6,y=rand()*sea;
 let size=1+rand()*2;glow(bg,x,y,size*3,'#ffdab37a');dot(bg,x,y,size*.48,'#fff0d9')}
 for(let j=0;j<6;j++){
 let a=rand()*122;bg.fillStyle=['#553c3933','#4c343755','#2c243189','#191d28c4','#171821de','#11141af0'][j];bg.beginPath();bg.moveTo(0,sea+2);
 let off=0;
 for(let i=0;i<=w;i++){
 let z=(i-X)/R;off=off*.975+(rand()-.5)*2.3;
 let wave=sin(z*5+a)*.06+sin(z*11+a)*.03+sin(z*25+a)*.017+sin(z*52+a)*.01+off/180;
 let v=(.55+.20*sin(z*3+a)+wave)*min(1.8,abs(z-.48)*.55);
 bg.lineTo(i,sea-R*(.91-j*.14)*v+3)}
 bg.lineTo(w,sea+2);bg.fill()}
 let pixels=bg.getImageData(0,0,w,h),v=pixels.data;
 for(let i=0;i<v.length;i+=4){let n=rand()*11-5;v[i]+=n;v[i+1]+=n;v[i+2]+=n}bg.putImageData(pixels,0,0);
 const D=Math.ceil(2*R)+2;globe=layer(D,D);
 let data=globe.createImageData(D,D),p=data.data;
 for(let i=0;i<D;i++)for(let j=0;j<D;j++){
 let x=(j-D/2)/R,y=(i-D/2)/R,z2=1-x*x-y*y;if(z2<0)continue;
 let z=sqrt(z2),nv=.71*x+.69*y-.28*z;
 let bands=y*.90+x*.31+.26*z+.02*sin(8*x+5*y)*cos(y*11+z*7);
 let n=.38*sin(bands*42)+.25*cos(87*bands)+.15*sin(bands*273)+.4*rand()-.2;
 let rim=pow(1-z,4),lit=pow(max(0,nv),2),light=pow(max(0,.6*x+.79*y),6);
 let shine=pow(1-z,16),color=.5+.5*sin(9*bands+1);
 let k=(i*D+j)*4,c=(.5+color*.4+n*.55)*(.15+1.7*lit+.13*rim)*30+(rand()-.5)*5;
 p[k]=10+c+rim*34+shine*134+light*(rim*460+lit*109);
 p[k+1]=13+c*.89+rim*37+shine*135+light*(rim*319+lit*40);
 p[k+2]=18+c*.88+rim*51+shine*140+light*rim*161;p[k+3]=255
 }
 globe.putImageData(data,0,0);
 draw()
 }
 let mx=0,my=0,ax=0,ay=0;
 function draw(){
 if(!R)return;
 let c=ctx;c.drawImage(bg.canvas,0,0);
 const pos=(u,a,b,d)=>{let x=cos(u)*d,y=sin(u)*d*cos(b);return [X+R*(x*cos(a)-y*sin(a)),Y+R*(x*sin(a)+y*cos(a)),sin(u)*sin(b)*d]};
 function ring(front,angle,tilt,r,heavy,phase){
 let a=angle+ax*.075+.035*sin(phase+t*.13),b=tilt+ay*.095+.035*cos(phase+t*.17);
 let s=front?0:Math.PI;c.lineCap="round";
 for(let i=0;i<260;i++){
 let u=s+Math.PI*i/260,[x,y,z]=pos(u,a,b,r),[xx,yy]=pos(u+.0125,a,b,r);
 let f=.4+.5*pow(abs(cos(u-a+phase+t*.064)),12)+.1*cos(u*6);
 c.strokeStyle='rgba(255,'+Math.round(175+f*68)+','+Math.round(102+f*103)+','+f*(heavy?1:.66)+')';
 c.lineWidth=heavy?1.45+f*.65:.95;c.beginPath();c.moveTo(x,y);c.lineTo(xx,yy);c.stroke();
 if(heavy&&i%4===0){let [qx,qy]=pos(u,a,b,r+(i%20===0?.057:.026));c.lineWidth=.8;c.beginPath();c.moveTo(x,y);c.lineTo(qx,qy);c.stroke()}
 }
 if(heavy||r>2){let [x,y,z]=pos(phase+t*(heavy?.12:.075),a,b,r);if((z>0)===front){
 let rr=R*(heavy?.064:.031);glow(c,x,y,rr*3,'#ffcc7c65');dot(c,x,y,rr,grad(c,x-rr*.38,y-rr*.52,rr*1.56,[[0,'white'],[.22,'#ffda99'],[.48,'#b97939'],[.82,'#472319'],[1,'#eea769']]))}}
 }
 for(let face of [false,true]){
 if(face){c.drawImage(globe.canvas,X-globe.canvas.width/2,Y-globe.canvas.height/2);c.globalCompositeOperation='lighter';glow(c,X+.57*R,Y+.808*R,.36*R,'#ffb6639c');glow(c,X+.59*R,Y+.81*R,.113*R,'#fff1c1');c.globalCompositeOperation='source-over'}
 ring(face,-.285,1.343,1.89,true,2.6);ring(face,-.285,1.343,1.831,false,3);
 ring(face,-.29,1.34,2.25,false,.28);ring(face,.43,1.22,1.81,false,1.5);ring(face,-.89,1.28,1.44,false,1.4);
 }
 seed=22;
 let sy=Math.floor(sea);c.fillStyle='#0c1119';c.fillRect(0,sy,w,h-sy);
 for(let i=0;i<h-sy;i+=2){let f=i/(h-sy);let offset=(rand()-.5)*(3+f*90)+sin(44*f+t*.35)*f*24;
 c.globalAlpha=(.33+rand()*.57)*(1-.67*f);
 c.drawImage(el,0,Math.max(0,sy-i*1.37-2-rand()*9*f),w,2,offset,sy+i,w,2)}
 c.globalAlpha=1;
 for(let i=0;i<650;i++){let y=rand();c.fillStyle='rgba(255,201,137,'+rand()*.55*(1-y)+')';c.fillRect(X+.5*R+(rand()-.5)*(rand()*1.3+.03)*R,sea+y*(h-sea),rand()*(7+y*35),1.4)}
 }
 function frame(now){if(stop)return;
 if(!document.hidden&&moving&&now-then>42){t+=Math.min(80,now-then)/1000;then=now;ax+=(mx-ax)*.065;ay+=(my-ay)*.065;draw()}
 if(moving)raf=requestAnimationFrame(frame)}
 banner.onpointermove=e=>{let b=banner.getBoundingClientRect();mx=2*(e.clientX-b.left)/b.width-1;my=2*(e.clientY-b.top)/b.height-1};
 banner.onpointerleave=()=>{mx=my=0};
 let visible=false
 function syncMotion(){
  let requested=visible&&!document.hidden&&!reduce.matches&&!state.reduceOrbit
  if(requested===moving)return
  moving=requested
  if(moving)raf=requestAnimationFrame(frame)
  else cancelAnimationFrame(raf)
 }
 const view=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;syncMotion()})
 view.observe(el)
 reduce.addEventListener('change',syncMotion)
 document.addEventListener('visibilitychange',syncMotion)


 let observer=new ResizeObserver(setup);observer.observe(banner);setup();
 return ()=>{stop=true;cancelAnimationFrame(raf);observer.disconnect();view.disconnect();reduce.removeEventListener('change',syncMotion);document.removeEventListener('visibilitychange',syncMotion)}
}


const cleanup = sky(canvas)
return () => {
 cleanup()
 canvas.parentElement?.removeAttribute('data-active')
}
}
