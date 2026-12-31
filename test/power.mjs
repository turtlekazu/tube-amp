import {load,run,settle} from './combinations.mjs';
// Mains switch: silent when cold, warms up in the right order, ends up exactly where the hot amplifier is, dies away when switched off
const D=['ECC83','ECC82','6DJ8'],P=['300B','252A','2A3','EL34','KT88'],R=['GZ34','274B','5U4G'],db=v=>(20*Math.log10(v+1e-12)).toFixed(0);
const tel=x=>Array.from(new Float32Array(x.memory.buffer,x.telemetry(),30)),rms=(o,a,b)=>{let e=0;for(let i=a;i<b;i++)e+=o[i]*o[i];return Math.sqrt(e/(b-a))},pk=o=>o.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
const mus=i=>.35*Math.sin(i*.0288)+.15*Math.sin(i*.12);let bad=0;const check=(ok,t)=>{if(!ok){bad++;console.log('NG',t)}};
for(const [d,p,r] of [[0,0,1],[1,1,2],[2,2,0],[0,3,0],[0,4,2],[1,4,1],[0,0,0]]){
 const n=`${D[d]}/${P[p]}/${R[r]}`,x=await load(),h=await load();for(const y of[x,h]){y.set_config(d,p,r,0,1);y.set_params(3,.8,0)}
 x.set_power(0);settle(x);settle(h);const cold=run(x,mus,24000);check(pk(cold)<1e-3,n+' not silent when cold '+pk(cold));
 x.set_power(1);const w=run(x,mus,48000*8);run(h,mus,48000*8);tel(x);tel(h);const a=run(x,mus,24000),b=run(h,mus,24000),full=rms(b,0,24000),tx=tel(x),th=tel(h);
 const t50=(()=>{for(let i=0;i<w.length;i+=480)if(rms(w,i,i+2400)>full*.5)return(i/48000).toFixed(1);return'-'})();
 const g=full/rms(a,0,24000);check(Math.abs(g-1)<.05,n+' loudness '+g);let q=0;for(let i=0;i<24000;i++)q=Math.max(q,Math.abs(a[i]*g-b[i]));
 check(pk(w)<1,n+' thump '+pk(w));check(Math.abs(tx[4]/th[4]-1)<.005,n+` B+ ${tx[4]} ${th[4]}`);check(q<.02*Math.max(pk(b),.1),n+' differs from hot '+q);
 x.set_power(0);const off=run(x,mus,48000*5);check(rms(off,48000*4,48000*5)<full*.03,n+' does not die away');
 console.log(n.padEnd(16),'half loudness after',t50,'s | peak while warming',db(pk(w)),'dB, playing',db(pk(b)),'| warm vs hot',db(q),'dB | off: 0.5 s',db(rms(off,21600,26400)/full),'1 s',db(rms(off,45600,50400)/full),'2 s',db(rms(off,93600,98400)/full),'dB | fails',tel(x)[11]);
 check(tel(x)[11]===0,n+' failures')}
{let n=0;for(let p=0;p<5;p++)for(let d=0;d<3;d++)for(const w of[1,100]){const x=await load();x.set_config(d,p,p%3,0,1);x.set_params(w,.8,0);x.set_power(0);settle(x);for(let k=0;k<30;k++){x.set_power(k*7%3?1:0);x.tap(k%4,k&1,1.2);const o=run(x,i=>.8*Math.sin(i*.03)+.2*Math.sin(i*.9),4800);if(o.some(v=>!isFinite(v)))bad++}n++;check(tel(x)[11]===0,`flicking ${P[p]} ${D[d]} ${w} W ${tel(x)[11]}`)}console.log('flicked the switch in',n,'conditions, problems',bad)}
process.exitCode=bad?1:0;
