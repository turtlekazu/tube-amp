import {load,tel,run,settle} from './combinations.mjs';
// Every tube x both modes x overload with treble, bass and noise. Also measures the worst load.
let bad=0,n=0,wm=0;for(const auto of[1,0])for(let p=0;p<5;p++)for(let d=0;d<3;d++)for(let ld=0;ld<2;ld++){const x=await load();x.set_config(d,p,2-p%3,ld,auto);x.set_params(3,.5,0);settle(x);tel(x);let r=1;const G=[i=>Math.sin(i*1.44),i=>Math.sin(i*2.2),i=>Math.sin(i*.9),i=>Math.sin(i*.005),i=>{r=(r*16807)%2147483647;return r/1073741824-1},i=>(i>>6)&1?1:-1,i=>i%997==0?1:0];
 for(const w of[10,50,200])for(let g=0;g<G.length;g++){x.set_params(w,.5,0);const t0=performance.now();const o=run(x,G[g],6000);const ld1=(performance.now()-t0)/1.25;const t=tel(x);n++;wm=Math.max(wm,ld1);if(t[11]>0||t[6]>120||o.some(v=>!isFinite(v))){bad++;if(bad<12)console.log('NG',auto,p,d,ld,w,g,'fail',t[11],'pk',t[6].toFixed(0))}}}
console.log('conditions',n,'flagged',bad,'max load',wm.toFixed(0)+'%');
