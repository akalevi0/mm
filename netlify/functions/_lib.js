const {createClient}=require('@supabase/supabase-js');
const sb=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
async function who(e){const t=(e.headers.authorization||'').replace('Bearer ','');const {data}=await sb.auth.getUser(t);return data&&data.user}
module.exports={sb,who};
