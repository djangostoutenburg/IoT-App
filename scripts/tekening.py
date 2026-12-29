"""Tekent de stad van het inlogscherm (public/poster.svg) en die van de film na het inloggen (public/film.svg en film-voor.svg).

    python3 scripts/tekening.py public

Wereld in meters: x loopt naar rechtsonder, y naar linksonder, z omhoog."""
import random,math,sys
R=random.Random(7);S=14.6;OX,OY=985,455;W,H=1920,1200;FX=-460;C=.866
o=[];A=o.append
def P(x,y,z=0):return OX+(x-y)*C*S,OY+(x+y)*.5*S-z*S
def f(v):return f'{v:.1f}'.rstrip('0').rstrip('.')
def pts(l):return ' '.join(f(a)+','+f(b) for a,b in l)
def poly(l,c,e=''):A(f'<polygon points="{pts([P(*p) for p in l])}" fill="{c}"{e}/>')
def zicht(x,y,m=90):
    a,b=P(x,y);return FX-m<a<W+m and -m<b<H+230
def meng(c,d,t):
    q=lambda h:[int(h[i:i+2],16) for i in(1,3,5)];return '#'+''.join(f'{round(a+(b-a)*t):02x}' for a,b in zip(q(c),q(d)))
donker=lambda c,t=.3:meng(c,'#1b2b4a',t);licht=lambda c,t=.25:meng(c,'#fff3d6',t)
GM=f'matrix({f(C*S)} {f(.5*S)} {f(-C*S)} {f(.5*S)} {OX} {OY})'
def grond():A(f'<g transform="{GM}">')
def g(x,y,w,h,c,e=''):A(f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="{c}"{e}/>')
def pad(d,c,w,e=''):A(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{f(w)}"{e}/>')
def einde():A('</g>')
LX,LY=.62,-.1
schaduw=[]
def hull(p):
    p=sorted(set(p))
    def half(q):
        r=[]
        for a in q:
            while len(r)>1 and (r[-1][0]-r[-2][0])*(a[1]-r[-2][1])-(r[-1][1]-r[-2][1])*(a[0]-r[-2][0])<=0:r.pop()
            r.append(a)
        return r
    a,b=half(p),half(p[::-1]);return a[:-1]+b[:-1]
def sch(x,y,w,d,h):
    b=[(x,y),(x+w,y),(x+w,y+d),(x,y+d)];schaduw.append('<polygon points="'+pts(hull(b+[(a+LX*h,c+LY*h) for a,c in b]))+'"/>')
def schrond(x,y,r,h):schaduw.append(f'<circle cx="{f(x+LX*h)}" cy="{f(y+LY*h)}" r="{f(r)}"/><path d="M{f(x)} {f(y)}L{f(x+LX*h)} {f(y+LY*h)}" stroke="#12324a" stroke-width=".35"/>')
def doos(x,y,w,d,z,h,c,top=None):
    poly([(x,y+d,z),(x+w,y+d,z),(x+w,y+d,z+h),(x,y+d,z+h)],c);poly([(x+w,y,z),(x+w,y+d,z),(x+w,y+d,z+h),(x+w,y,z+h)],donker(c));poly([(x,y,z+h),(x+w,y,z+h),(x+w,y+d,z+h),(x,y+d,z+h)],top or licht(c))
def gevel(x,y):a,b=P(x,y);A(f'<g transform="matrix({f(C*S)} {f(.5*S)} 0 {S} {f(a)} {f(b)})">')
def zij(x,y):a,b=P(x,y);A(f'<g transform="matrix({f(C*S)} {f(-.5*S)} 0 {S} {f(a)} {f(b)})">')
RAAM=['#2c4a6e','#33557d','#2c4a6e','#ffd98a','#ffc867']
def raam(u,z,w=1.05,h=1.75):
    g(u-.13,-z-h-.13,w+.26,h+.26,'#fffaf0');g(u,-z-h,w,h,R.choice(RAAM));g(u+w/2-.05,-z-h,.1,h,'#fffaf0');g(u,-z-h*.62,w,.1,'#fffaf0');g(u-.2,-z+.1,w+.4,.14,'#00000030')
STEEN=['#b5482f','#8f3b2c','#d9774a','#e6b15a','#5d3a35','#c65b3c','#efe0c2','#44566c','#a8513a','#dd8f5a']
DAK=['#4a5568','#c4512f','#3e4a5e','#b0472b']
vorige=[None]
def pand(x,y,w,d,ver,soort,c,k):
    h=ver*2.95+.7;xc=x+w/2;r=w*.62;dak=k
    sch(x,y-d,w,d,h+r*.5)
    poly([(x+w,y-d,0),(x+w,y,0),(x+w,y,h),(x+w,y-d,h)],donker(c,.38))
    poly([(x,y-d,h),(xc,y-d,h+r),(xc,y,h+r),(x,y,h)],licht(dak,.12))
    poly([(x+w,y-d,h),(xc,y-d,h+r),(xc,y,h+r),(x+w,y,h)],donker(dak,.2))
    # dakkapel en schoorsteen
    if R.random()<.6:doos(xc+.3,y-d*.62,.9,.9,h+r*.55,r*.7,donker('#b5482f',.1))
    gevel(x,y);t=h+r
    if soort=='trap':
        n=4;s=w/2/(n+.6);q=[(0,0),(0,-h)]
        for i in range(n):q+=[((i+1)*s,-h-i*r*1.12/n),((i+1)*s,-h-(i+1)*r*1.12/n)]
        q+=[(w-a,b) for a,b in q[::-1]]
    elif soort=='hals':
        q=[(0,0),(0,-h),(w*.1,-h-.35),(w*.2,-h-.5),(w*.27,-h-1.1),(w*.29,-h-r*.98),(w*.5,-h-r*1.3)];q+=[(w-a,b) for a,b in q[-2::-1]]
    elif soort=='klok':
        q=[(0,0),(0,-h),(w*.06,-h-.5),(w*.17,-h-.95),(w*.23,-h-r*.7),(w*.31,-h-r*.98),(w*.5,-h-r*1.12)];q+=[(w-a,b) for a,b in q[-2::-1]]
    elif soort=='lijst':q=[(0,0),(0,-h-r*.72),(w,-h-r*.72),(w,0)]
    else:q=[(0,0),(0,-h),(w*.5,-h-r*1.06),(w,-h),(w,0)]
    p=pts(q);A(f'<polygon points="{p}" fill="{c}"/><polygon points="{p}" fill="url(#lucht)"/>');A(f'<polyline points="{pts(q[1:-1])}" fill="none" stroke="#fff6e3" stroke-width=".26" stroke-linejoin="round"/>')
    if soort=='lijst':g(-.15,-h-r*.72-.35,w+.3,.6,'#fff6e3');g(-.05,-h-r*.72+.3,w+.1,.12,'#00000028')
    n=3 if w>5.6 else 2;st=w/n;ww=min(1.15,st*.6)
    for v in range(1,ver):
        for i in range(n):raam(st*(i+.5)-ww/2,v*2.95+.55,ww,1.8)
    if soort!='lijst' or 1:raam(w/2-.45,h+.45,.9,1.15) if soort!='lijst' else [raam(st*(i+.5)-ww/2,h+.05,ww,1.1) for i in range(n)]
    g(0,-.55,w,.55,'#00000030');g(0,-3.1,w,.13,'#fff6e3')
    dk=R.choice(['#0b3d1e','#1c3f6e','#7a2320','#20303c']);du=R.choice([0,n-1])
    for i in range(n):
        u=st*(i+.5)-ww/2
        if i==du:g(u-.13,-2.75,ww+.26,2.75,'#fffaf0');g(u,-2.6,ww,2.05,dk);g(u,-2.62,ww,.42,'#ffd98a');g(u-.25,-.5,ww+.5,.5,'#cfc7b8')
        else:raam(u,.75,ww,1.85)
    einde()
def rijhuis(x,y,n,c,k):
    w,d,h,r=5.4,9,5.8,3.4
    for i in range(n):
        a=x+i*w
        if not zicht(a,y,190):continue
        sch(a,y-d,w,d,h+1.5);poly([(a+w,y-d,0),(a+w,y,0),(a+w,y,h),(a+w,y-d/2,h+r),(a+w,y-d,h)],donker(c,.38))
        poly([(a,y,h-.1),(a+w,y,h-.1),(a+w,y-d/2,h+r),(a,y-d/2,h+r)],k)
        poly([(a+w-.12,y,h-.1),(a+w,y,h-.1),(a+w,y-d/2,h+r),(a+w-.12,y-d/2,h+r)],licht(k,.3))
        for j in range(1,5):
            t=j/5;p1,p2=P(a,y-d/2*t,h-.1+(r+.1)*t),P(a+w,y-d/2*t,h-.1+(r+.1)*t);A(f'<path d="M{f(p1[0])} {f(p1[1])}L{f(p2[0])} {f(p2[1])}" stroke="#1b2b4a" stroke-opacity=".16" stroke-width="1.2"/>')
        def opdak(u0,u1,t0,t1,cc,e=''):
            z=lambda t:h-.1+(r+.1)*t+.08
            poly([(a+u0,y-d/2*t0,z(t0)),(a+u1,y-d/2*t0,z(t0)),(a+u1,y-d/2*t1,z(t1)),(a+u0,y-d/2*t1,z(t1))],cc,e)
        q=R.random()
        if q<.5:
            for j in range(3):opdak(.6+j*1.3,1.8+j*1.3,.22,.72,'#1d3a63');opdak(.6+j*1.3,1.2+j*1.3,.5,.72,'#3f6ea6')
        elif q<.8:opdak(1.4,2.7,.32,.66,'#fffaf0');opdak(1.55,2.55,.36,.62,'#a9d1ee')
        doos(a+w-1.1,y-d/2-.5,.9,.9,h+r-.5,1.5,donker(c,.1))
        gevel(a,y);g(0,-h,w,h,c);g(0,-h,w,h,'url(#lucht)');g(0,-h-.05,w,.3,'#fff6e3');raam(.7,3.4,1.4,1.5);raam(3.1,3.4,1.4,1.5);raam(.6,.75,2.1,1.75);g(3.3,-2.45,1.3,2.45,'#fffaf0');g(3.43,-2.3,1.04,2.3,R.choice(['#0b3d1e','#1779e0','#d2602a','#20303c']));einde()
GR=[('#1b6b3c','#2a8f4c','#5fb865'),('#23783f','#36a056','#79c56b'),('#15603a','#22824a','#4bab5c'),('#3c7f35','#5aa43f','#9ccb57')]
def boom(x,y,h=6,r=2.4,i=None,s=1):
    if not zicht(x,y):return
    if s:schrond(x,y,r,h)
    i=R.randrange(4) if i is None else i
    a,b=P(x,y);k,u=r*S/40,h*S
    A(f'<path d="M{f(a)} {f(b)}V{f(b-u)}" stroke="#6b4630" stroke-width="{f(max(3.5,r*2.9))}" stroke-linecap="round"/><use href="#b{i}" transform="translate({f(a)} {f(b-u)}) scale({f(k*1.02) if 0 else round(k,3)})"/>')
def struik(x,y,r=.7,i=1):boom(x,y,r*.7,r,i,0)
def lamp(x,y):
    if not zicht(x,y):return
    sch(x,y,.12,.12,5);a,b=P(x,y);A(f'<path d="M{f(a)} {f(b)}v{-5*S}" stroke="#20303c" stroke-width="3"/><circle cx="{f(a)}" cy="{f(b-5.2*S)}" r="26" fill="url(#gloed)"/><path d="M{f(a-7)} {f(b-5.5*S)}h14l-3 13h-8z" fill="#ffe39c" stroke="#20303c" stroke-width="2"/><path d="M{f(a-9)} {f(b-5.5*S)}h18l-9-8z" fill="#20303c"/>')
def bak(x,y,c='#127a38'):sch(x,y,1,1,1.5);doos(x,y,1,1,0,1.45,c);doos(x-.08,y-.08,1.16,1.16,1.45,.22,donker(c,.4));gevel(x,y+1);g(.2,-1.2,.6,.28,'#0a1c14');einde()
def bankje(x,y):
    sch(x,y,2.6,.8,.9)
    for i in(.2,2.1):doos(x+i,y+.1,.18,.6,0,.55,'#20303c')
    doos(x,y,2.6,.14,.75,.65,'#c98a4b');doos(x,y,2.6,.75,.55,.14,'#dba05f')
def mens(x,y,c,b='#20344a',h='#f0c39b',haar='#3a2a22'):
    schrond(x,y,.25,1.3);a,q=P(x,y);A(f'<path d="M{f(a-2.5)} {f(q)}v-12M{f(a+2.5)} {f(q)}v-12" stroke="{b}" stroke-width="4" stroke-linecap="round"/><path d="M{f(a)} {f(q-14)}v-8" stroke="{c}" stroke-width="10" stroke-linecap="round"/><circle cx="{f(a)}" cy="{f(q-32)}" r="4.800" fill="{h}"/><path d="M{f(a-4.8)} {f(q-32)}a4.800 4.800 0 0 1 9.600 0z" fill="{haar}"/>')
def fietser(x,y,c):
    schrond(x,y,.4,1.2);a,q=P(x,y);A(f'<g transform="translate({f(a)} {f(q)})"><g fill="none" stroke="#20303c" stroke-width="2"><ellipse cx="-10" cy="-3" rx="6.500" ry="8"/><ellipse cx="10" cy="-14" rx="6.500" ry="8"/><path d="m-10-3 7-13 11-5 2 7M-3-16l6 7 5-12"/></g><path d="m-3-20 4 9" stroke="#20344a" stroke-width="4.500" stroke-linecap="round"/><path d="m-3-23 4-10" stroke="{c}" stroke-width="9" stroke-linecap="round"/><path d="m2-32 7 8" stroke="{c}" stroke-width="3.500" stroke-linecap="round"/><circle cx="3" cy="-44" r="4.800" fill="#f0c39b"/><path d="M-2-44a5 5 0 0 1 10 0z" fill="#5a3a26"/></g>')
def auto(x,y,c,langs=1):
    l,b=(4.2,1.8) if langs else (1.8,4.2);sch(x,y,l,b,1.4)
    doos(x,y,l,b,.3,.75,c)
    if langs:doos(x+.7,y+.12,2.5,b-.24,1.05,.65,'#26425f',c)
    else:doos(x+.12,y+.9,b and l-.24,2.5,1.05,.65,'#26425f',c)
    for u in((.8,3.3)if langs else(.8,3.3)):
        p=P(x+u,y+b,.35) if langs else P(x+l,y+u,.35);A(f'<ellipse cx="{f(p[0])}" cy="{f(p[1])}" rx="5" ry="6.500" fill="#18222c"/><ellipse cx="{f(p[0])}" cy="{f(p[1])}" rx="2" ry="2.800" fill="#cfd6da"/>')
def boot(x,y,c,dek,kl,kajuit=1):
    z=-1.6;A(f'<g>')
    p=lambda q,zz:[(x+a,y+b,zz) for a,b in q];romp=[(0,.2),(5.6,0),(7.4,1.1),(5.6,2.2),(0,2)]
    poly(p([(-.6,.6),(5.6,.2),(8.4,1.4),(5.8,2.9),(-.4,2.6)],z),'#0d3a72',' opacity=".35"')
    poly([(x,y+2,z),(x+5.6,y+2.2,z),(x+7.4,y+1.1,z+.1),(x+7.4,y+1.1,z+1),(x+5.6,y+2.2,z+.9),(x,y+2,z+.9)],c);poly(p(romp,z+.9),dek);poly([(x+.4,y+1.75,z+.92),(x+5.5,y+1.9,z+.92),(x+6.8,y+1.1,z+.96),(x+5.5,y+.3,z+.92),(x+.4,y+.45,z+.92)],licht('#b9814b',.2))
    if kajuit:doos(x+1,y+.5,2.7,1.2,z+.9,1,'#fffaf0');gevel(x+1,y+1.7);[g(.3+i*.8,.0+.0+-(z+.9)-.8,.5,.45,'#2c4a6e') for i in range(3)];einde()
    else:
        for i in(1.1,2.6,4.1):doos(x+i,y+.4,.4,1.4,z+.9,.3,'#8a5a34')
    A('</g>')
I={'tree':'M12 21v-9M12 15l4-3M12 3a5.500 5.500 0 0 1 5 7.500A4 4 0 0 1 15 17H9a4 4 0 0 1-2-6.500A5.500 5.500 0 0 1 12 3z','bin':'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5','speel':'M4 21V5M9 21V5M4 8.500h5M4 12.500h5M4 16.500h5M9 8c6 0 5 10.500 12 10.500M9 12c4 0 4 9 12 9','bank':'M3 14h18M4.500 6.500h15M4.500 10h15M6 6.500V14M18 6.500V14M5.500 14v6M18.500 14v6','licht':'M7 21V6a3 3 0 0 1 3-3h5M4.500 21h5M13 3h6l1 4h-8z','gras':'M2.500 20h19M6 20c0-5-1-8-3-10M6 20c0-4 .500-6 2-8M12 20c0-7 0-10-2-14M12 20c0-6 1-9 3-11M18 20c0-4-.500-6-2-8M18 20c0-5 1-7 3-9'}
def pin(x,y,z,k,c,n):
    a,b=P(x,y,z);A(f'<g transform="translate({f(a)} {f(b)})"><g><path d="M0 0C-9-13-33-27-33-54a33 33 0 0 1 66 0C33-27 9-13 0 0z" fill="{donker(c,.35)}" transform="translate(4 2)"/><path d="M0 0C-9-13-33-27-33-54a33 33 0 0 1 66 0C33-27 9-13 0 0z" fill="{c}"/><circle cy="-54" r="25.500" fill="#fff"/><g transform="translate(-16.200 -70.200) scale(1.350)" fill="none" stroke="{c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="{I[k]}"/></g></g></g>')

A(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="xMidYMid slice">')
A('''<defs>
<linearGradient id="lucht" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fff0c9" stop-opacity=".28"/><stop offset="1" stop-color="#1b2b4a" stop-opacity=".16"/></linearGradient><radialGradient id="gloed"><stop stop-color="#ffe9a8" stop-opacity=".75"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient>
<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#14508f"/><stop offset=".35" stop-color="#1f74c9"/><stop offset="1" stop-color="#4aa3ea"/></linearGradient><linearGradient id="zon" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#ffd27a" stop-opacity=".34"/><stop offset=".45" stop-color="#ffd27a" stop-opacity="0"/><stop offset="1" stop-color="#0c2a4d" stop-opacity=".26"/></linearGradient>''')
for i,(d,m,l) in enumerate(GR):
    rr=random.Random(i+3);bl=[(-20,4,24),(18,8,25),(0,-14,27),(-8,16,22),(12,-6,24)]
    A(f'<g id="b{i}">'+''.join(f'<circle cx="{x+3}" cy="{y+4}" r="{r}" fill="{d}"/>' for x,y,r in bl)+''.join(f'<circle cx="{x-2}" cy="{y-3}" r="{r-4}" fill="{m}"/>' for x,y,r in bl)+''.join(f'<circle cx="{x-7}" cy="{y-9}" r="{r*.42:.1f}" fill="{l}" opacity=".75"/>' for x,y,r in bl[:3])+''.join(f'<circle cx="{rr.uniform(-28,26):.0f}" cy="{rr.uniform(-28,22):.0f}" r="{rr.uniform(2,4):.1f}" fill="{l}" opacity=".6"/>' for _ in range(9))+'</g>')
A('</defs>')
KADE,WEG,FIETS,GRAS='#e9dcc3','#8b95a1','#c9543f','#79bb62'
# --- grond noord en water
grond();g(-110,-120,240,120,'#86bd6c');g(-110,-7,240,7,KADE)
for i in range(-90,110,2):g(i,-7,.06,7,'#cdbd9f')
for y in(-32,-57,-82):g(-110,y,240,1.8,KADE);g(-110,y+1.8,240,4.6,WEG);pad(f'M-110 {y+4.1}H130','#fff',.16,' stroke-dasharray="2 1.700" opacity=".8"');g(-110,y+6.4,240,1.2,KADE)
g(6,-120,14,120,KADE);g(8,-120,10,120,WEG);g(8,-120,1.6,120,FIETS);g(16.4,-120,1.6,120,FIETS);pad('M13 -120V0','#fff',.18,' stroke-dasharray="2 1.700"');A('<!--s1-->');e2=' stroke-linecap="round"';pad('M13 -90V-4','#fff',1.25);pad('M13 -90V-4','#0b3d1e',.85);pad('M13 -90V-4','#ffd257',.42,' stroke-dasharray=".01 1.900"'+e2);einde()
A(f'<g transform="translate(0 {f(1.6*S)})">');grond();A('<rect x="-110" y="0" width="240" height="16" fill="url(#water)"/>')
for i in range(90):
    x,y=R.uniform(-100,80),R.uniform(1,12.5);A(f'<rect x="{f(x)}" y="{f(y)}" width="{f(R.uniform(1,5))}" height=".14" rx=".07" fill="#fff" opacity="{f(R.uniform(.2,.6))}"'+('')+'/>')
for i in range(-100,80,3):g(i+R.uniform(0,1),0,R.uniform(.5,1.4),R.uniform(2,5),R.choice(['#ffd98a','#e08a5a','#fff0c9']),' opacity=".2"')
einde();A('</g>')
poly([(-110,0,0),(130,0,0),(130,0,-1.7),(-110,0,-1.7)],'#a5674a');poly([(-110,0,0),(130,0,0),(130,0,-.35),(-110,0,-.35)],'#f2e7d0')
# --- noordelijke rijen
def bomenrij(y,x0,x1,st,h,r):
    x=x0
    while x<x1:
        if not 4<x<22:boom(x,y+R.uniform(-.4,.4),h*R.uniform(.9,1.1),r*R.uniform(.88,1.1))
        x+=st*R.uniform(.9,1.15)
for y,kl in((-84,'#c65b3c'),(-59,'#d9a05c')):
    for x0,n in((-66,13),(22,14)):rijhuis(x0,y,n,kl,R.choice(['#c4512f','#4a5568']))
    bomenrij(y+9.5,-60,100,7,4,1.9)
rijhuis(-66,-34,13,'#e2c08d','#b94c2d');rijhuis(22,-34,14,'#b5583b','#46536a');bomenrij(-24.4,-60,100,8.500 if 0 else 8,4.2,1.9);bomenrij(-21,-60,100,6,2.5,1.5)
# --- grachtenpanden
SO=['trap','hals','lijst','klok','punt','trap','klok','hals','lijst'];i=0
for x0,x1 in((-92,5.6),(20.5,92)):
    x=x0
    while x<x1-4:
        w=R.uniform(4.9,6.5);w=x1-x if x1-x-w<4.6 else w;c=STEEN[(i*3+i//10)%10];kan=zicht(x,-7,230)
        if kan:pand(x,-7,w,11.5,R.choice([3,3,4]) if w<6.4 else 3,SO[i%9],c,R.choice(DAK))
        x+=w;i+=1
for x in range(-90,90,1):
    if x%8==3 and not 3<x<23:boom(x,-2.6,4.6,1.75)
    if x%16==7 and not 3<x<23:lamp(x,-.8)
for x in(-31,-14,30,39):auto(x,-2.5,R.choice(['#fffaf0','#1779e0','#d2602a','#20303c','#ffb21a']))
mens(-24,-4.8,'#ffb21a');mens(-22.8,-4.6,'#1779e0');mens(1,-4.6,'#d2602a');mens(25,-4,'#fffaf0');bak(3.4,-2.2,'#c4281c')
# --- water: boten achter de brug en brug
boot(-26,2,'#127a38','#fffaf0','v1');boot(-9,8,'#fffaf0','#ffb21a','v2',0);boot(34,7,'#c4281c','#fffaf0','v1')
zb=lambda y:2.3*math.sin(math.pi*max(0,min(1,(y+4)/21)))
ys=[-4+i*21/24 for i in range(25)];X0,X1=6.6,19.4
def dek(a,b,c,dz=0):poly([(a,y,zb(y)+dz) for y in ys]+[(b,y,zb(y)+dz) for y in ys[::-1]],c)
# --- zuidelijke grond (over de rand van het water)
grond();g(-110,13,240,140,GRAS);g(-110,13,240,4,KADE);g(-110,17,240,1.8,FIETS);g(-110,18.8,240,6.4,WEG);g(-110,25.2,240,1.6,KADE);pad('M-110 22H130','#fff',.18,' stroke-dasharray="2 1.700"')
for i in range(-90,110,2):g(i,13,.06,4,'#cdbd9f')
g(8,17,10,120,WEG);g(6.6,26.8,1.4,120,KADE);g(18,26.8,1.4,120,KADE);g(8,26.8,1.6,120,FIETS);g(16.4,26.8,1.6,120,FIETS);pad('M13 27V140','#fff',.18,' stroke-dasharray="2 1.700"')
for i in range(6):g(8.6+i*1.55,25.4,.85,1.6,'#fff')
# park links van de weg
g(-110,26.8,116.6,120,'#8ac96b')
for i in range(12):g(-30.4+i*1.5,54,.75 if 1 else 0,17,'#a4d97f')
P1='M6.6 41C-4 41-6 36-15 37S-27 46-38 45-56 38-80 40';P2='M-15 37C-14 46-12 50-13 60S-8 82-10 110'
for d in(P1,P2):pad(d,'#dcc9a0',3.1);pad(d,'#f2e6ca',2.6)
A('<ellipse cx="-29" cy="34" rx="0" ry="0"/><path d="M-36 29.500c3-1.800 9-1.600 12 .200s2.500 5-1 6.300-8 .200-11 0-5-4.500 0-6.500z" fill="#2f86d8" stroke="#dff0c4" stroke-width=".7"/><path d="M-33 31.500h4M-30 33.500h5" stroke="#fff" stroke-width=".16" opacity=".6"/>')
A('<circle cx="-3" cy="51" r="6.600" fill="#dcb56c"/><circle cx="-3" cy="51" r="6.200" fill="#f3d394"/>')
g(20.500 if 0 else 19.4,26.8,100,100,'#82c166')
for i in range(420):
    x,y=R.uniform(-95,60),R.uniform(28,95)
    if zicht(x,y,0) and not 5<x<21:A(f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(R.uniform(.1,.2))}" fill="{R.choice(["#fff","#ffe27a","#5fa84f","#5fa84f","#ffb7c4"])}"/>')
A('<!--s2-->');n2=len(o)
rt='M13 -90V-4M13 17V41H6.600C-4 41-6 36-15 37C-14 46-12 50-13 60V62'
pad('M13 17V41H6.600C-4 41-6 36-15 37S-27 46-38 45','#fff',1.25,' stroke-linecap="round" stroke-linejoin="round"');pad('M13 17V41H6.600C-4 41-6 36-15 37S-27 46-38 45','#0b3d1e',.85,' stroke-linecap="round" stroke-linejoin="round"');pad('M13 17V41H6.600C-4 41-6 36-15 37S-27 46-38 45','#ffd257',.42,' stroke-dasharray=".01 1.900" stroke-linecap="round"');einde()
# brug
poly([(X0,y,zb(y)) for y in ys]+[(X1,y,zb(y)) for y in ys[::-1]],KADE);dek(8,18,WEG);dek(8,9.6,FIETS);dek(16.4,18,FIETS)
for w,c in((.62,'#fff'),(.42,'#0b3d1e')):dek(13-w,13+w,c)
q=[P(13,y,zb(y)) for y in ys];A(f'<polyline points="{pts(q)}" fill="none" stroke="#ffd257" stroke-width="5.500" stroke-linecap="round" stroke-dasharray=".1 23"/>')
zy=[y for y in ys if -.1<=y<=13.1];zy=[0]+zy+[13]
poly([(X1,y,zb(y)) for y in ys]+[(X1,17,0),(X1,13,-1.6),(X1,0,-1.6),(X1,-4,0)],'#9a5b42')
for a,b in((1,6),(7,12)):
    m=(a+b)/2;poly([(X1,a,-1.6)]+[(X1,m-(b-a)/2*math.cos(math.pi*t/12),-1.6+2.1*math.sin(math.pi*t/12)) for t in range(13)]+[(X1,b,-1.6)],'#123c68',' stroke="#f2e7d0" stroke-width="3"')
A(f'<polyline points="{pts([P(X1,y,zb(y)-.1) for y in ys])}" fill="none" stroke="#f2e7d0" stroke-width="5"/>')
for xx in(X1,):
    for y in ys[1:-1:2]:
        a,b=P(xx,y,zb(y));A(f'<path d="M{f(a)} {f(b)}v-17" stroke="#0b3d1e" stroke-width="2.600"/>')
    A(f'<polyline points="{pts([P(xx,y,zb(y)+1) for y in ys[1:]])}" fill="none" stroke="#0b3d1e" stroke-width="3.500" stroke-linecap="round"/>')
a,b=P(9,6.5,2.3);
def hoog(fn,x,y,z,*r):
    A(f'<g transform="translate(0 {f(-z*S)})">');fn(x,y,*r);A('</g>')
k=len(schaduw);hoog(fietser,17.2,5,2.25,'#1779e0');hoog(mens,18.7,9,2.1,'#ffb21a');hoog(auto,14.2,9.5,1.6,'#127a38',0);del schaduw[k:]
# --- zuid: kade en straat
for x in range(-104,90):
    if x%8==1 and not 3<x<23:boom(x,14.6,4.4,1.7)
    if x%16==13 and not 3<x<23:lamp(x,16.4)
fietser(-20,17.9,'#d2602a');fietser(-17.6,17.9,'#ffb21a');fietser(31,17.9,'#127a38')
auto(-34,19.4,'#ffb21a');auto(-8,22.7,'#fffaf0');auto(28,22.6,'#1779e0');auto(47,19.4,'#d2602a')
# --- park, van achter naar voren
park=[]
def z(k,fn,*a):park.append((k,fn,a))
for x,y,h,r in((-53,30,6,2.8),(-47,31.500,5,2.2),(-41,29.5,6,2.6),(-20,29.5,6,2.6),(-14.5,31,5,2.1),(-9,29.6,6,2.5),(-3.500,32,5,2.2),(2.5,29.6,5.5,2.3),(2.4,36,4.5,1.9),(-22,40.5,5,2.2),(-9,42.5,4.5,2),(-44,41,5,2.3),(-40,49,6,2.8),(-34.500,50.5,5,2.2),(-47,50,6,2.7),(-33.5,60,6,2.7),(-34.500,67,5,2.3),(-40,58,5,2.4),(-7.5,65,6,2.7),(3.5,65,5.5,2.4),(-1,69,6,2.7),(-18,74,6,2.7),(-26,75,5,2.4),(-5,76,5,2.4),(24,30,6,2.6),(29,34,5,2.3),(35,30,6,2.7),(42,33,5,2.3),(24,39,5.5,2.4),(31,42,6,2.7),(39,41,5,2.3),(24,48,6,2.6),(30,52,5,2.3),(48,30,6,2.7),(24,57,5.5,2.4)):z(x+y,boom,x,y,h,r)
for x,y,h,r in((-60,33,6,2.7),(-66,29.5,5,2.3),(-72,32,6,2.6),(-55,37,5,2.2),(-62,45,6,2.7),(-54,48,5,2.3),(-68,41,5.5,2.4),(-74,38,5,2.2),(-52,55,6,2.7),(-46,63,5,2.3),(-58,53,5.5,2.4)):z(x+y,boom,x,y,h,r)
for x,y in((-37,31),(-23,35.8),(-36,36.5),(-22.3,31.5),(-10,46),(-10.500,54),(4.5,51),(-7,58)):z(x+y,struik,x,y,R.uniform(.7,1.1))
z(-19+35,bankje,-19.5,34.6);z(-5+38,bak,1.5,42.6);z(-12+44,bankje,-31,47.2);z(0,lambda:0)
for x,y in((-10,35.4),(-24.500,41.4),(-15.300,49),(-11,67)):z(x+y,lamp,x,y)
def speel():
    x,y=-5.5,48.5;sch(x,y,2.2,2.2,3.5)
    for a,b in((0,0),(2,0),(0,2),(2,2)):doos(x+a,y+b,.2,.2,0,3.2,'#1779e0')
    doos(x,y,2.2,2.2,1.7,.2,'#ffb21a');poly([(x-.3,y+2.5,3.2),(x+2.5,y+2.5,3.2),(x+1.1,y+1.1,4.6)],'#c4281c');poly([(x+2.5,y-.3,3.2),(x+2.5,y+2.5,3.2),(x+1.1,y+1.1,4.6)],donker('#c4281c'))
    poly([(x+2.2,y+.5,1.85),(x+2.2,y+1.7,1.85),(x+5.6,y+1.7,.25),(x+5.6,y+.5,.25)],'#ffd257');poly([(x+2.2,y+1.7,1.85),(x+2.2,y+1.7,2.3),(x+5.6,y+1.7,.7),(x+5.6,y+1.7,.25)],'#e09a1a')
    sch(x-.2,y+5.2,3.6,.2,2.4)
    for u in(0,3.4):
        a,b,c=P(x+u,y+4.5),P(x+u,y+5.2,2.7),P(x+u,y+5.9);A(f'<path d="M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}L{f(c[0])} {f(c[1])}" fill="none" stroke="#127a38" stroke-width="4" stroke-linecap="round"/>')
    a,b=P(x,y+5.2,2.7),P(x+3.4,y+5.2,2.7);A(f'<path d="M{f(a[0])} {f(a[1])}L{f(b[0])} {f(b[1])}" stroke="#127a38" stroke-width="4.500" stroke-linecap="round"/>')
    for u in(1,2.4):
        a,b=P(x+u,y+5.2,2.7),P(x+u,y+5.2,.7);A(f'<path d="M{f(a[0]-3)} {f(a[1])}V{f(b[1])}h7V{f(a[1]+3)}" fill="none" stroke="#20303c" stroke-width="1.500"/>');doos(x+u-.35,y+5,.7,.4,.6,.12,'#d2602a')
z(46,speel);z(50,mens,1.4,52.4,'#d2602a');z(49,mens,-1.6,54.8,'#1779e0')
def maaier():
    x,y=-20.5,60;sch(x,y,1.7,2.6,1.4);doos(x-.3,y+1.9,2.3,1,.15,.35,'#20303c');doos(x,y,1.7,2.5,.4,.75,'#d2602a');doos(x+.35,y+.2,1,.35,1.15,.8,'#20303c');A(f'<g transform="translate(0 {-.75*S})">');k=len(schaduw);mens(x+.8,y+1,'#ffb21a');del schaduw[k:];A('</g>')
z(41,maaier);z(21,mens,-11.8,40.4,'#1779e0');z(20,mens,-10.4,40.6,'#c4281c');z(8,mens,-37,45.3,'#ffb21a');z(24,fietser,-1,40.2,'#d2602a')
VOOR=((-9,42.5),(1.5,42.6),(-40,49),(-34.5,50.5),(-10.4,40.6),(-11.8,40.4),(-44,41))
for k,fn,a in sorted(park,key=lambda t:t[0]):
    m='v' if a[:2] in VOOR else 'p' if fn is fietser or a[:2] in ((-22,40.5),(-37,45.3)) else ''
    if m:A(f'<!--{m}-->')
    n=len(schaduw);fn(*a)
    if m:A(f'<!--/{m}-->')
    if m=='p':schaduw[n:]=['<!--p-->'+q+'<!--/p-->' for q in schaduw[n:]]
n=len(schaduw);A('<!--p-->');auto(10.3,33,'#c4281c',0);A('<!--/p-->');schaduw[n:]=['<!--p-->'+q+'<!--/p-->' for q in schaduw[n:]];auto(14.2,47,'#fffaf0',0);auto(10.3,58,'#1779e0',0)
# pinnen
A('<!--p-->')
G='#127a38'
pin(3.9,-1.7,2.1,'bin','#d92d20',1);pin(-23,14.6,6.4,'licht' if 0 else 'tree','#1779e0',2);pin(-18.2,35,1.700,'bank',G,3);pin(-4.4,49.6,4.8,'speel','#c46a00',4);pin(2,43.1,1.9,'bin',G,5);pin(-28,57,0,'gras',G,2);pin(-40,49,8.300,'tree',G,1)
A('<!--/p-->');A(f'<rect x="{FX}" width="{W-FX}" height="{H}" fill="url(#zon)"/></svg>')
s='\n'.join(o);sg='<g fill="#12324a" opacity=".26">'
# schaduwen verdelen over noord en zuid
n,zd=[],[]
import re
for q in schaduw:
    m=[float(v) for v in re.findall(r'-?\d+\.?\d*',q)[:2]];(zd if m[1]>12.9 else n).append(q)
s=s.replace('<!--s1-->',sg+''.join(n)+'</g>').replace('<!--s2-->',sg+''.join(zd)+'</g>')
MAP=sys.argv[1];kop=f'viewBox="0 0 {W} {H}"';schoon=lambda t:re.sub('<!--.*?-->','',t)
open(MAP+'/poster.svg','w').write(schoon(s))
film=re.sub('<!--p-->.*?<!--/p-->','',s,flags=re.S)
open(MAP+'/film.svg','w').write(schoon(film).replace(kop,f'width="{W-FX}" height="{H}" viewBox="{FX} 0 {W-FX} {H}"'))
# wat voor het karretje langs staat, los en doorzichtig: x -260..500, y 330..830
defs=s[s.index('<defs>'):s.index('</defs>')+7]
open(MAP+'/film-voor.svg','w').write('<svg xmlns="http://www.w3.org/2000/svg" width="760" height="500" viewBox="-260 330 760 500">'+defs+schoon(''.join(re.findall('<!--v-->(.*?)<!--/v-->',film,flags=re.S)))+'</svg>')
