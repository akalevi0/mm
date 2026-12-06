const {sb,who}=require('./_lib');
const okQ=x=>x&&typeof x.q==='string'&&x.q.length>5&&((x.k==='mc'&&Array.isArray(x.o)&&x.o.length===4&&x.o.every(o=>typeof o==='string')&&Number.isInteger(x.a)&&x.a>=0&&x.a<4)||(x.k==='tf'&&typeof x.a==='boolean')||(x.k==='num'&&typeof x.a==='number'&&isFinite(x.a)&&typeof x.u==='string'));
async function ai(p){
  const m=process.env.GEMINI_MODEL||'gemini-2.0-flash';
  let last='';
  for(let i=0;i<5;i++){
    const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+m+':generateContent',{method:'POST',
      headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{parts:[{text:p}]}],generationConfig:{temperature:0.7,responseMimeType:'application/json'}})});
    const j=await r.json();
    if(j.candidates)return JSON.parse(j.candidates[0].content.parts[0].text);
    last=(j.error&&j.error.message)||'no response';
    const busy=r.status===503||r.status===429||/demand|overload|quota|try again/i.test(last);
    if(!busy)break;
    await new Promise(function(ok){setTimeout(ok,4000*(i+1))});
  }
  throw new Error(last);
}
const TOP=['history and ancient civilizations','geography and countries','science and inventions','sports','space and astronomy','technology','animals and nature','culture, literature and arts'];
async function chunk(n,topic,ex){
  const p1='Return JSON {"items":[...]} with '+n+' Arabic general-knowledge trivia questions. Focus mainly on: '+topic+'. Kinds: {"k":"mc","q":"..","o":[4 options],"a":index 0-3 (vary it)}, {"k":"tf","q":"statement","a":true|false}, {"k":"num","q":"..","a":number,"u":"unit in Arabic"}. Mix the kinds. STRICT: only facts you are certain of, stable over time and undisputed; exactly one clear answer; no opinions or estimates; numeric answers must be exact, well-established figures and the question must name the reference or date. Do NOT repeat or paraphrase: '+JSON.stringify(ex);
  const g=await ai(p1);
  const c=(g.items||[]).filter(okQ);
  if(!c.length)return [];
  const p2='You are a strict fact-checker. Return JSON {"ok":[indexes]} listing only the 0-based indexes of questions whose stated answer is definitely correct, undisputed, unambiguous and not time-dependent (>=99% sure). Drop any doubtful one. '+JSON.stringify(c.map((x,i)=>Object.assign({i:i},x)));
  const v=await ai(p2);
  return (v.ok||[]).map(function(i){return c[i]}).filter(Boolean);
}
exports.handler=async e=>{
  const u=await who(e);if(!u)return{statusCode:401};
  const {code}=JSON.parse(e.body||'{}');
  const {data:r}=await sb.from('rooms').select('*').eq('code',code).single();
  if(!r||r.host!==u.id||r.state!=='lobby')return{statusCode:403};
  await sb.from('rooms').update({state:'gen',gerr:null}).eq('code',code);
  const used=r.used||[],qs=[],fresh=[];let le='';
  try{
    const bk=await sb.from('question_bank').select('q,pub,ans').eq('disabled',false).limit(500);
    const pool=(bk.data||[]).filter(function(x){return used.indexOf(x.q)<0});
    pool.sort(function(){return Math.random()-0.5});
    pool.slice(0,r.n).forEach(function(x){qs.push({k:x.pub.k,q:x.q,o:x.pub.o,u:x.pub.u,a:x.ans.a})});
  }catch(err){console.error(err)}
  try{
    for(let t=0;t<3&&qs.length<r.n;t++){
      const need=r.n-qs.length,k=Math.ceil(need/7),ex=used.concat(qs.map(x=>x.q)).slice(-60);
      const jobs=[];
      for(let i=0;i<k;i++)jobs.push(chunk(Math.min(Math.ceil(need/k)+2,10),TOP[(i+t*3)%TOP.length],ex));
      const res=await Promise.allSettled(jobs);
      res.forEach(function(x){
        if(x.status==='fulfilled'){x.value.forEach(function(q){if(qs.length<r.n&&!qs.some(function(y){return y.q===q.q})){qs.push(q);fresh.push(q)}})}
        else le=String((x.reason&&x.reason.message)||x.reason).slice(0,120);
      });
    }
  }catch(err){console.error(err);le=String(err.message||err).slice(0,120)}
  if(qs.length<Math.min(r.n,5)){
    await sb.from('rooms').update({state:'lobby',gerr:'تعذّر تجهيز الأسئلة'+(le?' ('+le+')':'، حاول مجدداً.')}).eq('code',code);
    return{statusCode:200};
  }
  if(fresh.length){
    try{await sb.from('question_bank').upsert(fresh.map(function(x){return {q:x.q,pub:{k:x.k,q:x.q,o:x.o,u:x.u},ans:{a:x.a}}}),{onConflict:'q',ignoreDuplicates:true})}catch(err){console.error(err)}
  }
  qs.sort(function(){return Math.random()-0.5});
  await sb.from('room_questions').delete().eq('code',code);
  await sb.from('question_secrets').delete().eq('code',code);
  await sb.from('room_questions').insert(qs.map((x,i)=>({code:code,idx:i,pub:{k:x.k,q:x.q,o:x.o,u:x.u}})));
  await sb.from('question_secrets').insert(qs.map((x,i)=>({code:code,idx:i,ans:{a:x.a}})));
  const {data:pl}=await sb.from('room_players').select('user_id').eq('code',code);
  const sc={};pl.forEach(p=>sc[p.user_id]=0);
  await sb.from('rooms').update({state:'q',qcount:qs.length,qi:0,qstart:Date.now(),scores:sc,last:{},reveal:null,used:used.concat(qs.map(x=>x.q)).slice(-200)}).eq('code',code);
  return{statusCode:200};
};
