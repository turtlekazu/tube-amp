import numpy as np
from scipy.optimize import least_squares
T="""200 42 30 2000 3.0 20 31
200 39 40 2500 2.6 26 38
200 37 50 2500 2.5 30 45
250 55 30 2000 4.9 18 27
250 55 30 4500 3.2 27 40
250 52 40 3000 4.0 26 36
250 50 50 2500 4.4 26 39
250 48 60 2000 4.7 26 38
250 48 60 2700 4.1 30 45
250 45 80 1500 5.0 26 41
300 65 40 2500 6.7 20 30
300 63 50 2000 7.2 21 29
300 63 50 3000 6.1 26 37
300 61 60 2400 6.6 26 37
300 61 60 3400 5.6 30 44
300 58 80 1700 7.5 26 37
350 76 50 3600 7.8 26 38
350 76 50 5000 6.2 30 45
350 74 60 2000 10.2 21 30
350 74 60 3000 8.3 26 38
350 74 60 4000 7.0 30 44
350 71 80 2200 9.6 26 39
400 91 40 5000 8.4 26 37
400 89 50 3000 11.5 21 31
400 89 50 4000 9.4 25 38
400 87 60 3500 10.5 26 38
400 87 60 5000 8.3 30 46
400 84 80 2500 12.5 25 37
450 104 40 6000 9.5 26 38
450 102 50 5000 10.7 27 39
450 102 50 6500 9.0 30 45
450 100 60 4000 12.5 26 38
450 100 60 5500 10.1 30 44
450 97 80 2000 17.8 21 30
450 97 80 3000 14.6 26 37
450 97 80 4500 11.5 31 45"""
D=np.array([list(map(float,l.split())) for l in T.splitlines()])
def ip(p,vg,vp):
    mu,ex,k1,kp,kv=p;vp=np.maximum(vp,1e-6);a=kp*(1/mu+vg/np.sqrt(kv+vp*vp));return 2/k1*np.maximum(vp/kp*np.logaddexp(0,a),1e-30)**ex
th=2*np.pi*np.arange(64)/64
def sim(p,Vp,Vg,RL):
    # Transformer coupled: DC sits at the supply voltage, AC moves on the load line. The shift in mean current is solved too.
    n=len(Vp);vg=-Vg[:,None]*(1-np.cos(th)) ;i0=ip(p,-Vg,Vp);idc=i0.copy()
    lo0=np.zeros((n,64));
    for _ in range(25):
        lo=np.zeros((n,64))+1e-3;hi=np.full((n,64),4000.)
        for _ in range(36):
            m=(lo+hi)/2;f=m+RL[:,None]*(ip(p,vg,m)-idc[:,None])-Vp[:,None];hi=np.where(f>0,m,hi);lo=np.where(f>0,lo,m)
        i=ip(p,vg,(lo+hi)/2);new=i.mean(1)
        if np.max(abs(new-idc))<1e-6:break
        idc=new
    F=np.fft.rfft(i,axis=1)/32;h=abs(F);return i0*1e3,h[:,1]**2/2*RL,-20*np.log10(h[:,2]/h[:,1]+1e-9),-20*np.log10(h[:,3]/h[:,1]+1e-9)
def rep(n,p,D):
    a=sim(p,D[:,0],D[:,1],D[:,3]);e=[a[0]/D[:,2]-1,a[1]/D[:,4]-1,a[2]-D[:,5],a[3]-D[:,6]]
    print(f"{n}: Ip error mean|{100*abs(e[0]).mean():.1f}%| output |{100*abs(e[1]).mean():.1f}%| H2 |{abs(e[2]).mean():.1f}|dB max{abs(e[2]).max():.1f} H3 |{abs(e[3]).mean():.1f}|dB max{abs(e[3]).max():.1f}");return a
def fitstat(D,p0,extra=None):
    # Static data only (current at the operating points), optionally mu/rp. Distortion figures are not used.
    def r(q):
        p=np.exp(q);o=list((ip(p,-D[:,1],D[:,0])*1e3/D[:,2]-1)*20)
        for(vp,vg,mu,rp)in extra or[]:
            g=(ip(p,vg+.1,vp)-ip(p,vg-.1,vp))/.2;y=(ip(p,vg,vp+.5)-ip(p,vg,vp-.5));o+=[(g/y/mu-1)*20,(1/y/rp-1)*20]
        return o+list((q-np.log(p0))*0.3)
    return np.exp(least_squares(r,np.log(p0)).x)
if __name__=="__main__":
    K=np.array([3.95,1.4,1550,65,300]);rep("Koren coefficients",K,D)
    p=fitstat(D,K,[(300,-61,3.85,700)]);print(p.round(3));a=rep("refit from static data only",p,D)
    for i in(14,21,35):print(D[i],[round(float(x[i]),1) for x in a])
