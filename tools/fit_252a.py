import numpy as np
from scipy.optimize import least_squares
from fit import ip,sim,rep,D as D3
# Vp,Vg,Ip,mu,rp,RL,P,H2,H3
W=np.array([list(map(float,l.split())) for l in """300 45 19 5.08 2300 8000 2.0 26 36
300 40 31 5.14 1850 4000 2.5 25 37
300 40 31 5.14 1850 5000 2.2 28 41
300 35 46 5.20 1600 2500 2.4 26 41
350 50 30 5.10 1850 6000 3.1 27 39
350 45 45 5.16 1600 3500 3.6 27 40
400 60 29 5.08 1900 8000 3.7 28 40
400 55 44 5.12 1650 2500 5.4 21 39
400 55 44 5.12 1650 4000 5.0 26 38
400 55 44 5.12 1650 5000 4.5 28 42
400 50 60 5.18 1500 2500 5.2 26 38
400 50 60 5.18 1500 3000 5.0 28 41
400 45 78 5.20 1350 1500 4.9 25 38
450 70 30 5.06 1950 8000 5.2 26 37
450 65 44 5.10 1650 5000 6.2 26 38
450 60 60 5.14 1500 3000 6.9 25 37
475 70 43 5.10 1700 6000 6.5 27 39
475 65 59 5.14 1500 4000 7.3 27 40
450 55 78 5.18 1350 2500 6.8 27 41
500 75 43 5.08 1700 6000 7.4 25 38
500 70 58 5.12 1500 4000 8.3 26 38""".splitlines()])
A=np.column_stack([W[:,0],W[:,1],W[:,2],W[:,5],W[:,6],W[:,7],W[:,8]])
def der(p,vp,vg):
    g=(ip(p,vg+.1,vp)-ip(p,vg-.1,vp))/.2;y=ip(p,vg,vp+.5)-ip(p,vg,vp-.5);return g/y,1/y
lo=np.log([3,1.2,200,20,100]);hi=np.log([8,1.7,9000,400,1000])
def fit(idx,D,mu=None,rp=None):
    d=D[idx]
    def r(q):
        p=np.exp(q);o=list((ip(p,-d[:,1],d[:,0])*1e3/d[:,2]-1)*20)
        if mu is not None:
            m,z=der(p,d[:,0],-d[:,1]);o+=list((m/mu[idx]-1)*20)+list((z/rp[idx]-1)*20)
        return o
    best=None
    for ex in(1.3,1.5):
        for kp in(50,120):
            s=least_squares(r,np.log([4.8,ex,1500,kp,300]),bounds=(lo,hi))
            if best is None or s.cost<best.cost:best=s
    return np.exp(best.x)
al=np.arange(len(A));p=fit(al,A,W[:,3],W[:,4]);print("252A coefficients",p.round(3))
a=rep("252A static data only -> predicted distortion",p,A);m,z=der(p,A[:,0],-A[:,1]);print("mu error %.1f%% rp error %.1f%%"%(100*abs(m/W[:,3]-1).mean(),100*abs(z/W[:,4]-1).mean()))
print("official P/H2/H3 -> predicted");[print(A[i].astype(float)," -> ",[round(float(x[i]),1) for x in a]) for i in range(len(A))]
bl=[i for i in al if i not in(7,)];print("signed H2, H3 difference",(a[2]-A[:,5]).mean().round(2),(a[3]-A[:,6]).mean().round(2))
# As if only one operating point survived (one line in a tube manual): 450V -60V 60mA mu5.14 rp1500, with ex=1.4 and kv=300 fixed
from scipy.optimize import least_squares as L
def one(q):
    pp=np.array([np.exp(q[0]),1.4,np.exp(q[1]),np.exp(q[2]),300]);m,z=der(pp,np.array([450.]),np.array([-60.]));return [ip(pp,-60.,np.array([450.]))[0]*1e3/60-1,m[0]/5.14-1,z[0]/1500-1]
s=L(one,np.log([5,1500,60]),bounds=(np.log([3,100,10]),np.log([8,20000,1000])));q=s.x;p1=np.array([np.exp(q[0]),1.4,np.exp(q[1]),np.exp(q[2]),300]);print("single-point coefficients",p1.round(2),"residual",np.round(s.fun,3));rep("252A single point -> predicted",p1,A)
q3=fit(np.arange(len(D3)),D3);print("300B refit (constrained)",q3.round(2));rep("300B static data only",q3,D3)
