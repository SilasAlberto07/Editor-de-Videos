# Trilhas originais do Editor de Vídeos, feitas por síntese (nenhuma gravação ou amostra de terceiros).
import numpy as np, subprocess, sys, os
from scipy.signal import butter, sosfilt
SR=48000; rng=np.random.default_rng(7)
hz=lambda m:440*2**((m-69)/12)
class Faixa:
    def __init__(s,bpm,comp,sw=0): s.b=60/bpm; s.comp=comp; s.n=int(round(comp*4*s.b*SR)); s.bus={}; s.sw=sw
    def t(s,beat):
        q=beat*2; 
        if s.sw and abs(q-round(q))<1e-6 and round(q)%2==1: beat+=s.sw/2
        return beat*s.b
    def poe(s,nome,beat,som,g=1,pan=0):
        B=s.bus.setdefault(nome,np.zeros((2,s.n),np.float32)); i=int(s.t(beat)*SR)%s.n
        l,r=np.cos((pan+1)*np.pi/4)*1.414*g,np.sin((pan+1)*np.pi/4)*1.414*g
        som=np.atleast_2d(som); L=som[0]; R=som[-1]; k=0
        while k<len(L): # dá a volta: a música emenda sem corte
            m=min(len(L)-k,s.n-i); B[0,i:i+m]+=L[k:k+m]*l; B[1,i:i+m]+=R[k:k+m]*r; k+=m; i=0
def env(n,a,d_,s,r,dur):
    t=np.arange(n)/SR; e=np.minimum(1,t/a)*(s+(1-s)*np.exp(-t/d_)); return e*np.where(t>dur,np.exp(-(t-dur)/r),1)
def lp(x,f,o=2): return sosfilt(butter(o,min(f,SR*.45),'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return sosfilt(butter(o,f,'high',fs=SR,output='sos'),x)
C={}
def memo(f):
    def g(*a):
        k=(f.__name__,)+a
        if k not in C: C[k]=f(*a)
        return C[k]
    return g
@memo
def piano(m,dur,brilho=1.):
    f=hz(m); n=int((dur+1.2)*SR); t=np.arange(n)/SR; o=np.zeros(n)
    for k in range(1,14):
        fk=f*k*np.sqrt(1+.0004*k*k)
        if fk>9000: break
        a=np.exp(-.38*(k-1)/brilho)/k**.6; d=2.6*(60/m)**1.5/(1+.35*k)
        for c in(-.0004,.0005): o+=a*np.sin(2*np.pi*fk*(1+c)*t+k)*(.7*np.exp(-t/d)+.3*np.exp(-t/(d*3)))
    ruido=lp(rng.standard_normal(n),1800)*np.exp(-t/.012)*.25
    return ((o*.35+ruido)*np.minimum(1,t/.003)*np.where(t>dur,np.exp(-(t-dur)/.22),1)).astype(np.float32)
@memo
def rhodes(m,dur):
    f=hz(m); n=int((dur+.8)*SR); t=np.arange(n)/SR
    x=np.sin(2*np.pi*f*t+1.5*np.exp(-t/.5)*np.sin(2*np.pi*f*t)+.35*np.exp(-t/.06)*np.sin(2*np.pi*f*7*t))
    return (x*env(n,.004,1.4,.25,.18,dur)*(1+.18*np.sin(2*np.pi*4.6*t))*.5).astype(np.float32)
@memo
def pad(m,dur,cor):
    f=hz(m); n=int((dur+1.5)*SR); t=np.arange(n)/SR; o=np.zeros((2,n))
    for c in range(2):
        for d in(-.006,-.002,.0025,.0065):
            ph=rng.random()*6; fr=f*(1+d*(1 if c else -1))
            for k in range(1,int(min(18,cor*3/f+2))): o[c]+=np.sin(2*np.pi*fr*k*t+ph*k)/k
        o[c]=lp(o[c],cor)
    return (o*.12*np.minimum(1,t/.7)**1.5*np.where(t>dur,np.exp(-(t-dur)/.5),1)).astype(np.float32)
@memo
def corda(m,dur,bri):
    # corda pulsada: gera num período inteiro + meio e estica até a nota exata
    f=hz(m); n=int((dur+.5)*SR); N=int(SR/f); f0=SR/(N+.5); M=int(n*f/f0)+N+4; y=np.zeros(M); y[:N]=lp(rng.uniform(-1,1,N),bri); y[:N]-=y[:N].mean(); g=.5**(1/(f*.55)); k=N+1
    while k<M:
        m2=min(N-1,M-k); y[k:k+m2]=g*.5*(y[k-N:k-N+m2]+y[k-N-1:k-N-1+m2]); k+=m2
    t=np.arange(n)/SR; y=np.interp(np.arange(n)*f/f0,np.arange(M),y); y/=abs(y).max(); return (y*np.minimum(1,t/.001)*np.where(t>dur,np.exp(-(t-dur)/.08),1)).astype(np.float32)
@memo
def baixo(m,dur,sujo):
    f=hz(m); n=int((dur+.15)*SR); t=np.arange(n)/SR; x=np.sin(2*np.pi*f*t)+.35*np.sin(4*np.pi*f*t)*np.exp(-t/.3)+.12*np.sin(6*np.pi*f*t)*np.exp(-t/.15)
    return (np.tanh(x*sujo)/np.tanh(sujo)*env(n,.006,.6,.6,.04,dur)*.8).astype(np.float32)
@memo
def sub808(m,dur):
    f=hz(m); n=int((dur+.2)*SR); t=np.arange(n)/SR; ph=2*np.pi*np.cumsum(f*(1+1.5*np.exp(-t/.02)))/SR
    return (np.tanh(1.8*np.sin(ph))*np.exp(-t/.8)*np.where(t>dur,np.exp(-(t-dur)/.05),1)).astype(np.float32)
@memo
def bumbo(p,d):
    n=int(.5*SR); t=np.arange(n)/SR; return ((np.sin(2*np.pi*np.cumsum(p+110*np.exp(-t/.022))/SR)*np.exp(-t/d)+.25*lp(rng.standard_normal(n),4000)*np.exp(-t/.004))*np.minimum(1,(n/SR-t)/.05)).astype(np.float32)
@memo
def caixa(tom,d):
    n=int(.4*SR); t=np.arange(n)/SR; return (.5*np.sin(2*np.pi*tom*t)*np.exp(-t/.05)+.55*lp(hp(rng.standard_normal(n),900),8500)*np.exp(-t/d)).astype(np.float32)
@memo
def palma():
    n=int(.35*SR); t=np.arange(n)/SR; x=lp(hp(rng.standard_normal(n),800),5500); e=sum(np.where(t>=a,np.exp(-(t-a)/.008),0) for a in(0,.011,.023))*.5+np.where(t>.03,np.exp(-(t-.03)/.07),0); return (x*e*.6).astype(np.float32)
@memo
def prato(d):
    n=int((d*6+.02)*SR); t=np.arange(n)/SR; return (hp(rng.standard_normal(n),7500,4)*np.exp(-t/d)*.4).astype(np.float32)
@memo
def sino(m,dur):
    f=hz(m); n=int((dur+1.5)*SR); t=np.arange(n)/SR; return (sum(a*np.sin(2*np.pi*f*r*t)*np.exp(-t/(d)) for r,a,d in((1,1,.9),(2.76,.35,.35),(5.4,.15,.12)))*np.minimum(1,t/.002)*np.minimum(1,(n/SR-t)/.3)*.5).astype(np.float32)
@memo
def lead(m,dur,cor):
    f=hz(m); n=int((dur+.25)*SR); t=np.arange(n)/SR; o=np.zeros(n)
    for d in(-.004,.004):
        for k in range(1,int(min(24,9000/f))): o+=np.sin(2*np.pi*f*(1+d)*k*t+d*900)/k*np.exp(-k*f/cor*(1+3*np.minimum(1,t/.15))*.5)
    return (o*env(n,.004,.2,.35,.06,dur)*.3).astype(np.float32)
NIV=dict(rh=0,mel=-2,v=0,pi=0,uk=0,arp=-1,s=-7,pd=-9,bx=-3,pu=-6,bat=-2,ch=-15) # volume de cada parte, em dB
def fecha(F,nome,mix,rev=(1.6,.18),corte=None,vinil=0):
    seco=np.zeros((2,F.n)); env_=np.zeros((2,F.n))
    for b,(g,r) in mix.items():
        if b not in F.bus: continue
        X=np.fft.rfft(F.bus[b]); fq=np.fft.rfftfreq(F.n,1/SR)
        if b not in('bx','bat','pu'): X*=1/np.sqrt(1+(170/np.maximum(fq,.1))**4) # tira o grave que embola
        y=np.fft.irfft(X,F.n); bl=np.sqrt((y[:,:F.n//4800*4800].reshape(2,-1,4800)**2).mean((0,2))); y*=10**(NIV[b]/20)*g/np.sqrt((np.sort(bl)[len(bl)//2:]**2).mean()); seco+=y; env_+=y*r
    # respiro: o bumbo abaixa um pouco o resto
    n=min(F.n,int(rev[0]*3*SR)); t=np.arange(n)/SR; ir=np.zeros((2,F.n))
    for c in range(2): ir[c,:n]=lp(hp(rng.standard_normal(n),200),5000)*np.exp(-t/(rev[0]/3))*np.minimum(1,t/.01)
    ir/=np.sqrt((ir**2).sum(1,keepdims=True)); w=np.fft.irfft(np.fft.rfft(env_)*np.fft.rfft(ir),F.n); x=seco+w*rev[1]*4
    if vinil:
        q=np.zeros((2,F.n)); i=rng.integers(0,F.n-60,int(F.n/SR*7)); q[:, i]=rng.uniform(-1,1,(2,len(i))); x+=lp(q,5000)*vinil*4+lp(hp(rng.standard_normal((2,F.n)),400),3000)*vinil*.05
    X=np.fft.rfft(x); f=np.fft.rfftfreq(F.n,1/SR); X*=1/np.sqrt(1+(28/np.maximum(f,.1))**6)
    if corte: X*=1/np.sqrt(1+(f/corte)**4)
    x=np.fft.irfft(X,F.n); x/=np.sqrt((x**2).mean()); x=np.tanh(x*.16*1.1)/1.1
    assert np.isfinite(x).all()
    p=subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','2','-i','-','-c:a','pcm_s16le',nome+'.wav'],input=(x*.9).T.astype('<f4').tobytes()); assert p.returncode==0
    print(nome,round(F.n/SR,1),'s pico',round(float(abs(x).max()),2),flush=True)
def acorde(F,bus,som,beat,notas,*a,g=1,abre=.35,rasga=0):
    for i,m in enumerate(notas): F.poe(bus,beat+i*rasga,som(m,*a),g,(i/(max(1,len(notas)-1))-.5)*2*abre)

def lofi():
    F=Faixa(78,16,.18); H=[(38,[60,64,65,69]),(43,[59,62,65,69]),(36,[59,62,64,67]),(33,[60,64,67,71])] # Dm9 G13 Cmaj9 Am9
    M={0:[(0,76,1),(1.5,74,.5),(2,72,1.5)],1:[(1,71,.5),(1.5,74,1),(3,69,1)],2:[(0,67,1),(1,71,.5),(2.5,72,1.5)],3:[(.5,76,.5),(1,74,1),(2.5,71,1.5)]}
    for c in range(16):
        b=c*4; r,ac=H[c%4]; acorde(F,'rh',rhodes,b,ac,1.6*F.b,g=.5,rasga=.02); acorde(F,'rh',rhodes,b+2.5,ac,1.1*F.b,g=.34,rasga=.02)
        F.poe('bx',b,baixo(r,1.4*F.b,1.2),.9); F.poe('bx',b+2.5,baixo(r+(7 if c%2 else 12),.9*F.b,1.2),.7)
        if c%8>=4:
            for q,m,d in M[c%4]: F.poe('mel',b+q,rhodes(m+(0 if c<8 else 0),d*F.b),.42,.2)
        if c not in(0,):
            for q in(0,2.5) if c%2 else(0,1.75,2.5): F.poe('bat',b+q,bumbo(48,.13),.9)
            for q in(1,3): F.poe('bat',b+q,caixa(185,.09),.55)
            for q in np.arange(0,4,.5): F.poe('ch',b+q,prato(.03),.22*(1 if q%1 else .65)*rng.uniform(.8,1.1),.3)
    fecha(F,'lofi',{'rh':(1,.5),'mel':(1,.9),'bx':(1,0),'bat':(1,.15),'ch':(1,.1)},(1.4,.1),7000,.05)
def conversa():
    F=Faixa(96,16); H=[(41,[57,60,64,67]),(43,[59,62,67,69]),(40,[55,59,62,67]),(45,[57,60,64,67])]
    pat=[0,2,1,3,2,1,3,2]
    for c in range(16):
        b=c*4; r,ac=H[c%4]
        for i in range(8): F.poe('v',b+i*.5,corda(ac[pat[i]]+(12 if i in(3,6) else 0),.9,3800),.5*rng.uniform(.8,1.05),-.35+.1*pat[i])
        acorde(F,'pd',pad,b,ac[:3],3.6*F.b,1200,g=.6)
        for q in(0,1.5,2.5): F.poe('bx',b+q,baixo(r,.8*F.b,1.1),.75)
        if c>=4:
            for q in(0,2): F.poe('bat',b+q,bumbo(52,.11),.7)
            for q in(1,3): F.poe('bat',b+q,palma(),.33)
            for q in np.arange(.5,4,1): F.poe('ch',b+q,prato(.025),.25,.25)
        if c>=8:
            for q,k in((0,3),(1,2),(1.5,1),(3,2)): F.poe('s',b+q,sino(ac[k]+12,.6),.16,.4)
    fecha(F,'conversa',{'v':(1,.4),'pd':(1,.7),'bx':(1,0),'bat':(1,.2),'ch':(1,.1),'s':(1,1)},(1.5,.1))
def motivacao():
    F=Faixa(118,24); H=[(36,[60,64,67]),(43,[59,62,67]),(45,[60,64,69]),(41,[60,65,69])]
    mel=[(0,79),(1.5,76),(2,74),(3,72)],[(0,74),(1.5,71),(2,67),(3,71)],[(0,72),(1.5,76),(2,76),(3,79)],[(0,81),(1.5,79),(2,77),(3,76)]
    for c in range(24):
        b=c*4; r,ac=H[c%4]; f=c//8
        for i in range(8): F.poe('pi',b+i*.5,piano(ac[[0,2,1,2][i%4]]+(12 if i%4==1 else 0),.8,1.),.45 if i%4 else .6,-.2+.1*(i%4))
        acorde(F,'pd',pad,b,[r+12]+ac,3.8*F.b,1500+900*f,g=.5+.2*f)
        if f>=1:
            for q in np.arange(0,4,.5): F.poe('bx',b+q,baixo(r,.42*F.b,1.6),.6)
            for q in range(4): F.poe('bat',b+q,bumbo(50,.15),.75)
        if f==2:
            for q in(1,3): F.poe('bat',b+q,palma(),.5); F.poe('bat',b+q,caixa(200,.12),.3)
            for q in np.arange(.5,4,1): F.poe('ch',b+q,prato(.05),.35,.2)
        if f>=1:
            for q,m in mel[c%4]: F.poe('mel',b+q,piano(m,1.2,1.3),.5,.15)
        if c in(7,15):
            for q in np.arange(2,4,.25): F.poe('bat',b+q,caixa(200,.08),.12+.1*(q-2))
    fecha(F,'motivacao',{'pi':(1,.6),'pd':(1,.5),'bx':(1,0),'bat':(1,.15),'ch':(1,.1),'mel':(1,.9)},(2.2,.13))
def suspense():
    F=Faixa(84,16); H=[(33,[57,60,64]),(33,[57,60,65]),(29,[53,57,60]),(28,[52,56,59])]
    for c in range(16):
        b=c*4; r,ac=H[c%4]; acorde(F,'pd',pad,b,[r+12,r+19]+ac[1:2],3.9*F.b,520,g=1.)
        for i in range(8): F.poe('pu',b+i*.5,baixo(r+12,.22*F.b,2.),.55 if i%4==0 else .3)
        F.poe('bat',b,bumbo(38,.3),.9); F.poe('bat',b+.5,bumbo(38,.2),.45)
        for q in np.arange(0,4,.25): F.poe('ch',b+q,prato(.012),.14 if q%1 else .28,.4*np.sin(q*2+c))
        if c%2: F.poe('pi',b+1,piano(ac[2]+12,2.,.8),.45,.3); F.poe('pi',b+2.5,piano(ac[1]+12,2.,.8),.4,-.3)
        if c>=8: F.poe('s',b+3,sino(ac[0]+24,1.),.13,-.4)
    fecha(F,'suspense',{'pd':(1.9,.5),'pu':(1,.2),'bat':(1,.5),'ch':(1,.4),'pi':(1,1.4),'s':(1,1.6)},(3.2,.17))
def tecnologia():
    F=Faixa(112,16); H=[(40,[59,64,67,71]),(36,[60,64,67,71]),(43,[59,62,67,74]),(38,[57,62,66,69])]
    for c in range(16):
        b=c*4; r,ac=H[c%4]
        for i in range(16): F.poe('arp',b+i*.25,lead(ac[[0,1,2,3,2,1,3,1][i%8]],.18*F.b*1.2,900+1400*(.5-.5*np.cos(2*np.pi*(c*16+i)/128))),.42*(1.15 if i%4==0 else .8),.5*np.sin(i*.9))
        acorde(F,'pd',pad,b,ac[:3],3.8*F.b,1100,g=.55)
        for q in(0,.75,1.5,2.5,3.25): F.poe('bx',b+q,baixo(r,.5*F.b,2.2),.65)
        if c>=4:
            for q in range(4): F.poe('bat',b+q,bumbo(50,.13),.85)
            for q in(1,3): F.poe('bat',b+q,palma(),.4)
            for q in np.arange(.5,4,1): F.poe('ch',b+q,prato(.06),.35,.15)
            for q in np.arange(0,4,.25): F.poe('ch',b+q,prato(.015),.12,-.3)
    fecha(F,'tecnologia',{'arp':(1,.6),'pd':(1,.5),'bx':(1,0),'bat':(1,.12),'ch':(1,.1)},(1.6,.12))
def batida():
    F=Faixa(140,24); H=[(33,[57,60,64]),(29,[53,57,60]),(26,[50,53,57]),(28,[52,56,59])]
    fr=[(0,2),(1.5,1),(2,2),(3,0),(4.5,1),(5,2),(6,1)]
    for c in range(0,24,2):
        b=c*4; r,ac=H[c//2%4]
        for q,k in fr: F.poe('s',b+q,sino(ac[k]+12,.5),.4,.25); F.poe('pi',b+q,piano(ac[k]+12,.7,.9),.3,-.25)
        acorde(F,'pd',pad,b,ac,7.6*F.b,800,g=.5)
        if c>=4:
            for q,d in((0,1.3),(2.5,.8),(5,1.),(6.5,1.)): F.poe('bx',b+q,sub808(r if q!=6.5 else r+12,d*F.b),.8); F.poe('bat',b+q,bumbo(52,.09),.6)
            for q in(2,6): F.poe('bat',b+q,palma(),.6); F.poe('bat',b+q,caixa(210,.1),.35)
            for q in np.arange(0,8,.5): F.poe('ch',b+q,prato(.022),.3,.1)
            for q in((3.5,3.67,3.83) if c%4 else (7,7.125,7.25,7.375,7.5,7.625,7.75,7.875)): F.poe('ch',b+q,prato(.018),.24,-.2)
    fecha(F,'batida',{'s':(1.3,.8),'pi':(1,.6),'pd':(1,.6),'bx':(1,0),'bat':(1,.12),'ch':(1,.05)},(1.8,.11))
def emocao():
    F=Faixa(68,16); H=[(45,[57,60,64]),(41,[57,60,65]),(36,[55,60,64]),(43,[55,59,62])]
    mel=[(0,76,2),(2,74,1),(3,72,1)],[(0,72,2.5),(3,69,1)],[(0,67,1.5),(2,72,1),(3,76,1)],[(0,74,3),(3,71,1)]
    for c in range(16):
        b=c*4; r,ac=H[c%4]; F.poe('pi',b,piano(r,3.6*F.b,.8),.6)
        for i,k in enumerate([0,1,2,1,2,1,2,1]): F.poe('pi',b+i*.5+.012*i%.03,piano(ac[k],1.4,.7),.3*rng.uniform(.85,1.1),-.25+.15*k)
        acorde(F,'pd',pad,b,[r+12]+ac,3.9*F.b,900 if c<8 else 1500,g=.45 if c<8 else .8)
        if c>=4:
            for q,m,d in mel[c%4]: F.poe('mel',b+q,piano(m,d*F.b,.9),.55,.15)
        if c>=8:
            F.poe('bx',b,baixo(r,3.4*F.b,1.),.4)
    fecha(F,'emocao',{'pi':(1,.9),'pd':(1,.6),'mel':(1,1.1),'bx':(1,0)},(3.,.15))
def alegre():
    F=Faixa(112,16,.08); H=[(36,[60,64,67,72]),(45,[57,60,64,69]),(41,[60,65,69,72]),(43,[59,62,67,71])]
    mel=[(0,79),(.5,79),(1.5,76),(2.5,79),(3,81)],[(0,76),(1,72),(1.5,76),(2.5,74)],[(0,77),(.5,77),(1.5,81),(2.5,79),(3,77)],[(0,74),(1,79),(2,74),(3,71)]
    for c in range(16):
        b=c*4; r,ac=H[c%4]
        for q,g in((0,.7),(1,.45),(1.5,.55),(2.5,.6),(3,.45),(3.5,.5)): acorde(F,'uk',corda,b+q,ac,.35,5200,g=.32*g/.6,rasga=.018 if g>.5 else .01)
        F.poe('bx',b,baixo(r,.8*F.b,1.1),.7); F.poe('bx',b+2,baixo(r+7 if r<43 else r-5,.8*F.b,1.1),.6)
        if c>=4:
            for q in(0,2): F.poe('bat',b+q,bumbo(55,.1),.7)
            for q in(1,3): F.poe('bat',b+q,palma(),.5)
            for q in np.arange(0,4,.5): F.poe('ch',b+q,prato(.03),.24 if q%1 else .14,.3)
        if c>=8:
            for q,m in mel[c%4]: F.poe('mel',b+q,sino(m,.4),.3,.2); F.poe('mel',b+q,corda(m,.5,4000),.45,.2)
    fecha(F,'alegre',{'uk':(1,.3),'bx':(1,0),'bat':(1,.2),'ch':(1,.1),'mel':(1,.7)},(1.2,.1))
for f in [lofi,conversa,motivacao,suspense,tecnologia,batida,emocao,alegre]:
    if len(sys.argv)<2 or f.__name__ in sys.argv[1:]: C.clear(); f()
