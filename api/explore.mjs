import { createHash } from 'node:crypto';
import { command, locked, oauth, store } from '../lib/backend.mjs';
import { credentialsFrom, dateKey, publicSummary } from '../lib/study.mjs';

const base = 'https://open.maimemo.com/open/api/v1/';
function problem(status, message) { return Object.assign(new Error(message), { status }); }

function day(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0,10) !== value) throw problem(400,'日期无效');
  return value;
}
function requestFor(q) {
  const kind = q.get('kind');
  const id = q.get('id') || '';
  const word = (q.get('word') || '').trim();
  const post = (path, body) => [path, body];
  switch (kind) {
    case 'today': return post('study/get_today_items',{limit:1000});
    case 'count': return post('study/query_study_records',{as_count:true});
    case 'records': {
      const body = {limit:1000};
      if (word) {
        if (word.length > 128) throw problem(400,'单词过长');
        body.spellings = [word];
      } else if (q.has('from') || q.has('to')) {
        const start = day(q.get('from')), end = day(q.get('to'));
        if (start > end) throw problem(400,'开始日期晚于结束日期');
        body.next_study_date = {start:start+'T00:00:00+08:00',end:end+'T23:59:59.999+08:00'};
      }
      return post('study/query_study_records',body);
    }
    case 'books': {
      const offset=Number(q.get('offset') || 0);
      if (!Number.isSafeInteger(offset) || offset<0) throw problem(400,'页码无效');
      return ['notepads?limit=20&offset='+offset];
    }
    case 'word':
      if (!word || word.length>128) throw problem(400,'请输入单词');
      return ['vocabulary?'+new URLSearchParams({spelling:word})];
    case 'book': case 'interpretations': case 'phrases': case 'notes':
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw problem(400,'条目 ID 无效');
      return [kind==='book' ? 'notepads/'+id : kind+'?voc_id='+id];
    default: throw problem(400,'未知查询');
  }
}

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
const fields = {
  today:'today_items',records:'records',books:'notepads',notes:'notes',phrases:'phrases',
  interpretations:'interpretations',count:'count',book:'notepad',word:'voc'
};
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
    const [path,body]=requestFor(q);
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
    const value=data[fields[kind]];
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
