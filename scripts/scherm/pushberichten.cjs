// Pushberichten van het hoofdaccount: node pushberichten.cjs server <url> pc|tel
const {chromium,devices}=require('playwright'),V=process.env.UIT||require('os').tmpdir(),[,,,U,k]=process.argv,Z=(...a)=>console.log(k,...a);
(async()=>{const b=await chromium.launch(),c=await b.newContext({...(k==='pc'?{viewport:{width:1400,height:900}}:{...devices['iPhone 14'],defaultBrowserType:undefined}),serviceWorkers:'block',reducedMotion:'reduce'}),p=await c.newPage();p.setDefaultTimeout(9000);p.on('pageerror',e=>Z('FOUT',e.stack.slice(0,300)));
const moet=(goed,wat)=>Z(goed?'goed':'FOUT',wat),post=async(pad,data)=>{const r=await c.request.post(U+'api'+pad,{data});if(!r.ok())throw Error(pad+' '+await r.text());return r.json()},keus=async()=>(await(await c.request.get(U+'api/pushkeus')).json()).keus,klaar=()=>p.waitForFunction(()=>document.querySelector('#bpstand').textContent==='Opgeslagen'),foto=n=>p.screenshot({path:`${V}/pb-${k}-${n}.png`,fullPage:true});
try{
await post('/register',{org:'BOR',name:'Sam',email:'sam@test.nl',password:'lang-genoeg-1'});for(const n of ['Gemeente Een','Aannemer Twee'])await post('/bedrijven',{name:n,persoon:'Kim',email:n.length+'@test.nl',password:'lang-genoeg-1',plan:'proef'});
await p.goto(U+'#pushberichten');await p.waitForSelector('.bprij');await foto(1);const kies=(w,v='')=>p.locator(`[data-kies="${w}"][data-v="${v}"]`);
await kies('aan','klus').uncheck();await klaar();moet((await keus()).soorten.klus.aan===false,'soort uit');
await p.click('[data-act=bpwie][data-w=beheerder]');await klaar();moet((await keus()).soorten.bewoner.wie==='beheerder','alleen beheerders');
await kies('stil').check();await p.selectOption('[data-kies=van]','20');await kies('weekend').check();await kies('dring','bewoner').check();await klaar();const s=await keus();moet(s.stil.aan&&s.stil.van===20&&s.stil.weekend&&s.soorten.bewoner.dring,'stille uren');moet(await p.locator('.puren .stil').count()===11,'balk van een etmaal');
await kies('bedrijf',await p.locator('[data-kies=bedrijf]').first().getAttribute('data-v')).uncheck();await klaar();moet((await keus()).zonder.length===1,'bedrijf uit');await foto(2);
await p.click('[data-act=bpgroep][data-v=hoofd]');await klaar();moet(Object.values((await keus()).soorten).filter(x=>!x.aan).length===11,'hele groep uit');await p.reload();await p.waitForSelector('.bprij');moet(!await kies('aan','aanvraag').isChecked(),'blijft bewaard');
await p.click('[data-act=bpstandaard]');await p.click('[data-act=bpstandaard]');await klaar();const t=await keus();moet(t.soorten.klus.aan&&!t.stil.aan&&t.zonder.length===1,'terug naar standaard');
moet(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&[...document.querySelectorAll('.ppaneel')].every(e=>e.scrollWidth<=e.clientWidth+1)),'past in de breedte');
}catch(e){Z('STUK',e.message.slice(0,400))}await b.close()})()
