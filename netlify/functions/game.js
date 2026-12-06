const {sb,who}=require('./_lib');
const R=(c,b)=>({statusCode:c,body:JSON.stringify({...b,now:Date.now()})});
const CH='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
exports.handler=async e=>{
  try{
    const u=await who(e);if(!u)return R(401,{error:'سجّل الدخول'});
    const b=JSON.parse(e.body||'{}'),uid=u.id,name=String(u.user_metadata?.username||'لاعب').slice(0,14),c=b.code;
    const room=async()=>(await sb.from('rooms').select('*').eq('code',c).maybeSingle()).data;
    const plist=async()=>(await sb.from('room_players').select('*').eq('code',c)).data||[];
    const A=b.action;
    if(A==='ping')return R(200,{});
    if(A==='create'){
      for(let i=0;i<5;i++){
        const k=Array.from({length:5},()=>CH[Math.floor(Math.random()*32)]).join('');
        const {error}=await sb.from('rooms').insert({code:k,host:uid});
        if(!error){await sb.from('room_players').insert({code:k,user_id:uid,name});return R(200,{code:k})}
      }
      return R(500,{error:'تعذّر إنشاء الغرفة'});
    }
    const r=await room();if(!r)return R(404,{error:'الغرفة غير موجودة'});
    const pl=await plist(),me=pl.find(p=>p.user_id===uid);
    if(A==='join'){
      if(!me){if(r.state!=='lobby')return R(400,{error:'بدأت المباراة'});if(pl.length>=8)return R(400,{error:'الغرفة ممتلئة'});
        await sb.from('room_players').insert({code:c,user_id:uid,name})}
      return R(200,{});
    }
    if(!me)return R(403,{error:'لست في الغرفة'});
    const host=r.host===uid;
    if(A==='leave'){await sb.from('room_players').delete().eq('code',c).eq('user_id',uid);return R(200,{})}
    if(A==='settings'&&host&&r.state==='lobby'){
      const up={};
      if(['solo','team'].includes(b.mode))up.mode=b.mode;
      if([5,10,15,20,30].includes(b.n))up.n=b.n;
      if([10,15,20,30,60].includes(b.t))up.t=b.t;
      await sb.from('rooms').update(up).eq('code',c);return R(200,{});
    }
    if(A==='team'&&host&&r.state==='lobby'){await sb.from('rooms').update({teams:b.teams||{}}).eq('code',c);return R(200,{})}
    if(A==='again'&&host&&r.state==='end'){
      for(const t of ['room_questions','question_secrets','answers','answered'])await sb.from(t).delete().eq('code',c);
      await sb.from('rooms').update({state:'lobby',qi:0,qcount:0,scores:{},last:{},reveal:null}).eq('code',c);return R(200,{});
    }
    if(A==='answer'){
      const now=Date.now();
      if(r.state!=='q'||b.qi!==r.qi||now>r.qstart+r.t*1000+1500)return R(400,{error:'انتهى الوقت'});
      const {data:q}=await sb.from('room_questions').select('pub').eq('code',c).eq('idx',r.qi).single();
      const k=q.pub.k,v=b.v;
      const ok=k==='mc'?Number.isInteger(v)&&v>=0&&v<4:k==='tf'?typeof v==='boolean':typeof v==='number'&&isFinite(v);
      if(!ok)return R(400,{error:'إجابة غير صالحة'});
      const {error}=await sb.from('answers').insert({code:c,qi:r.qi,user_id:uid,v,at:now});
      if(error)return R(409,{error:'تم الإرسال مسبقاً'});
      await sb.from('answered').insert({code:c,qi:r.qi,user_id:uid});return R(200,{});
    }
    if(A==='tick'){
      const now=Date.now();
      if(r.state==='q'){
        const {count}=await sb.from('answered').select('*',{count:'exact',head:true}).eq('code',c).eq('qi',r.qi);
        if(now<r.qstart+r.t*1000&&count<pl.length)return R(200,{});
        const [pq,sq,an]=await Promise.all([sb.from('room_questions').select('pub').eq('code',c).eq('idx',r.qi).single(),
          sb.from('question_secrets').select('ans').eq('code',c).eq('idx',r.qi).single(),sb.from('answers').select('*').eq('code',c).eq('qi',r.qi)]);
        const k=pq.data.pub.k,ans=sq.data.ans.a,sc={...r.scores},last={};
        pl.forEach(p=>{
          const a=(an.data||[]).find(x=>x.user_id===p.user_id);let x=0;
          if(a){
            if(k==='num')x=Math.round(100*Math.max(0,1-Math.abs(a.v-ans)/Math.max(1,Math.abs(ans)*.5)));
            else if(a.v===ans)x=100+Math.round(50*Math.max(0,1-(a.at-r.qstart)/(r.t*1000)));
          }
          last[p.user_id]=x;sc[p.user_id]=(sc[p.user_id]||0)+x;
        });
        await sb.from('rooms').update({state:'reveal',scores:sc,last,reveal:{a:ans},rstart:now}).eq('code',c).eq('state','q').eq('qi',r.qi);
      }else if(r.state==='reveal'&&now>=r.rstart+5000){
        const up=r.qi+1>=r.qcount?{state:'end'}:{state:'q',qi:r.qi+1,qstart:now,last:{},reveal:null};
        await sb.from('rooms').update(up).eq('code',c).eq('state','reveal').eq('qi',r.qi);
      }
      return R(200,{});
    }
    return R(400,{error:'طلب غير معروف'});
  }catch(err){console.error(err);return R(500,{error:'خطأ في الخادم'})}
};
