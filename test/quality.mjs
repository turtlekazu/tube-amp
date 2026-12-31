import {load,tel,run,settle,harm} from './combinations.mjs';
const S=f=>a=>i=>a*Math.sin(2*Math.PI*f*i/48000);
const P=['300B','252A','2A3','EL34','KT88'];
console.log('Distortion (1 W / 4 W, 8 ohms, ECC83, matched circuit) and hum');
for(let p=0;p<5;p++){let s=P[p];const x=await load();x.set_config(0,p,1,1,1);x.set_params(1,.5,0);settle(x);const nz=run(x,()=>0,48000);const g1=tel(x)[7];for(const w of[1,4]){x.set_params(w,.5,0);run(x,S(1000)(1),24000);const h=harm(run(x,S(1000)(1),48000),1000,48000);s+=` | ${w}W H2=${(100*h[1]/h[0]).toFixed(2)} H3=${(100*h[2]/h[0]).toFixed(2)}`}
 // 100 Hz hum
 const hh=harm(nz,100,48000);s+=` hum100=${(20*Math.log10(hh[0]/.5)).toFixed(0)}dB`;console.log(s)}
console.log('Aliasing: non-harmonic content with loud treble');
for(const min of[88000,176000])for(const f of[7000,11000])for(const w of[1,4,10]){const x=await load(48000,min);x.set_params(w,.5,0);settle(x);run(x,S(f)(1),24000);const o=run(x,S(f)(1),48000);let bf=0,ba=0,at=0;for(let k=200;k<20000;k+=1000/1){let a=0,b=0;const fq=Math.round(k/1000)*1000;if(fq==0)continue;for(let i=0;i<48000;i++){const q=2*Math.PI*fq*i/48000;a+=o[i]*Math.cos(q);b+=o[i]*Math.sin(q)}const m=Math.hypot(a,b)/24000;if(fq%f==0){if(fq==f)bf=m}else if(m>ba){ba=m;at=fq}}console.log(`internal ${min>9e4?192:96}k ${f}Hz ${w}W worst alias ${(20*Math.log10(ba/bf)).toFixed(0)}dB @${at}`)}
{const x=await load();x.set_params(3,.8,0);settle(x);let r=1;const mus=i=>{r=(r*16807)%2147483647;const e=.35*Math.exp(-(i%12000)/5000);return e*(Math.sin(i*.0144)+.6*Math.sin(i*.0431)+.3*Math.sin(i*.13)+.2*(r/1073741824-1))};
const rms=o=>Math.sqrt(o.reduce((a,v)=>a+v*v,0)/o.length);
for(let p=0;p<5;p++){x.set_config(0,p,1,0,1);run(x,mus,48000*10);const w=rms(run(x,mus,96000));x.set_params(3,.8,1);run(x,mus,48000);const d=rms(run(x,mus,96000));x.set_params(3,.8,0);run(x,mus,24000);console.log(P[p],'level vs bypass',(20*Math.log10(w/d)).toFixed(2),'dB match',tel(x)[9].toFixed(2))}
let mx=0,prev=0;x.set_config(1,1,0,0,1);const o=run(x,S(100)(.3),48000);for(let i=1;i<o.length;i++)mx=Math.max(mx,Math.abs(o[i]-o[i-1]));console.log('largest step during a tube swap',mx.toFixed(4),'(natural slope of the 100 Hz sine',(0.3*.8*2*Math.PI*100/48000).toFixed(4)+')');
let z=0,k=0;for(const v of o){if(Math.abs(v)<1e-4){k++;z=Math.max(z,k)}else k=0}console.log('silence',(z/48).toFixed(0),'ms')}
{const x=await load(44100);settle(x);console.log('44.1k OK os',tel(x)[16])}
