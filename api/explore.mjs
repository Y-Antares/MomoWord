import { createHash } from 'node:crypto';
import { command, locked, oauth, store } from '../lib/backend.mjs';
import { credentialsFrom, dateKey, publicSummary } from '../lib/study.mjs';

const base = 'https://open.maimemo.com/open/api/v1/';
function problem(status, message) { return Object.assign(new Error(message), { status }); }

async function refresh(previous) {
  return locked(async () => {
    const latest = await store.read('credentials');
    if (!latest) throw problem(401,'请先在管理页连接账号');
    if (latest.accessToken !== previous.accessToken) return latest;
    if (!latest.refreshToken) throw problem(401,'请在管理页重新授权');
    const grant=await (await oauth()).refresh(latest.refreshToken);
    const next=credentialsFrom(grant, latest.subject, latest.refreshToken);
    await store.write('credentials',next);
    return next;
  });
}
async function readUpstream(path,body,token) {
  const response=await fetch(new URL(path,base),{
    method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body: body ? JSON.stringify(body) : undefined,redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) throw problem(response.status,'墨墨接口请求失败');
  const json=await response.json();
  if (json.success===false) throw problem(502,'墨墨未返回数据');
  return json.data ?? json;
}
export default { async fetch(req) {
  const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
  if(req.method!=='GET') return json({error:'仅支持读取'},405);
  try {
    const q=new URL(req.url).searchParams;
    const kind=q.get('kind');
    if(kind==='overview'){
      const [hist,creds]=await Promise.all([store.read('history',{days:[]}),store.read('credentials')]);
      return json({summary:publicSummary(hist),days:hist.days,offline:Boolean(creds?.refreshToken)});
    }
    if(kind!=='today') return json({error:'Unknown query'},404);
    const path='study/get_today_items', body={limit:1000};
    let creds=await store.read('credentials');
    if(!creds) throw problem(401,'请先在管理页连接账号');
    const date=dateKey(new Date());
    const key='maimemo:explore:'+createHash('sha256').update(JSON.stringify([date,creds.subject,path,body])).digest('hex');
    const cached=await command('GET',key);
    if(cached) return json(JSON.parse(cached));
    // Reserve public lookup capacity while leaving quota for the nightly sync.
    const quota=await command('EVAL',"local n=redis.call('incr',KEYS[1]); if n==1 then redis.call('expire',KEYS[1],60) end; return n",1,'maimemo:explore:quota');
    if(quota>24) throw problem(429,'查询较多，请稍后重试');
    let data;
    try { data=await readUpstream(path,body,creds.accessToken); }
    catch(e){
      if(e.status!==401) throw e;
      creds=await refresh(creds);
      data=await readUpstream(path,body,creds.accessToken);
    }
    const value=data.today_items;
    if(value===undefined) throw problem(502,'墨墨返回的数据格式与预期不同');
    const result={value,studyDate:date,readAt:new Date().toISOString()};
    if(dateKey(new Date())!==date) throw problem(409,'学习日刚刚切换，请刷新');
    await command('SET',key,JSON.stringify(result),'EX',300);
    return json(result);
  } catch(e) {
    const status=[400,401,403,404,409,429].includes(e.status)?e.status:502;
    const message={400:'查询参数无效',401:'请在管理页重新授权',403:'请核对已授权的学习或内容读取权限',404:'未找到条目',409:'数据正在更新，请稍后重试',429:'查询较多，请稍后重试',502:'暂时无法读取数据，请稍后重试'};
    return json({error:message[status]},status);
  }
} };
