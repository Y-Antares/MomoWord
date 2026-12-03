import { randomUUID } from 'node:crypto';
import { command, cookie, failure, locked, matches, oauth, origin, page, sync } from '../lib/backend.mjs';
export default { async fetch(req) {
  if (req.method === 'GET') {
    const response = page('输入你在 Vercel 设置的 ADMIN_KEY。', 200,
    '<form method="post" action="/admin"><label>管理密钥 <input type="password" name="key" required></label> <button name="action" value="authorize">连接墨墨账号</button> <button name="action" value="sync">立即同步</button></form>');
    response.headers.set('Referrer-Policy', 'same-origin');
    return response;
  }
  if (req.method !== 'POST') return page('仅支持 GET 和 POST。', 405);
  try {
    if (req.headers.get('origin') !== origin) return page('请从本站管理页操作。', 403);
    const form = await req.formData();
    if (!matches(form.get('key'), process.env.ADMIN_KEY, 1)) return page('管理密钥错误。', 403);
    if (form.get('action') === 'sync') return page(await locked(sync) ? '学习记录已同步。' : '请先连接墨墨账号。');
    if (form.get('action') !== 'authorize') return page('操作无效。', 400);
    const { url, ...grant } = await (await oauth()).start();
    const id = randomUUID();
    await command('SET','maimemo:grant:'+id,JSON.stringify(grant),'EX',600);
    return new Response(null,{status:303,headers:{Location:url,'Set-Cookie':cookie(id,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
  } catch (e) { return failure(e); }
} };
