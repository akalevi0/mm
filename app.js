const SB_URL='https://rwtwjkeeqhjqozivxcsm.supabase.co', SB_KEY='sb_publishable_wFBf3pVx52ulLIps7_as3w_n_HBEhvL';
const sb=supabase.createClient(SB_URL,SB_KEY);
const $=s=>document.getElementById(s),A=$('app');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let me=null,code=null,room=null,players=[],answered=[],QS={},mine={},skew=0,err='',signup=false,busy=false,ch=null,tk=false,uname='';
const now=()=>Date.now()+skew;
const hex=u=>[...new TextEncoder().encode(u.trim().toLowerCase())].map(b=>b.toString(16).padStart(2,'0')).join('')+'@trivia.app';

async function api(action,body={},fn='game'){
  const {data:{session}}=await sb.auth.getSession();
  const r=await fetch('/.netlify/functions/'+fn,{method:'POST',headers:{Authorization:'Bearer '+session.access_token},body:JSON.stringify({action,...body})});
  const j=await r.json().catch(()=>({}));if(j.now)skew=j.now-Date.now();
  if(!r.ok)throw new Error(j.error||'حدث خطأ');return j;
}
async function init(){
  const {data:{session}}=await sb.auth.getSession();
  if(session){me=session.user;try{await api('ping')}catch(e){}}
  render();setInterval(loop,700);setInterval(refresh,3000);
}
async function auth(){
  const u=$('un').value.trim(),p=$('pw').value;
  if(u.length<3||p.length<6){err='الاسم ٣ أحرف على الأقل وكلمة المرور ٦ على الأقل';return render()}
  busy=true;err='';render();
  const f=signup?sb.auth.signUp({email:hex(u),password:p,options:{data:{username:u.slice(0,14)}}}):sb.auth.signInWithPassword({email:hex(u),password:p});
  const {data,error}=await f;busy=false;
  if(error){err=(signup?'الاسم مستخدم أو البيانات غير صالحة':'اسم المستخدم أو كلمة المرور غير صحيحة')+' ('+error.message+')';return render()}
  me=data.user||(data.session&&data.session.user);if(!data.session){err='فعّل الدخول بدون تأكيد البريد في Supabase';me=null}
  try{await api('ping')}catch(e){}render();
}
async function enter(c){
  busy=true;err='';render();
  try{await api('join',{code:c});code=c;listen();await refresh()}catch(e){err=e.message}
  busy=false;render();
}
function listen(){
  if(ch)sb.removeChannel(ch);
  ch=sb.channel('r'+code);
  ['rooms','room_players','answered'].forEach(t=>ch.on('postgres_changes',{event:'*',schema:'public',table:t,filter:'code=eq.'+code},refresh));
  ch.subscribe();
}
async function refresh(){
  if(!code)return;
  const [a,b,c]=await Promise.all([sb.from('rooms').select('*').eq('code',code).maybeSingle(),sb.from('room_players').select('*').eq('code',code),sb.from('answered').select('*').eq('code',code)]);
  room=a.data;players=b.data||[];answered=c.data||[];
  if(!room||room.state==='lobby'){QS={};mine={}}
  else if(room.qcount&&!QS[room.qi]){const q=await sb.from('room_questions').select('pub').eq('code',code).eq('idx',room.qi).maybeSingle();if(q.data)QS[room.qi]=q.data.pub}
  render();
}
async function loop(){
  if(!room||tk)return;
  const t=now(),n=answered.filter(a=>a.qi===room.qi).length;
  const due=(room.state==='q'&&(t>=room.qstart+room.t*1000||n>=players.length))||(room.state==='reveal'&&t>=room.rstart+5000);
  if(due){tk=true;try{await api('tick',{code});await refresh()}catch(e){}tk=false}
  const el=$('tm');if(el&&room.state==='q')el.textContent=Math.max(0,Math.ceil((room.qstart+room.t*1000-t)/1000));
}
const isHost=()=>room&&room.host===me.id;
const nm=id=>(players.find(p=>p.user_id===id)||{}).name||'';
function teamMap(){const t={},c=[0,0],ids=players.map(p=>p.user_id).sort();ids.forEach(p=>{const m=(room.teams||{})[p];if(m===0||m===1){t[p]=m;c[m]++}});ids.forEach(p=>{if(t[p]===undefined){const m=c[0]<=c[1]?0:1;t[p]=m;c[m]++}});return t}
function tsum(){const t=teamMap(),s=[0,0];players.forEach(p=>{s[t[p.user_id]]+=(room.scores||{})[p.user_id]||0});return s}
const pc=(id,extra='')=>{const tm=room.mode==='team',tv=tm?teamMap()[id]:0;
  return `<div class="pl" ${tm?`style="border-inline-start:6px solid ${tv?'#f59e0b':'#22d3ee'}"`:''} ${tm&&isHost()&&room.state==='lobby'?`data-a="tm" data-v="${esc(id)}"`:''}><div class="av">${esc((nm(id)||'?')[0])}</div><b>${esc(nm(id))}</b>${id===room.host?' 👑':''}${tm?(tv?' 🟠':' 🔵'):''}${extra}</div>`};
const rank=()=>players.map(p=>p.user_id).sort((a,b)=>((room.scores||{})[b]||0)-((room.scores||{})[a]||0));

function render(){
  const keep=$('nv')?.value;let h='<h1>تحدّي المعلومات</h1>';
  if(!me){
    h+=`<div class="card"><input id="un" placeholder="اسم المستخدم" maxlength="14" value="${esc(uname)}"><input id="pw" type="password" placeholder="كلمة المرور">
    <button class="btn g" data-a="auth" ${busy?'disabled':''}>${signup?'إنشاء حساب':'تسجيل الدخول'}</button>
    <button class="chip" style="width:100%" data-a="sw">${signup?'لدي حساب':'حساب جديد'}</button><p class="err">${esc(err)}</p></div>`;
  }else if(!code||!room){
    h+=`<p class="mut">أهلاً ${esc(me.user_metadata?.username||'')} 👋</p><div class="card"><button class="btn g" data-a="create" ${busy?'disabled':''}>🎮 إنشاء غرفة</button></div>
    <div class="card"><input id="cd" placeholder="رمز الغرفة" maxlength="5" style="direction:ltr;text-transform:uppercase"><button class="btn b" data-a="join" ${busy?'disabled':''}>🔑 انضمام</button></div>
    <p class="err">${esc(err)}</p><button class="btn opt" data-a="out">تسجيل الخروج</button>`;
  }else if(room.state==='lobby'){
    h+=`<div class="card"><div class="mut">رمز الغرفة</div><div class="code">${esc(code)}</div><button class="btn p" data-a="copy">نسخ الرمز</button></div><div class="card"><b>اللاعبون (${players.length}/8)</b>`;
    players.forEach(p=>h+=pc(p.user_id));for(let i=players.length;i<8;i++)h+='<div class="pl em">في الانتظار…</div>';h+='</div>';
    if(isHost())h+=`<div class="card"><b>نمط اللعب</b><div class="row">${[['solo','فردي'],['team','فرق']].map(([m,l])=>`<button class="chip ${room.mode===m?'on':''}" data-a="set" data-k="mode" data-v="${m}">${l}</button>`).join('')}</div>
      ${room.mode==='team'?'<p class="mut">🔵 الأزرق · 🟠 البرتقالي — اضغط على لاعب لنقله</p>':''}
      <b>عدد الأسئلة</b><div class="row">${[5,10,15,20,30].map(n=>`<button class="chip ${room.n===n?'on':''}" data-a="set" data-k="n" data-v="${n}">${n}</button>`).join('')}</div>
      <b>مدة السؤال (ثانية)</b><div class="row">${[10,15,20,30,60].map(n=>`<button class="chip ${room.t===n?'on':''}" data-a="set" data-k="t" data-v="${n}">${n}</button>`).join('')}</div></div>
      <button class="btn g" data-a="start">▶ ابدأ اللعبة</button>`;
    else h+=`<p class="mut">${room.mode==='team'?'وضع الفرق · ':''}${room.n} أسئلة · ${room.t} ثانية — بانتظار صاحب الغرفة…</p>`;
    if(room.gerr)h+=`<p class="err">${esc(room.gerr)}</p>`;
    h+='<button class="btn opt" data-a="leave">مغادرة</button>';
  }else if(room.state==='gen'){
    h+='<div class="card q">🤖 جارٍ تجهيز الأسئلة والتحقق منها…<br><span class="mut">قد يستغرق دقيقة</span></div>';
  }else if(room.state==='q'||room.state==='reveal'){
    const q=QS[room.qi],rev=room.state==='reveal';
    if(!q)return A.innerHTML=h+'<p class="mut">…</p>';
    const my=answered.some(a=>a.qi===room.qi&&a.user_id===me.id),mv=mine[room.qi],ans=rev&&room.reveal?room.reveal.a:null;
    const left=Math.max(0,Math.ceil((room.qstart+room.t*1000-now())/1000));
    h+=`<div class="mut">السؤال ${room.qi+1} من ${room.qcount}</div><div class="ring"><span id="tm">${rev?'✓':left}</span></div><div class="q">${esc(q.q)}</div>`;
    const cls=(val)=>rev?(val===ans?'ok':(mv===val?'no':'')):(mv===val?'sel':'');
    if(q.k==='mc')q.o.forEach((o,i)=>h+=`<button class="btn opt ${cls(i)}" data-a="ans" data-v="${i}" ${rev||my?'disabled':''}>${esc(o)}</button>`);
    else if(q.k==='tf')[[true,'صح ✔'],[false,'خطأ ✖']].forEach(([b,l])=>h+=`<button class="btn opt ${cls(b)}" data-a="ans" data-v="${b}" ${rev||my?'disabled':''}>${l}</button>`);
    else h+=rev?`<div class="card q">الإجابة: <b>${esc(ans)}</b> ${esc(q.u||'')}<br><span class="mut">إجابتك: ${mv!==undefined?esc(mv):'—'}</span></div>`
      :(my?`<div class="card mut">تم إرسال إجابتك: ${esc(mv??'')}</div>`:`<input id="nv" type="number" inputmode="numeric" placeholder="اكتب رقماً (${esc(q.u||'')})"><button class="btn o" data-a="num">إرسال</button>`);
    if(room.mode==='team'){const s=tsum();h+=`<div class="row"><div class="card" style="text-align:center;border:2px solid #22d3ee">🔵 ${s[0]}</div><div class="card" style="text-align:center;border:2px solid #f59e0b">🟠 ${s[1]}</div></div>`}
    h+=`<div class="card">${rank().map(id=>pc(id,`<span class="mut">${rev?'+'+((room.last||{})[id]||0):(answered.some(a=>a.qi===room.qi&&a.user_id===id)?'✔':'…')}</span><span class="sc">${(room.scores||{})[id]||0}</span>`)).join('')}</div>`;
  }else{
    const r=rank(),med=['🥇','🥈','🥉'];
    if(room.mode==='team'){const s=tsum();h+=`<div class="card"><div class="q">🏆 ${s[0]===s[1]?'تعادل!':(s[0]>s[1]?'🔵 الفريق الأزرق':'🟠 الفريق البرتقالي')+' هو الفائز'}<br>🔵 ${s[0]} — 🟠 ${s[1]}</div></div>`}
    h+=`<div class="card"><div class="q">🏆 ${room.mode==='team'?'أفضل لاعب':'الفائز'}: <b>${esc(nm(r[0]))}</b></div>`+r.map((id,i)=>pc(id,`<span class="sc">${med[i]||''} ${(room.scores||{})[id]||0}</span>`)).join('')+'</div>';
    if(isHost())h+='<button class="btn g" data-a="again">🔁 لعب مرة أخرى</button>';
    h+='<button class="btn opt" data-a="leave">القائمة الرئيسية</button>';
  }
  A.innerHTML=h;const i=$('nv');if(i&&keep)i.value=keep;
}
A.addEventListener('click',async e=>{
  const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,v=b.dataset.v;
  try{
    if(a==='sw'){uname=$('un').value;signup=!signup;err='';render()}
    else if(a==='auth'){uname=$('un').value;auth()}
    else if(a==='out'){await sb.auth.signOut();me=null;render()}
    else if(a==='create'){busy=true;render();const j=await api('create');await enter(j.code)}
    else if(a==='join'){const c=$('cd').value.trim().toUpperCase();if(c)enter(c)}
    else if(a==='copy'){try{await navigator.clipboard.writeText(code);b.textContent='تم النسخ ✓'}catch(x){b.textContent=code}}
    else if(a==='set'){await api('settings',{code,[b.dataset.k]:b.dataset.k==='mode'?v:+v})}
    else if(a==='tm'){const t=teamMap();await api('team',{code,teams:{...t,[v]:1-t[v]}})}
    else if(a==='start'){await api('start',{code},'generate-background')}
    else if(a==='ans'||a==='num'){
      const val=a==='num'?($('nv').value===''?null:+$('nv').value):(v==='true'?true:v==='false'?false:+v);
      if(val===null||mine[room.qi]!==undefined)return;mine[room.qi]=val;render();
      try{await api('answer',{code,qi:room.qi,v:val})}catch(x){delete mine[room.qi];err=x.message}
    }
    else if(a==='again')await api('again',{code});
    else if(a==='leave'){try{await api('leave',{code})}catch(x){}if(ch)sb.removeChannel(ch);code=null;room=null;players=[];answered=[];QS={};mine={};render()}
  }catch(x){err=x.message;busy=false;render()}
  if(['set','tm','start','again'].includes(a))refresh();
});
init();
