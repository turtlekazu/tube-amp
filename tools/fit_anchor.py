import numpy as np
from scipy.optimize import least_squares as L
from fit import ip,sim
def der(p,vp,vg):
    g=(ip(p,vg+.02,vp)-ip(p,vg-.02,vp))/.04;y=ip(p,vg,vp+.5)-ip(p,vg,vp-.5);return g/y,1/y
def one(n,vp,vg,ia,mu,rp,ex=1.4,kv=300,op=None):
    best=None
    for kp0 in(20,60,200,600):
        f=lambda q:[ip([np.exp(q[0]),ex,np.exp(q[1]),np.exp(q[2]),kv],vg,np.array([float(vp)]))[0]*1e3/ia-1,*(np.array(der([np.exp(q[0]),ex,np.exp(q[1]),np.exp(q[2]),kv],np.array([float(vp)]),vg)).ravel()/[mu,rp]-1)]
        s=L(f,[np.log(mu*1.03),7,np.log(kp0)],bounds=([np.log(mu*.8),3,1.5],[np.log(mu*1.5),12,7.5]))
        if best is None or s.cost<best.cost:best=s
    q=best.x;p=[np.exp(q[0]),ex,np.exp(q[1]),np.exp(q[2]),kv];print(n,ex,kv,np.round(p,3).tolist(),'residual',np.round(best.fun,3).tolist())
    if op:
        Va,Vg,RL=op;r=sim(p,np.array([Va*1.]),np.array([Vg*1.]),np.array([RL*1.]));print('   operation Ia=%.0fmA P=%.2fW H2=%.1f%% H3=%.1f%%'%(r[0][0],r[1][0],100*10**(-r[2][0]/20),100*10**(-r[3][0]/20)))
    return p
for ex in(1.3,1.4,1.5):one('2A3',250,-45,60,4.2,800,ex,op=(250,45,2500))
for ex in(1.3,1.4,1.5):one('EL34T',250,-15.5,70,10.5,910,ex,op=(349,26,3000))
for ex in(1.3,1.4,1.5):one('KT88T',250,-15,143,8,670,ex)
for ex in(1.3,1.4):one('ECC83',250,-2,1.2,100,62500,ex)
for ex in(1.3,1.4):one('ECC82',250,-8.5,10.5,17,7700,ex)
for ex in(1.3,1.4):
  for kv in(100,300):one('6DJ8',90,-1.3,15,33,2650,ex,kv)
