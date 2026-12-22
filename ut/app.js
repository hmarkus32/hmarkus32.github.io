'use strict';
const $=s=>document.querySelector(s);const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const KEY='ut_pc';
if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js');
async function decrypt(pc){const e=await (await fetch('data.enc.json',{cache:'no-store'})).json();
 const km=await crypto.subtle.importKey('raw',new TextEncoder().encode(pc),'PBKDF2',false,['deriveKey']);
 const k=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64(e.salt),iterations:e.iter},km,{name:'AES-GCM',length:256},false,['decrypt']);
 const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(e.iv)},k,b64(e.ct));return JSON.parse(new TextDecoder().decode(pt));}
let curPc=null;
async function unlock(pc,remember){$('#err').textContent='';$('#go').textContent='Unlocking…';
 try{const d=await decrypt(pc);curPc=pc;if(remember)localStorage.setItem(KEY,pc);render(d);$('#lock').style.opacity=0;setTimeout(()=>$('#lock').remove(),400);}
 catch(x){curPc=null;localStorage.removeItem(KEY);$('#err').textContent='Wrong passcode';$('#go').textContent='Unlock';}}
async function refreshData(btn){if(!curPc){location.reload();return;}
 btn.disabled=true;btn.textContent='Refreshing…';
 try{if('serviceWorker'in navigator){try{const reg=await navigator.serviceWorker.getRegistration();if(reg)await reg.update();}catch(e){}}
  const d=await decrypt(curPc);render(d);}
 catch(x){btn.disabled=false;btn.textContent='Refresh failed — tap to retry';}}
$('#go').onclick=()=>unlock($('#pw').value,$('#rem').checked);
$('#pw').addEventListener('keydown',e=>{if(e.key==='Enter')unlock($('#pw').value,$('#rem').checked);});
const saved=localStorage.getItem(KEY);if(saved)unlock(saved,true);
// --- Face ID unlock (WebAuthn passkey + PRF). The passcode itself never changes:
// data.enc.json stays encrypted with it. Face ID only unwraps a sealed copy of the
// passcode stored in this browser's local storage; the sealing key comes from the
// passkey's PRF output, which the authenticator releases only after Face ID.
const BIO='ut_bio';
const b64enc=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
async function kekFromPrf(prf){const km=await crypto.subtle.importKey('raw',prf,'HKDF',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('ut-dashboard'),info:new TextEncoder().encode('faceid-wrap-v1')},km,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);}
async function prfGet(rec){const a=await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),allowCredentials:[{type:'public-key',id:b64(rec.id)}],userVerification:'required',extensions:{prf:{eval:{first:b64(rec.salt)}}}}});
 const prf=a.getClientExtensionResults().prf&&a.getClientExtensionResults().prf.results&&a.getClientExtensionResults().prf.results.first;
 if(!prf)throw new Error('prf unavailable');return new Uint8Array(prf);}
function showBio(){const has=!!localStorage.getItem(BIO);const b=$('#bio');if(b)b.style.display=has?'':'none';
 const st=$('#bioSetup');if(st)st.style.display=(!has&&bioCapable)?'':'none';}
let bioCapable=false;
async function bioEnroll(){$('#err').style.color='';const pc=$('#pw').value;
 if(!pc){$('#err').textContent='Enter your passcode above first, then tap Enable Face ID';return;}
 $('#err').textContent='';try{await decrypt(pc);}catch(x){$('#err').textContent='Wrong passcode';return;}
 try{const salt=crypto.getRandomValues(new Uint8Array(32));
  const cred=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{name:'UT Dashboard',id:location.hostname},user:{id:crypto.getRandomValues(new Uint8Array(16)),name:'dashboard',displayName:'Dashboard'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'required'},extensions:{prf:{eval:{first:salt}}}}});
  const rec={id:b64enc(cred.rawId),salt:b64enc(salt)};
  let ext=cred.getClientExtensionResults().prf;let prf=ext&&ext.results&&ext.results.first;
  if(!prf)prf=await prfGet(rec);else prf=new Uint8Array(prf);
  const kek=await kekFromPrf(prf);const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},kek,new TextEncoder().encode(pc));
  rec.iv=b64enc(iv);rec.ct=b64enc(ct);localStorage.setItem(BIO,JSON.stringify(rec));localStorage.removeItem(KEY);
  showBio();$('#err').style.color='var(--ok)';$('#err').textContent='Face ID is on — use the Face ID button next time';
 }catch(x){$('#err').textContent='Face ID setup was cancelled or is not available here';}}
async function bioUnlock(){$('#err').style.color='';$('#err').textContent='';
 try{const rec=JSON.parse(localStorage.getItem(BIO));const prf=await prfGet(rec);const kek=await kekFromPrf(prf);
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(rec.iv)},kek,b64(rec.ct));
  unlock(new TextDecoder().decode(pt),false);
 }catch(x){$('#err').textContent='Face ID unlock failed — use your passcode';}}
if(window.PublicKeyCredential){PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(a=>{bioCapable=!!a;showBio();});}
const bb=$('#bio');if(bb)bb.onclick=bioUnlock;const bs=$('#bioSetup');if(bs)bs.onclick=bioEnroll;showBio();
const usd=n=>n===null?'unknown':'$'+n.toLocaleString('en-US',{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2});
const tone=s=>s==='Paid'?'success':s==='Unpaid'?'danger':s==='Unknown'?'warning':'';
function renderDetails(D){const F={p:'All',m:'All',c:'All',s:'All'};const R=D.rows.map(r=>({m:r[0],p:r[1],c:r[2],item:r[3],due:r[4],paid:r[5],dir:r[6],st:r[7],date:r[8],note:r[9]}));const DM=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].filter(m=>R.some(e=>e.m===m));
 const sh=o=>o.replace(' Mountain',' Mtn');
 const chips=(k,opts)=>`<div class="chips" data-k="${k}">${opts.map(o=>`<button class="chip${F[k]===o?' on':''}" data-v="${esc(o)}">${esc(sh(o))}</button>`).join('')}</div>`;
 const sel=(k,opts,l)=>`<select data-k="${k}" aria-label="${l}">${opts.map(o=>`<option value="${o}">${o==='All'?l+': All':o}</option>`).join('')}</select>`;
 $('#det').innerHTML=`<h1>${esc(D.title)}</h1><div class="sub">As of ${esc(D.asOf)} · unknown means not verified</div>
 <div class="grid2" style="margin-top:18px">${D.metrics.map(m=>`<div class="card metric"><div class="v" style="color:var(--${m.tone==='danger'?'bad':'ok'})">${esc(m.value)}</div><div class="l">${esc(m.label)}</div><div class="d">${esc(m.detail||'')}</div></div>`).join('')}</div>
 <h2>Needs attention</h2><div class="card">${D.flags.map(f=>`<div class="row"><div class="main"><div class="k">${esc(f.p)}</div><div class="t">${esc(f.t)}</div><div class="d">${esc(f.d)}</div></div><span class="pill ${f.tone}">${esc(f.s)}</span></div>`).join('')}</div>
 <h2>Property</h2>${chips('p',['All',...D.props])}
 <h2>Cash flow</h2><div class="card"><div class="leg"><span><i style="background:var(--blue)"></i>In</span><span><i style="background:var(--yel)"></i>Out</span><span><i style="background:var(--cyan)"></i>Net</span></div><div class="chart" id="chart"></div><div class="d" style="color:var(--t3);font-size:11px;margin-top:8px">${esc(D.chartNote)}</div></div>
 <h2 id="ph">Payments</h2>${chips('s',['All','Paid','Unpaid','Scheduled','Unknown'])}
 <div class="grid2" style="margin:10px 0">${sel('m',['All',...DM],'Month')}${sel('c',['All','Rent','Utilities','Mortgage','HOA','Deposit'],'Category')}</div>
 <div class="card" id="list"></div>
 <details style="margin-top:20px"><summary>Data gaps</summary><div class="d sub">${esc(D.gaps)}</div></details>
 <button class="link" id="lockbtn">Lock and forget on this device</button>`;
 const months=DM.filter(m=>R.some(e=>e.m===m&&e.dir!=='memo'&&e.paid!==null)).slice(-6);const ch=$('#chart');
 ch.innerHTML=months.map(m=>`<div class="grp"><div class="net" data-n="${m}"></div><div class="bars"><div class="bar" style="background:var(--blue)" data-b="${m}in"></div><div class="bar" style="background:var(--yel)" data-b="${m}out"></div><div class="bar" style="background:var(--cyan)" data-b="${m}net"></div></div><div class="lab">${m}</div></div>`).join('');
 function update(){const props=F.p==='All'?D.props:[F.p];
  const sum=(m,d)=>R.filter(e=>e.m===m&&e.dir===d&&props.includes(e.p)&&e.paid!==null).reduce((a,e)=>a+e.paid,0);
  const v=months.map(m=>({m,i:sum(m,'in'),o:sum(m,'out')}));const mx=Math.max(1,...v.map(x=>Math.max(x.i,x.o)));
  v.forEach(x=>{const n=x.i-x.o;ch.querySelector(`[data-b="${x.m}in"]`).style.height=(x.i/mx*100)+'%';ch.querySelector(`[data-b="${x.m}out"]`).style.height=(x.o/mx*100)+'%';
   const nb=ch.querySelector(`[data-b="${x.m}net"]`);nb.style.height=(Math.abs(n)/mx*100)+'%';nb.style.opacity=n<0?.45:1;
   ch.querySelector(`[data-n="${x.m}"]`).textContent=(n<0?'−$':'$')+Math.round(Math.abs(n)).toLocaleString();});
  const rows=R.filter(e=>(F.p==='All'||e.p===F.p)&&(F.m==='All'||e.m===F.m)&&(F.c==='All'||e.c===F.c)&&(F.s==='All'||e.st===F.s));
  $('#ph').textContent=`Payments (${rows.length})`;
  $('#list').innerHTML=rows.map((e,i)=>`<div class="row" style="animation-delay:${Math.min(i*25,300)}ms"><div class="main"><div class="k">${e.m} · ${esc(e.p)} · ${e.c}</div><div class="t">${esc(e.item)}</div><div class="d">Due ${usd(e.due)}${e.date?' · '+esc(e.date):''}. ${esc(e.note)}</div></div><div><div class="amt" style="color:${e.dir==='in'?'var(--t)':'var(--t2)'}">${e.dir==='in'?'+':'−'}${usd(e.paid)}</div><span class="pill ${tone(e.st)}">${e.st}</span></div></div>`).join('')||'<div class="d">Nothing matches these filters.</div>';}
 document.querySelectorAll('.chips').forEach(g=>g.addEventListener('click',ev=>{const b=ev.target.closest('.chip');if(!b)return;F[g.dataset.k]=b.dataset.v;g.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===b));update();}));
 document.querySelectorAll('select').forEach(s=>s.onchange=()=>{F[s.dataset.k]=s.value;update();});
 $('#lockbtn').onclick=()=>{localStorage.removeItem(KEY);localStorage.removeItem(BIO);location.reload();};
 requestAnimationFrame(update);}

function renderEquity(D){
 const R=D.rows.map((r,idx)=>({idx,m:r[0],p:r[1],c:r[2],item:r[3],due:r[4],paid:r[5],dir:r[6],st:r[7],date:r[8],note:r[9],y:r[10]}));
 const props=D.props||[];
 const selected=new Set(props);
 const colors={Principal:'#3D7BD9',Interest:'#F5B841',Escrow:'#8C6BAE',Utilities:'#4F8A8B',HOA:'#B49AC9',Expenses:'#D9534F',Mortgage:'#6E548C',Revenue:'#7D9B6A'};
 const sh=o=>o.replace(' Mountain',' Mtn');
 const usd2=n=>'$'+Math.abs(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
 let tipK=null,cur={costs:[],total:0};
 const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const now=new Date(),nowK=now.getFullYear()*12+now.getMonth();
 const mk=(m,y)=>{const i=MN.indexOf(m);if(i<0)return null;const yr=y||(i>now.getMonth()+2?now.getFullYear()-1:now.getFullYear());return yr*12+i;};
 R.forEach(e=>e.k=mk(e.m,e.y));
 const avail=[...new Set(R.filter(e=>e.paid!==null&&e.k!==null&&e.k<=nowK).map(e=>e.k))].sort((a,b)=>b-a);
 let month=avail.includes(nowK)||!avail.length?nowK:avail[0];
 const homeK=month;
 const minK=avail.length?avail[avail.length-1]:nowK;
 let period='1M';
 const txF={c:'All',s:'All',q:''};
 const mLabel=k=>new Date(Math.floor(k/12),k%12,1).toLocaleString('en-US',{month:'long'}).toUpperCase()+(Math.floor(k/12)!==now.getFullYear()?' '+Math.floor(k/12):'');
 const KS=['HOA','Utilities','Escrow','Expenses','Interest','Principal','Mortgage'];
 let lineF=0;
 function placeLine(){const line=$('#eq-line');if(!line)return;const cb2=$('#eq-cost'),rv2=$('#eq-rev');if(!cb2||!rv2)return;
  const wr=$('#eq-bars').getBoundingClientRect(),cr=cb2.getBoundingClientRect(),rr=rv2.getBoundingClientRect();
  if(!rr.width)return;line.style.left=(rr.left-wr.left+lineF*rr.width)+'px';line.style.top=(cr.top-wr.top)+'px';line.style.height=(rr.bottom-cr.top)+'px';}
 function matchTxCat(e,c){
  if(c==='All')return true;
  if(c==='Rent / In')return e.dir==='in';
  if(c==='Mortgage')return e.c==='Mortgage';
  if(c==='Utilities')return e.c==='Utilities';
  if(c==='HOA')return e.c==='HOA'||e.c==='HOA payment'||e.c==='HOA fine/charge';
  if(c==='Expenses')return e.dir==='out'&&!['Mortgage','Utilities','HOA','HOA payment','HOA fine/charge'].includes(e.c);
  if(c==='Memos')return e.dir==='memo';
  return true;
 }
 function renderTx(sel,startK,endK){
  const q=txF.q.trim().toLowerCase();
  const base=R.filter(e=>sel.includes(e.p)&&e.k!==null&&e.k>=startK&&e.k<=endK);
  const filtered=base.filter(e=>matchTxCat(e,txF.c)&&(txF.s==='All'||e.st===txF.s)&&(!q||[e.m,e.p,e.c,e.item,e.date,e.note,e.st].some(v=>String(v||'').toLowerCase().includes(q))))
   .sort((a,b)=>(b.k-a.k)||(b.idx-a.idx));
  const h=$('#eq-txh');if(h)h.textContent='Transactions ('+filtered.length+')';
  const sumIn=filtered.filter(e=>e.dir==='in'&&e.paid!==null).reduce((a,e)=>a+e.paid,0);
  const sumOut=filtered.filter(e=>e.dir==='out'&&e.paid!==null).reduce((a,e)=>a+e.paid,0);
  const memos=filtered.filter(e=>e.dir==='memo').length;
  const sm=$('#eq-txsum');
  if(sm){
   const parts=[filtered.length+' shown'];
   if(sumIn>0)parts.push('In +'+usd2(sumIn));
   if(sumOut>0)parts.push('Out −'+usd2(sumOut));
   if(memos>0)parts.push(memos+' memo'+(memos===1?'':'s')+' (excl. from totals)');
   sm.textContent=parts.join(' · ');
  }
  const el=$('#eq-txlist');
  if(!el)return;
  el.innerHTML=filtered.map((e,i)=>{
   const isMemo=e.dir==='memo';
   const amt=isMemo?usd(e.paid!==null?e.paid:e.due):(e.paid===null?'unknown':(e.dir==='in'?'+':'−')+usd(e.paid));
   const col=isMemo?'var(--t3)':e.dir==='in'?'var(--t)':'var(--t2)';
   const meta='Due '+usd(e.due)+(e.date?' · '+esc(e.date):'')+(e.note?'. '+esc(e.note):'');
   return `<div class="row" style="animation-delay:${Math.min(i*18,240)}ms"><div class="main"><div class="k">${esc(e.m)} · ${esc(e.p)} · ${esc(e.c)}</div><div class="t">${esc(e.item)}</div><div class="d">${meta}</div></div><div><div class="amt" style="color:${col}">${amt}</div><span class="pill ${tone(e.st)}">${esc(e.st)}</span></div></div>`;
  }).join('')||'<div class="d">No transactions match these filters.</div>';
 }
 function update(){
  const sel=[...selected];
  const startK=period==='3M'?month-2:period==='12M'?month-11:period==='YTD'?Math.floor(month/12)*12:month;
  const rows=R.filter(e=>sel.includes(e.p)&&e.paid!==null&&e.k>=startK&&e.k<=month);
  const sum=pred=>rows.filter(pred).reduce((a,e)=>a+(e.paid||0),0);
  const costs=[
   {k:'Principal',v:sum(e=>e.dir==='out'&&e.c==='Mortgage'&&/principal/i.test(e.item))},
   {k:'Interest',v:sum(e=>e.dir==='out'&&e.c==='Mortgage'&&/interest/i.test(e.item))},
   {k:'Escrow',v:sum(e=>e.dir==='out'&&e.c==='Mortgage'&&/escrow|tax|insur|\bpmi\b|\bmip\b/i.test(e.item))},
   {k:'Utilities',v:sum(e=>e.dir==='out'&&e.c==='Utilities')},
   {k:'HOA',v:sum(e=>e.dir==='out'&&e.c==='HOA')},
   {k:'Expenses',v:sum(e=>e.dir==='out'&&!['Mortgage','Utilities','HOA'].includes(e.c))}
  ].filter(x=>x.v>0);
  const mortTotal=sum(e=>e.dir==='out'&&e.c==='Mortgage');
  const mortSplit=costs.filter(c=>['Principal','Interest','Escrow'].includes(c.k)).reduce((a,c)=>a+c.v,0);
  const mortLeft=Math.round((mortTotal-mortSplit)*100)/100;
  if(mortLeft>=0.01) costs.push({k:'Mortgage',v:mortLeft});
  const revenue=sum(e=>e.dir==='in');
  const totalCost=costs.reduce((a,c)=>a+c.v,0);
  const scale=Math.max(totalCost,revenue,1);
  KS.forEach(k=>{const c=costs.find(x=>x.k===k),el=$(`#eq-cost [data-k="${k}"]`);el.style.width=(c?c.v/scale*100:0)+'%';el.style.minWidth=c?'':'0';el.title=c?`${k}: ${usd(c.v)}`:'';});
  const rv=$('#eq-rev .seg');rv.style.width=(revenue/scale*100)+'%';rv.style.minWidth=revenue?'':'0';rv.title=`Revenue: ${usd(revenue)}`;
  lineF=revenue/scale;
  const mShort=k=>MN[k%12].toUpperCase()+(Math.floor(k/12)!==now.getFullYear()?' '+Math.floor(k/12):'');
  $('#eq-mt').textContent=period==='1M'?mLabel(month):mShort(startK)+' – '+mShort(month);$('#eq-prev').disabled=startK<=minK;$('#eq-next').disabled=month>=nowK;
  $('#eq-cost-sum').textContent=usd(totalCost);
  $('#eq-rev-sum').textContent=usd(revenue);
  const leg=['HOA','Utilities','Escrow','Expenses','Interest','Principal'].map(k=>costs.find(c=>c.k===k)).filter(Boolean).map(c=>`<span data-k="${c.k}" style="cursor:pointer"><i style="background:${colors[c.k]||'#888'}"></i>${c.k}</span>`).join('');
  $('#eq-leg').innerHTML=leg;
  cur={costs,total:totalCost};showTip();clearTimeout(update.t);update.t=setTimeout(()=>{showTip();placeLine();},620);
  const net=revenue-totalCost;
  $('#eq-net').textContent=(net>=0?'+':'')+usd(net);
  $('#eq-net').style.color=net>=0?'#7D9B6A':'#D9534F';
  const prin=(costs.find(c=>c.k==='Principal')||{v:0}).v;const netp=net+prin;const enp=$('#eq-netp');
  if(enp){enp.textContent=(netp>=0?'+':'')+usd(netp);enp.style.color=netp>=0?'#7D9B6A':'#D9534F';}
  placeLine();requestAnimationFrame(placeLine);
  if(D.assets){const av=sel.filter(x=>D.assets[x]);const V=av.reduce((a,x)=>a+(+D.assets[x].value||0),0);const B=av.reduce((a,x)=>a+(+D.assets[x].balance||0),0);const E=V-B,neg=E<0,T=neg?B:V;
   const pct=V?E/V*100:0,pe=$('#eqp-pct');pe.textContent=(Math.round(pct*10)/10)+'% equity';pe.style.color=neg?'#D9534F':'';
   const qe=$('#eqp-eq'),qb=$('#eqp-bal');qe.style.background=neg?'#D9534F':'#7D9B6A';qe.style.order=neg?2:0;
   qe.style.width=(T?Math.abs(E)/T*100:0)+'%';qb.style.width=(T?(neg?V:B)/T*100:0)+'%';
   const ld=qe.closest('.card').querySelector('.leg2 i');if(ld)ld.style.background=neg?'#D9534F':'#7D9B6A';
   $('#eqp-eqv').textContent=neg?'-'+usd(Math.round(-E)):usd(E);$('#eqp-eqv').style.color=neg?'#D9534F':'';$('#eqp-balv').textContent=usd(B);$('#eqp-val').textContent=usd(V);
   const miss=sel.filter(x=>!D.assets[x]);$('#eqp-note').textContent=miss.length?('No value/balance on file for: '+miss.join(', ')):'';
   // Loan Principal Paydown
   const perProp=av.map(p=>{
    const curBal=+D.assets[p].balance||0;
    const pPrin=R.filter(e=>e.p===p&&e.dir==='out'&&e.c==='Mortgage'&&/principal/i.test(e.item)&&e.paid!==null&&e.k!==null);
    const afterEnd=pPrin.filter(e=>e.k>month).reduce((a,e)=>a+e.paid,0);
    const inPer=pPrin.filter(e=>e.k>=startK&&e.k<=month).reduce((a,e)=>a+e.paid,0);
    const endBal=Math.round((curBal+afterEnd)*100)/100;
    const startBal=Math.round((endBal+inPer)*100)/100;
    const paidDown=Math.round(inPer*100)/100;
    const latestK=pPrin.length?Math.max(...pPrin.map(e=>e.k)):null;
    const pendingEnd=latestK!==null&&month>latestK;
    return {p,startBal,endBal,paidDown,pendingEnd,secondLien:D.assets[p].secondLien||0};
   });
   const totStart=Math.round(perProp.reduce((a,x)=>a+x.startBal,0)*100)/100;
   const totEnd=Math.round(perProp.reduce((a,x)=>a+x.endBal,0)*100)/100;
   const totPaid=Math.round(perProp.reduce((a,x)=>a+x.paidDown,0)*100)/100;
   const flow=$('#eq-pp-flow'),paidEl=$('#eq-pp-paid'),listEl=$('#eq-pp-list'),sumEl=$('#eq-pp-sum'),noteEl=$('#eq-pp-note');
   if(flow)flow.innerHTML=`<span>${usd2(totStart)}</span><span class="pp-arr">→</span><span>${usd2(totEnd)}</span>`;
   if(paidEl){paidEl.textContent=usd2(totPaid)+' paid down';paidEl.style.color=totPaid>0?'#7D9B6A':'var(--t2)';}
   if(sumEl)sumEl.textContent='By property ('+perProp.length+')';
   if(listEl)listEl.innerHTML=perProp.map(x=>`<div class="pp-row"><div><div style="font-weight:600">${esc(x.p)}</div>${x.pendingEnd?'<div class="d" style="color:var(--warn)">'+esc(MN[month%12])+' mortgage not yet recorded</div>':''}</div><div class="pp-num"><div>${usd2(x.startBal)} → ${usd2(x.endBal)}</div><div style="color:${x.paidDown>0?'#7D9B6A':'var(--t3)'};font-weight:600">${usd2(x.paidDown)} paid down</div></div></div>`).join('');
   if(noteEl){
    const notes=[];
    const pend=perProp.filter(x=>x.pendingEnd).map(x=>x.p);
    if(pend.length)notes.push(pend.join(', ')+' '+MN[month%12]+' mortgage not yet recorded.');
    const sec=perProp.filter(x=>x.secondLien>0);
    if(sec.length)notes.push('First mortgages only (excludes '+sec.map(x=>x.p+' solar loan '+usd2(x.secondLien)).join(', ')+').');
    noteEl.textContent=notes.join(' ');
   }
  }
  renderTx(sel,startK,month);
 }
 function showTip(){const t=$('#eq-tip');const c=tipK&&cur.costs.find(x=>x.k===tipK);
  if(!c){tipK=null;t.style.opacity=0;t.style.transform='translateY(4px)';return;}
  const pct=cur.total?Math.round(c.v/cur.total*100):0;
  t.innerHTML=`<b>${esc(c.k)}</b> ${usd(c.v)} · ${pct}%`;
  const card=$('#eq-cc').getBoundingClientRect(),bar=$('#eq-cost').getBoundingClientRect();
  const a=$(`#eq-cost [data-k="${c.k}"]`)||$(`#eq-leg [data-k="${c.k}"]`),r=a.getBoundingClientRect();
  const w=t.offsetWidth;const x=Math.max(8,Math.min(r.left+r.width/2-card.left-w/2,card.width-w-8));
  t.style.left=x+'px';t.style.top=(bar.bottom-card.top+6)+'px';t.style.opacity=1;t.style.transform='translateY(0)';
 }
 const txCats=['All','Rent / In','Mortgage','Utilities','HOA','Expenses','Memos'];
 const txSts=['All','Paid','Unpaid','Scheduled','Memo','Unknown'];
 $('#eq').innerHTML=`<h1>Equity</h1><div class="sub">Cash flow · same scale on both bars</div>
 <h2>Properties</h2><div class="chips" id="eq-chips">${props.map(p=>`<button class="chip on" data-p="${esc(p)}">${esc(sh(p))}</button>`).join('')}</div>
 <div class="mnav" id="eq-mn"><button id="eq-prev" aria-label="Previous month">‹</button><button id="eq-mt" class="mt"></button><button id="eq-next" aria-label="Next month">›</button>
 <div class="mdd" id="eq-dd">${avail.map(k=>`<button data-m="${k}">${mLabel(k)}</button>`).join('')}</div></div>
 <div class="chips" id="eq-period" style="margin-top:10px"><button class="chip on" data-per="1M">Month</button><button class="chip" data-per="3M">Last 3 months</button><button class="chip" data-per="YTD">YTD</button><button class="chip" data-per="12M">Last 12 months</button></div>
 <div id="eq-bars" style="position:relative">
 <h2>Costs</h2><div class="card" id="eq-cc" style="position:relative"><div class="eq-num" id="eq-cost-sum"></div><div class="leg2" id="eq-leg" style="margin:8px 0 0"></div><div class="hbar" id="eq-cost" style="cursor:pointer">${KS.map(k=>`<div class="seg" data-k="${k}" style="width:0;min-width:0;background:${colors[k]||'#888'}"></div>`).join('')}</div>
 <div id="eq-tip" style="position:absolute;left:0;top:0;opacity:0;pointer-events:none;transform:translateY(4px);transition:opacity .18s ease,transform .18s ease;background:var(--line);color:var(--t);font-size:12px;padding:6px 10px;border-radius:10px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.45);z-index:5"></div></div>
 <h2>Revenue</h2><div class="card"><div class="eq-num" id="eq-rev-sum"></div><div class="hbar" id="eq-rev"><div class="seg" style="width:0;min-width:0;background:${colors.Revenue}"></div></div></div>
 <div id="eq-line" style="position:absolute;top:0;height:0;width:0;border-left:2px dotted rgba(255,255,255,.35);pointer-events:none;z-index:2;transition:left .6s cubic-bezier(.2,.8,.2,1)"></div>
 </div>
 <h2>Net</h2><div class="card"><div class="eq-num" id="eq-net" style="font-size:22px"></div></div>
 <h2>Net before principal</h2><div class="card"><div class="eq-num" id="eq-netp" style="font-size:22px"></div><div class="d" style="color:var(--t3);font-size:11px;margin-top:4px">Principal paydown excluded — it builds equity, it is not an expense</div></div>${D.assets?`
 <h2>Equity progress</h2><div class="card"><div class="eq-num" id="eqp-pct"></div><div class="hbar"><div class="seg" id="eqp-eq" style="width:0;background:#7D9B6A"></div><div class="seg" id="eqp-bal" style="width:0;background:#6E548C"></div></div><div class="leg2" style="margin-top:8px"><span><i style="background:#7D9B6A"></i>Equity <b id="eqp-eqv"></b></span><span><i style="background:#6E548C"></i>Loan balance <b id="eqp-balv"></b></span><span>Est. value <b id="eqp-val"></b></span></div><div class="d" id="eqp-note" style="color:var(--t3);font-size:11px;margin-top:6px"></div></div>
 <h2>Loan principal paydown</h2><div class="card"><div class="pp-flow" id="eq-pp-flow"></div><div class="pp-paid" id="eq-pp-paid"></div><details class="pp-det"><summary id="eq-pp-sum">By property</summary><div id="eq-pp-list"></div></details><div class="d" id="eq-pp-note" style="color:var(--t3);font-size:11px;margin-top:4px"></div></div>`:''}
 <h2 id="eq-txh">Transactions</h2>
 <div class="chips" id="eq-txc">${txCats.map(c=>`<button class="chip${c==='All'?' on':''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>
 <div class="grid2" style="margin:10px 0"><input class="tx-search" id="eq-txq" type="search" placeholder="Search transactions…" aria-label="Search transactions"><select id="eq-txs" aria-label="Status">${txSts.map(s=>`<option value="${s}">${s==='All'?'Status: All':s}</option>`).join('')}</select></div>
 <div class="tx-sum" id="eq-txsum"></div>
 <div class="card" id="eq-txlist"></div>`;
 $('#eq-cc').addEventListener('click',ev=>{const el=ev.target.closest('[data-k]');if(!el)return;tipK=tipK===el.dataset.k?null:el.dataset.k;showTip();});
 document.addEventListener('pointerdown',ev=>{if(tipK&&!ev.target.closest('#eq-cc [data-k],#eq-mn')){tipK=null;showTip();}
  if(!ev.target.closest('#eq-mn'))$('#eq-dd').classList.remove('open');});
 const go=k=>{if(k<minK||k>nowK)return;month=k;$('#eq-dd').classList.remove('open');update();};
 $('#eq-prev').onclick=()=>go(month-1);$('#eq-next').onclick=()=>go(month+1);
 $('#eq-mt').onclick=()=>{const d=$('#eq-dd');d.querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.m===month));d.classList.toggle('open');};
 $('#eq-dd').onclick=ev=>{const b=ev.target.closest('[data-m]');if(b)go(+b.dataset.m);};
 document.querySelectorAll('#eq-chips .chip').forEach(b=>b.onclick=()=>{
  const p=b.dataset.p;
  if(selected.has(p)){if(selected.size>1)selected.delete(p);}else selected.add(p);
  b.classList.toggle('on',selected.has(p));
  update();
 });
 document.querySelectorAll('#eq-period .chip').forEach(b=>b.onclick=()=>{period=b.dataset.per;if(period!=='1M')month=homeK;document.querySelectorAll('#eq-period .chip').forEach(x=>x.classList.toggle('on',x===b));update();});
 $('#eq-txc').addEventListener('click',ev=>{const b=ev.target.closest('.chip');if(!b)return;txF.c=b.dataset.c;$('#eq-txc').querySelectorAll('.chip').forEach(x=>x.classList.toggle('on',x===b));const startK=period==='3M'?month-2:period==='12M'?month-11:period==='YTD'?Math.floor(month/12)*12:month;renderTx([...selected],startK,month);});
 $('#eq-txs').onchange=()=>{txF.s=$('#eq-txs').value;const startK=period==='3M'?month-2:period==='12M'?month-11:period==='YTD'?Math.floor(month/12)*12:month;renderTx([...selected],startK,month);};
 $('#eq-txq').oninput=()=>{txF.q=$('#eq-txq').value;const startK=period==='3M'?month-2:period==='12M'?month-11:period==='YTD'?Math.floor(month/12)*12:month;renderTx([...selected],startK,month);};
 window.__eqFix=update;
 if(!window.__eqRes){window.__eqRes=1;window.addEventListener('resize',()=>{if(window.__eqFix)window.__eqFix();});}
 update();
}
function renderGarage(D){
 const G=D.garage;if(!G||!$('#gar'))return;
 const vehicles=Array.isArray(G.vehicles)?G.vehicles:[];
 const byId={};vehicles.forEach(v=>byId[v.id]=v);
 const vName=id=>id==='unassigned'?'Unassigned':(byId[id]?(byId[id].name||byId[id].id):String(id||''));
 const MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
 const r2=n=>Math.round((+n||0)*100)/100;
 const pd=x=>{if(!x)return null;const a=String(x).split('-').map(Number);if(a.length<3||a.some(isNaN))return null;return new Date(a[0],a[1]-1,a[2]);};
 const ref=pd(G.asOf)||new Date();
 const fd=x=>{const d=pd(x);return d?d.toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric'}):String(x||'');};
 const fds=x=>{const d=pd(x);return d?d.toLocaleString('en-US',{month:'short',day:'numeric'}):String(x||'');};
 const days=x=>{const d=pd(x);return d===null?null:Math.round((d-ref)/864e5);};
 const duePill=x=>{const n=days(x);if(n===null)return'';if(n<0)return'<span class="pill danger">Overdue</span>';if(n<=30)return'<span class="pill warning">Due soon</span>';return'';};
 const dueColor=x=>{const n=days(x);return n===null?'':n<0?'color:var(--bad)':n<=30?'color:var(--warn)':'';};
 const rateTxt=r=>r===null||r===undefined||r===''?'':((+r<=1?+r*100:+r).toLocaleString('en-US',{maximumFractionDigits:2})+'%');
 const toneMap={danger:'danger',warn:'warning',warning:'warning',success:'success',info:''};
 const toneTxt={danger:'Alert',warn:'Warning',warning:'Warning',success:'OK',info:'Info'};
 // --- Month data: prefer G.months; fall back to G.spend ([YYYY-MM, vehicleId, category, amount, note]) if months is missing ---
 let M=G.months&&typeof G.months==='object'?G.months:null;
 if(!M){M={};(Array.isArray(G.spend)?G.spend:[]).forEach(r=>{const [m,vid,c,a,n]=r;const mm=M[m]=M[m]||{vehicles:{}};const v=mm.vehicles[vid]=mm.vehicles[vid]||{};const amt=+a||0;
  if(c==='loan')v.loan={payment:r2((v.loan?v.loan.payment:0)+amt),principal:null,interest:null,status:'paid',note:n};
  else if(c==='insurance')v.insurance={premium:r2((v.insurance?v.insurance.premium:0)+amt),status:'paid',note:n};
  else if(c==='charging'||c==='gas')v[c]={amount:r2((v[c]?v[c].amount:0)+amt),note:n};
  else (v[c]=v[c]||[]).push({item:n||c,amount:amt,note:n});});}
 const mKey=k=>Math.floor(k/12)+'-'+String(k%12+1).padStart(2,'0');
 const kOf=s=>{const a=String(s).split('-').map(Number);return a.length<2||a.some(isNaN)?null:a[0]*12+a[1]-1;};
 const now=new Date(),nowK=now.getFullYear()*12+now.getMonth();
 const allK=Object.keys(M).map(kOf).filter(k=>k!==null).sort((a,b)=>a-b);
 const mveh=k=>{const m=M[mKey(k)];return m&&m.vehicles?m.vehicles:{};};
 // Vehicle ids that appear in month data, in vehicles[] order, Unassigned last
 const seen=new Set();allK.forEach(k=>Object.keys(mveh(k)).forEach(id=>seen.add(id)));
 const vids=[...vehicles.map(v=>v.id).filter(id=>seen.has(id)&&id!=='unassigned'),...[...seen].filter(id=>!byId[id]&&id!=='unassigned').sort(),...(seen.has('unassigned')?['unassigned']:[])];
 const selected=new Set(vids);
 const CATS=[['principal','Principal','#3D7BD9'],['interest','Interest','#F5B841'],['loan','Loan','#6E548C'],['insurance','Insurance','#8C6BAE'],['charging','Charging','#2fd3c4'],['gas','Gas','#f5c542'],['maintenance','Maintenance','#D9534F'],['registration','Registration','#4F8A8B']];
 const EXTRA_COL='#7FA7E8';
 const lsum=a=>(Array.isArray(a)?a:[]).reduce((s,x)=>s+(+x.amount||0),0);
 const isPaid=o=>o&&o.status!=='due';
 // Paid amounts for one vehicle in one month. Due-but-unpaid items are tracked separately and never added to totals.
 function vAgg(v){const c={};CATS.forEach(x=>c[x[0]]=0);const o={c,extras:0,dueLoan:0,dueIns:0,coOwed:0,coRec:0};if(!v)return o;
  if(v.loan){if(isPaid(v.loan)){if(v.loan.principal===null||v.loan.principal===undefined)c.loan+=+v.loan.payment||0;else{c.principal+=+v.loan.principal||0;c.interest+=+v.loan.interest||0;}}else o.dueLoan+=+v.loan.payment||0;}
  (Array.isArray(v.loanExtras)?v.loanExtras:[]).forEach(e=>{if(isPaid(e))o.extras+=+e.payment||0;});
  if(v.insurance){if(isPaid(v.insurance))c.insurance+=+v.insurance.premium||0;else o.dueIns+=+v.insurance.premium||0;}
  if(v.charging)c.charging+=+v.charging.amount||0;if(v.gas)c.gas+=+v.gas.amount||0;
  c.maintenance+=lsum(v.maintenance);c.registration+=lsum(v.registration);
  if(v.coOwner){o.coOwed+=+v.coOwner.shareOwed||0;o.coRec+=+v.coOwner.received||0;}
  return o;}
 function agg(ks,ids){const t=vAgg(null);ks.forEach(k=>{const mv=mveh(k);ids.forEach(id=>{const a=vAgg(mv[id]);CATS.forEach(x=>t.c[x[0]]+=a.c[x[0]]);['extras','dueLoan','dueIns','coOwed','coRec'].forEach(f=>t[f]+=a[f]);});});
  CATS.forEach(x=>t.c[x[0]]=r2(t.c[x[0]]));['extras','dueLoan','dueIns','coOwed','coRec'].forEach(f=>t[f]=r2(t[f]));t.total=r2(CATS.reduce((s,x)=>s+t.c[x[0]],0));return t;}
 const hasAct=k=>{const a=agg([k],vids);return a.total>0||a.extras>0||a.coRec>0;};
 const avail=allK.filter(k=>k<=nowK&&hasAct(k)).sort((a,b)=>b-a);
 const homeK=avail.includes(nowK)||!avail.length?(avail.length?nowK:(allK.length?Math.min(allK[allK.length-1],nowK):nowK)):avail[0];
 const minK=avail.length?avail[avail.length-1]:homeK,maxK=Math.max(homeK,avail.length?avail[0]:homeK);
 let month=homeK,period='1M';
 const mLabel=k=>new Date(Math.floor(k/12),k%12,1).toLocaleString('en-US',{month:'long'}).toUpperCase()+(Math.floor(k/12)!==now.getFullYear()?' '+Math.floor(k/12):'');
 const mShort=k=>MN[k%12].toUpperCase()+(Math.floor(k/12)!==now.getFullYear()?' '+Math.floor(k/12):'');
 const mLong=k=>MN[k%12]+' '+Math.floor(k/12);
 const range=()=>{const s=period==='3M'?month-2:period==='12M'?month-11:period==='YTD'?Math.floor(month/12)*12:month;const ks=[];for(let k=s;k<=month;k++)ks.push(k);return ks;};
 const flags=Array.isArray(G.flags)?G.flags:[];
 const flagHtml=()=>{const fs=flags.filter(f=>!vids.includes(f.v)||selected.has(f.v));if(!fs.length)return'';
  return`<h2>Needs attention</h2><div class="card">${fs.map(f=>`<div class="row"><div class="main"><div class="k">${esc(vName(f.v))}</div><div class="t">${esc(f.t||'')}</div><div class="d">${esc(f.d||'')}</div></div><span class="pill ${toneMap[f.tone]||''}">${esc(toneTxt[f.tone]||f.tone||'Info')}</span></div>`).join('')}</div>`;};
 const row=(k,t,d,amt,pill)=>`<div class="row"><div class="main">${k?`<div class="k">${k}</div>`:''}<div class="t">${t}</div>${d?`<div class="d">${d}</div>`:''}</div><div style="text-align:right"><div class="amt">${amt||''}</div>${pill||''}</div></div>`;
 const stPill=s=>s==='paid'?'<span class="pill success">Paid</span>':s==='due'?'<span class="pill warning">Due</span>':s?`<span class="pill">${esc(s)}</span>`:'';
 const sec=t=>`<div class="k" style="font-size:11px;color:var(--t3);text-transform:uppercase;letter-spacing:.06em;margin-top:14px">${t}</div>`;
 const piBar=(p,i)=>{const s=(+p||0)+(+i||0);if(!s)return'';return`<div class="hbar" style="height:8px;border-radius:4px;margin:6px 0 0"><div class="seg" style="width:${p/s*100}%;background:#3D7BD9"></div><div class="seg" style="width:${i/s*100}%;background:#F5B841"></div></div>`;};
 const perTxt=p=>p==='month'?'/mo':p==='year'?'/yr':p?'/'+esc(p):'';
 // Standing (non-monthly) facts for a vehicle card
 function standing(v){const rows=[];if(!v)return'';
  if(v.registration&&(v.registration.expires||v.registration.state))rows.push(`<div class="row"><div class="main"><div class="k">Registration${v.registration.state?' · '+esc(v.registration.state):''}</div><div class="t">Expires</div></div><div style="text-align:right"><div class="amt" style="${dueColor(v.registration.expires)}">${v.registration.expires?fd(v.registration.expires):'Not on file'}</div>${duePill(v.registration.expires)}</div></div>`);
  if(v.inspection&&v.inspection.due)rows.push(`<div class="row"><div class="main"><div class="k">Inspection</div><div class="t">Due</div></div><div style="text-align:right"><div class="amt" style="${dueColor(v.inspection.due)}">${fd(v.inspection.due)}</div>${duePill(v.inspection.due)}</div></div>`);
  if(v.loan&&v.loan.balance!==undefined&&v.loan.balance!==null)rows.push(`<div class="row"><div class="main"><div class="k">Loan${v.loan.lender?' · '+esc(v.loan.lender):''}</div><div class="t">${usd(+v.loan.balance)} balance</div><div class="d">${[v.loan.payment!==undefined&&v.loan.payment!==null?usd(+v.loan.payment)+' payment':'',rateTxt(v.loan.rate),v.loan.nextDue?'next due '+fd(v.loan.nextDue):'',v.loan.asOf?'as of '+fd(v.loan.asOf):''].filter(Boolean).join(' · ')}</div></div><div style="text-align:right">${v.loan.nextDue?duePill(v.loan.nextDue):''}</div></div>`);
  const ms=(Array.isArray(v.maintenance)?v.maintenance:[]).filter(m=>m.status!=='done');
  ms.forEach(m=>rows.push(`<div class="row"><div class="main"><div class="k">Open item</div><div class="t">${esc(m.item||'')}</div><div class="d">${[m.dueMiles?Number(m.dueMiles).toLocaleString()+' mi':'',m.note?esc(m.note):''].filter(Boolean).join(' · ')}</div></div><div style="text-align:right"><div class="amt" style="${dueColor(m.due)}">${m.due?fd(m.due):''}</div><span class="pill ${m.status==='overdue'?'danger':m.status==='upcoming'?'warning':''}">${esc(m.status||'')}</span></div></div>`));
  return rows.join('');}
 // Month (or range) section for one vehicle id
 function monthly(id,ks){const one=ks.length===1;const out=[];const ms=ks.filter(k=>mveh(k)[id]).map(k=>[k,mveh(k)[id]]);
  if(!ms.length)return'';
  // Loan
  const loans=ms.filter(([k,v])=>v.loan);
  if(one&&loans.length){const l=loans[0][1].loan;const split=l.principal!==null&&l.principal!==undefined;
   out.push(row(`Loan payment${l.due?' · due '+esc(fds(l.due)):''}${l.paidOn?' · paid '+esc(fds(l.paidOn)):''}`,`${split?`Principal ${usd(r2(l.principal))} · Interest ${usd(r2(l.interest))}`:'Payment'}`,[l.balanceAfter!==undefined?`Balance ${usd(r2(l.balanceBefore))} → ${usd(r2(l.balanceAfter))}`:'',l.status==='due'?'Not paid yet, not counted in spend':'',esc(l.note||'')].filter(Boolean).join(' · ')+(split?piBar(l.principal,l.interest):''),usd(r2(l.payment)),stPill(l.status)));}
  else if(loans.length){const paid=loans.filter(([k,v])=>isPaid(v.loan)),due=loans.filter(([k,v])=>!isPaid(v.loan));
   const P=r2(paid.reduce((s,[k,v])=>s+(+v.loan.principal||0),0)),I=r2(paid.reduce((s,[k,v])=>s+(+v.loan.interest||0),0)),T=r2(paid.reduce((s,[k,v])=>s+(+v.loan.payment||0),0));
   const split=paid.every(([k,v])=>v.loan.principal!==null&&v.loan.principal!==undefined);
   out.push(row(`Loan · ${paid.length} payment${paid.length===1?'':'s'}`,split?`Principal ${usd(P)} · Interest ${usd(I)}`:'Payments',(due.length?`${due.length} due, not counted · `:'')+(split?piBar(P,I):''),usd(T),due.length?'<span class="pill warning">Due</span>':''));}
  // Extra payments (e.g. GAP refund) — one-offs, outside the regular loan line
  ms.forEach(([k,v])=>(Array.isArray(v.loanExtras)?v.loanExtras:[]).forEach(e=>out.push(row(`Extra payment${e.paidOn?' · '+esc(fds(e.paidOn)):''}${one?'':' · '+mLong(k)}`,e.kind==='gapRefund'?'GAP refund applied to loan':esc(e.kind||'Extra payment'),[e.principal!==undefined?`Principal ${usd(r2(e.principal))} · Interest ${usd(r2(e.interest))}`:'',e.balanceAfter!==undefined?'Balance after '+usd(r2(e.balanceAfter)):'',esc(e.note||'')].filter(Boolean).join(' · '),usd(r2(e.payment)),stPill(e.status)))));
  // Month-end loan balance for multi-month ranges
  if(!one){const last=[...ms].reverse().find(([k,v])=>v.loan&&isPaid(v.loan));if(last){const v=last[1];const ex=(Array.isArray(v.loanExtras)?v.loanExtras:[]).filter(isPaid);const bal=ex.length&&ex[ex.length-1].balanceAfter!==undefined?ex[ex.length-1].balanceAfter:v.loan.balanceAfter;if(bal!==undefined&&bal!==null)out.push(row('Loan balance',`End of ${mLong(last[0])}`,'','' +usd(r2(bal)),''));}}
  // Insurance on its own line
  const ins=ms.filter(([k,v])=>v.insurance);
  if(one&&ins.length){const i=ins[0][1].insurance;out.push(row(`Insurance${i.carrier?' · '+esc(i.carrier):''}`,`Premium${i.coversMonth?' for '+esc(mLong(kOf(i.coversMonth))):''}`,[i.due?'due '+fds(i.due)+(i.dueInferred?' (inferred)':''):'',i.paidOn?'paid '+fds(i.paidOn):'',esc(i.note||'')].filter(Boolean).join(' · '),usd(r2(i.premium))+perTxt(i.period),stPill(i.status)));}
  else if(ins.length){const paid=ins.filter(([k,v])=>isPaid(v.insurance));const T=r2(paid.reduce((s,[k,v])=>s+(+v.insurance.premium||0),0));const car=[...new Set(ins.map(([k,v])=>v.insurance.carrier).filter(Boolean))].join(', ');
   out.push(row(`Insurance${car?' · '+esc(car):''}`,`${paid.length} premium${paid.length===1?'':'s'}`,ins.length>paid.length?`${ins.length-paid.length} due, not counted`:'',usd(T),''));}
  // Charging / gas
  [['charging','Charging'],['gas','Gas']].forEach(([c,L])=>{const xs=ms.filter(([k,v])=>v[c]&&+v[c].amount);if(!xs.length)return;const T=r2(xs.reduce((s,[k,v])=>s+(+v[c].amount||0),0));out.push(row('',L,one?esc(xs[0][1][c].note||''):`${xs.length} month${xs.length===1?'':'s'}`,usd(T),''));});
  // Maintenance & registration items
  [['maintenance','Maintenance'],['registration','Registration']].forEach(([c,L])=>ms.forEach(([k,v])=>(Array.isArray(v[c])?v[c]:[]).forEach(it=>out.push(row(`${L}${it.date?' · '+esc(fds(it.date)):(one?'':' · '+mLong(k))}`,esc(it.item||it.note||L),it.item&&it.note&&it.note!==it.item?esc(it.note):'',usd(r2(it.amount)),'')))));
  // Co-owner share (an inflow, not a cost)
  const co=ms.filter(([k,v])=>v.coOwner);
  if(co.length){const ow=r2(co.reduce((s,[k,v])=>s+(+v.coOwner.shareOwed||0),0)),rc=r2(co.reduce((s,[k,v])=>s+(+v.coOwner.received||0),0));const rb=co[co.length-1][1].coOwner.runningBalance;
   out.push(row('Co-owners · 50% share',`Received ${usd(rc)} of ${usd(ow)} owed`,rb!==undefined&&rb!==null?`Running balance ${rb>0?usd(r2(rb))+' they owe':rb<0?usd(r2(-rb))+' credit':'even'}`:'',`<span style="color:var(--ok)">+${usd(rc)}</span>`,''));}
  return out.join('');}
 // Due items after the current month (not counted), shown on the current month's card
 function upcoming(id,ks){if(ks[ks.length-1]!==homeK||homeK!==nowK)return'';const out=[];
  allK.filter(k=>k>nowK).forEach(k=>{const v=mveh(k)[id];if(!v)return;
   if(v.loan&&v.loan.status==='due')out.push(row(`Coming up · ${mLong(k)}`,`Loan payment${v.loan.due?' due '+esc(fds(v.loan.due)):''}`,v.loan.principal!==undefined&&v.loan.principal!==null?`Principal ${usd(r2(v.loan.principal))} · Interest ${usd(r2(v.loan.interest))} · not counted until paid`:'Not counted until paid',usd(r2(v.loan.payment)),stPill('due')));
   if(v.insurance&&v.insurance.status==='due')out.push(row(`Coming up · ${mLong(k)}`,'Insurance premium','Not counted until paid',usd(r2(v.insurance.premium)),stPill('due')));});
  return out.join('');}
 function cards(ks){const ids=[...vehicles.map(v=>v.id).filter(id=>id!=='unassigned'&&(vids.includes(id)?selected.has(id):false)),...vids.filter(id=>!byId[id]&&selected.has(id))];
  return ids.map(id=>{const v=byId[id];const sub=v?[v.year,v.make,v.model].filter(Boolean).join(' '):'Spend not tied to one vehicle';
   const mh=monthly(id,ks),up=upcoming(id,ks);
   return`<h2>${esc(vName(id))}</h2><div class="card"><div class="sub">${esc(sub)}${v&&v.type?' · '+esc(v.type==='boat'?'Boat':'Car'):''}${v&&v.vinLast?' · VIN …'+esc(v.vinLast):''}</div>${standing(v)}${sec(ks.length===1?mLong(ks[0]):mLong(ks[0])+' – '+mLong(ks[ks.length-1]))}${mh||'<div class="d" style="color:var(--t3);font-size:13px;padding:10px 0">No activity in this period.</div>'}${up}</div>`;}).join('');}
 const chipsHtml=vids.length?`<h2>Vehicle</h2><div class="chips" id="gar-chips">${vids.map(id=>`<button class="chip on" data-v="${esc(id)}">${esc(vName(id))}</button>`).join('')}</div>`:'';
 $('#gar').innerHTML=`<h1>Garage</h1><div class="sub">As of ${esc(G.asOf||'')} · each payment counted in the month it covers</div>${chipsHtml}
 <div class="mnav" id="gar-mn"><button id="gar-prev" aria-label="Previous month">‹</button><button id="gar-mt" class="mt"></button><button id="gar-next" aria-label="Next month">›</button>
 <div class="mdd" id="gar-dd">${avail.map(k=>`<button data-m="${k}">${mLabel(k)}</button>`).join('')}</div></div>
 <div class="chips" id="gar-period" style="margin-top:10px"><button class="chip on" data-per="1M">Month</button><button class="chip" data-per="3M">Last 3 months</button><button class="chip" data-per="YTD">YTD</button><button class="chip" data-per="12M">Last 12 months</button></div>
 <h2>Spend</h2><div class="card"><div class="eq-num" id="gar-total" style="font-size:22px"></div><div class="leg2" id="gar-leg" style="margin:8px 0 0"></div><div class="hbar" id="gar-bar"></div><div class="d" id="gar-note" style="color:var(--t3);font-size:11px;margin-top:6px"></div></div>
 <div id="gar-co"></div>
 <h2 id="gar-th">By month</h2><div class="card"><div id="gar-trend"></div></div>
 <div id="gar-flags"></div><div id="gar-cards"></div>`;
 function trendHtml(ks){const end=ks[ks.length-1];const n=Math.max(6,ks.length);const tk=[];for(let k=end-n+1;k<=end;k++)if(k>=allK[0])tk.push(k);
  const A=tk.map(k=>agg([k],[...selected]));const mx=Math.max(1,...A.map(a=>a.total+a.extras));
  return`<div style="display:flex;gap:6px;align-items:flex-end;height:170px">${tk.map((k,i)=>{const a=A[i];const inR=ks.includes(k);
   const segs=CATS.filter(c=>a.c[c[0]]>0).map(c=>`<div style="height:${a.c[c[0]]/mx*100}%;background:${c[2]};min-height:1px" title="${c[1]}: ${usd(a.c[c[0]])}"></div>`).reverse().join('');
   const ex=a.extras>0?`<div style="height:${a.extras/mx*100}%;background:repeating-linear-gradient(45deg,${EXTRA_COL} 0 4px,transparent 4px 7px);min-height:1px" title="Extra payment: ${usd(a.extras)}"></div>`:'';
   return`<button data-gk="${k}" style="flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:stretch;gap:4px;background:none;border:0;padding:0;font:inherit;color:var(--t3);opacity:${inR?1:.4}"><div style="font-size:10px;text-align:center;font-variant-numeric:tabular-nums;color:${inR?'var(--t2)':'var(--t3)'}">${a.total?'$'+Math.round(a.total).toLocaleString('en-US'):''}</div><div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;border-radius:6px 6px 2px 2px;overflow:hidden">${ex}${segs}</div><div style="font-size:11px;text-align:center;${inR?'color:var(--t);font-weight:700':''}">${MN[k%12]}</div></button>`;}).join('')}</div>`;}
 function update(){const ks=range(),ids=[...selected];const a=agg(ks,ids);
  $('#gar-mt').textContent=period==='1M'?mLabel(month):mShort(ks[0])+' \u2013 '+mShort(month);
  $('#gar-prev').disabled=ks[0]<=minK;$('#gar-next').disabled=month>=maxK;
  const cs=CATS.filter(c=>a.c[c[0]]>0);
  $('#gar-total').textContent=usd(a.total);
  $('#gar-leg').innerHTML=cs.map(c=>`<span><i style="background:${c[2]}"></i>${c[1]} <b>${usd(a.c[c[0]])}</b></span>`).join('')+(a.extras>0?`<span><i style="background:${EXTRA_COL}"></i>Extra payment <b>${usd(a.extras)}</b></span>`:'');
  const sc=Math.max(a.total,1);
  $('#gar-bar').innerHTML=cs.map(c=>`<div class="seg" style="width:${a.c[c[0]]/sc*100}%;background:${c[2]}" title="${c[1]}: ${usd(a.c[c[0]])}"></div>`).join('')||'<div class="seg" style="width:0;min-width:0"></div>';
  const notes=[];const ln=r2(a.c.principal+a.c.interest+a.c.loan);if(ln)notes.push(`Loan payments ${usd(ln)} (principal + interest)`);
  if(a.extras>0)notes.push(`${usd(a.extras)} extra payment (e.g. GAP refund) applied to a loan, shown separately and not in the total`);
  if(a.dueLoan+a.dueIns>0)notes.push(`${usd(r2(a.dueLoan+a.dueIns))} due but not yet paid, not counted`);
  $('#gar-note').textContent=notes.join(' · ');
  $('#gar-co').innerHTML=a.coOwed>0||a.coRec>0?`<h2>Co-owner share</h2><div class="card"><div class="row" style="padding:0;border:0"><div class="main"><div class="t">Received ${usd(a.coRec)}</div><div class="d">${usd(a.coOwed)} owed (50% of shared loan, insurance and repairs)</div></div><div class="amt" style="color:${a.coRec-a.coOwed>=-0.005?'var(--ok)':'var(--warn)'}">${a.coRec-a.coOwed>=0?'+':'−'}${usd(Math.abs(r2(a.coRec-a.coOwed)))}</div></div><div class="hbar" style="height:10px;border-radius:5px"><div class="seg" style="width:${Math.min(100,a.coOwed?a.coRec/a.coOwed*100:100)}%;background:#7D9B6A"></div></div><div class="d" style="color:var(--t3);font-size:11px">Inflow, not a cost: not subtracted from spend</div></div>`:'';
  $('#gar-th').textContent=period==='1M'?'By month':'By month · selected range';
  $('#gar-trend').innerHTML=trendHtml(ks);
  $('#gar-trend').querySelectorAll('[data-gk]').forEach(b=>b.onclick=()=>{const k=+b.dataset.gk;if(period!=='1M'){period='1M';document.querySelectorAll('#gar-period .chip').forEach(x=>x.classList.toggle('on',x.dataset.per==='1M'));}go(k);});
  $('#gar-flags').innerHTML=flagHtml();
  $('#gar-cards').innerHTML=cards(ks);}
 const go=k=>{if(k<minK||k>maxK)return;month=k;$('#gar-dd').classList.remove('open');update();};
 $('#gar-prev').onclick=()=>go(month-1);$('#gar-next').onclick=()=>go(month+1);
 $('#gar-mt').onclick=()=>{const d=$('#gar-dd');d.querySelectorAll('button').forEach(b=>b.classList.toggle('on',+b.dataset.m===month));d.classList.toggle('open');};
 $('#gar-dd').onclick=ev=>{const b=ev.target.closest('[data-m]');if(b)go(+b.dataset.m);};
 if(!window.__garDoc){window.__garDoc=1;document.addEventListener('pointerdown',ev=>{const d=$('#gar-dd');if(d&&!ev.target.closest('#gar-mn'))d.classList.remove('open');});}
 document.querySelectorAll('#gar-chips .chip').forEach(b=>b.onclick=()=>{const id=b.dataset.v;
  if(selected.has(id)){if(selected.size>1)selected.delete(id);}else selected.add(id);
  b.classList.toggle('on',selected.has(id));update();});
 document.querySelectorAll('#gar-period .chip').forEach(b=>b.onclick=()=>{period=b.dataset.per;if(period!=='1M')month=homeK;document.querySelectorAll('#gar-period .chip').forEach(x=>x.classList.toggle('on',x===b));update();});
 window.__garAgg=agg;window.__garState=()=>({month,period,range:range().map(mKey),selected:[...selected]});
 update();
}

function render(D){const now=new Date();const key=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
 const keys=Object.keys(D.home).sort();const k=D.home[key]?key:keys[keys.length-1];
 const [y,m]=k.split('-').map(Number);const label=new Date(y,m-1,1).toLocaleString('en-US',{month:'long',year:'numeric'});
 const stale=k!==key;const H=D.home[k];
 const icon=s=>s==='ok'?'<span class="ic ok">✓</span>':s==='x'?'<span class="ic bad">✕</span>':'<span class="ic va">–</span>';
 $('#app').innerHTML=`<div class="tabs"><button class="tab on" data-t="home">Home</button><button class="tab" data-t="det">Details</button><button class="tab" data-t="eq">Equity</button>${D.garage?'<button class="tab" data-t="gar">Garage</button>':''}</div>
 <div id="home" class="view"><div class="sub" style="margin-top:14px">${stale?'Latest data':'This month'}</div><h1>${esc(label)}</h1>
 ${stale?`<div class="sub" style="color:var(--warn)">No data yet for ${new Date().toLocaleString('en-US',{month:'long'})}; showing ${esc(label)}</div>`:''}
 <div class="card" style="margin-top:16px;padding:4px 16px">${H.map((h,i)=>`<button class="prop" data-i="${i}">${icon(h.state)}<span class="pn">${esc(h.p)}</span><span class="ps ${h.state}">${esc(h.sum)}</span><span class="chev">›</span></button>`).join('')}</div><button class="link" id="refreshbtn" style="display:block;margin:14px auto 2px">↻ Refresh</button></div>
 <div id="det" class="view" style="display:none"></div>
 <div id="eq" class="view" style="display:none"></div>${D.garage?'<div id="gar" class="view" style="display:none"></div>':''}
 <div id="scrim"></div><div id="sheet"><div class="grab"></div><div id="sc"></div></div>`;
 renderDetails(D);
 renderEquity(D);
 if(D.garage)renderGarage(D);
 const rb=$('#refreshbtn');if(rb)rb.onclick=()=>refreshData(rb);
 document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.toggle('on',x===t));
  ['home','det','eq','gar'].forEach(v=>{const el=$('#'+v);if(!el)return;el.style.display=v===t.dataset.t?'block':'none';if(v===t.dataset.t){el.style.animation='none';el.offsetHeight;el.style.animation='';}});if(t.dataset.t==='eq'&&window.__eqFix)window.__eqFix();window.scrollTo({top:0});});
 const close=()=>{$('#sheet').classList.remove('open');$('#scrim').classList.remove('open');};
 $('#scrim').onclick=close;
 document.querySelectorAll('.prop').forEach(b=>b.onclick=()=>{const h=H[b.dataset.i];
  const head=h.state==='x'?'What\'s owed':h.state==='ok'?'What was paid':'Status';
  $('#sc').innerHTML=`<div class="k">${esc(label)}</div><h2 style="margin:4px 0 2px;font-size:22px;text-transform:none;letter-spacing:-.01em;color:var(--t)">${esc(h.p)}</h2><div class="sub">${head} · ${esc(h.sum)}</div>
  <div style="margin-top:12px">${h.items.map(it=>`<div class="row"><div class="main"><div class="t">${esc(it.t)}</div><div class="d">${it.w?esc(it.w)+' · ':''}${esc(it.n)}</div></div><div class="amt">${esc(it.a)}</div></div>`).join('')}</div>
  <button class="btn" style="margin-top:16px;max-width:none" id="cls">Close</button>`;
  $('#cls').onclick=close;$('#scrim').classList.add('open');$('#sheet').classList.add('open');});
 let sy=null;const sh=$('#sheet');sh.addEventListener('touchstart',e=>{sy=e.touches[0].clientY;},{passive:true});
 sh.addEventListener('touchend',e=>{if(sy!==null&&e.changedTouches[0].clientY-sy>60)close();sy=null;});
 $('#app').classList.add('show');}
