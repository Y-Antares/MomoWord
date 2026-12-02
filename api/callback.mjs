import { command, cookieName, cookie, failure, locked, oauth, origin, page, store, sync } from '../lib/backend.mjs';
export default { async fetch(req) {
  if (req.method !== 'GET') return page('仅支持 GET。',405);
  try {
    const url = new URL('/oauth/callback',origin);
    url.search = new URL(req.url).search;
    const id = (req.headers.get('cookie') || '').split(/;\s*/).find(x => x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    if (!id || !/^[a-f0-9-]{36}$/.test(id)) return page('授权会话已过期，请从管理页重新连接。',400);
    const response = await locked(async () => {
      const raw = await command('GETDEL','maimemo:grant:'+id);
      const pending = raw && JSON.parse(raw);
      if (!pending || pending.state !== url.searchParams.get('state')) return page('授权状态无效，请重新连接。',400);
      const creds = await (await oauth()).finish(url,pending);
      const old = await store.read('credentials');
      if (old && old.subject !== creds.subject) return page('请使用最初绑定的墨墨账号。',403);
      await store.write('credentials',creds);
      await sync();
      return page(creds.refreshToken ? '授权成功，学习记录已同步。已取得刷新令牌。' : '学习记录已同步。本次未取得刷新令牌，到期后需要重新授权。',200,'<a href="/api/summary">查看公开统计</a>');
    });
    response.headers.set('Set-Cookie',cookie('',0));
    return response;
  } catch (e) { return failure(e); }
} };
