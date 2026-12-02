import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { createOAuth } from './oidc.mjs';
import { makeSynchronizer } from './study.mjs';

export const origin = 'https://word.yantares.cn';
export const cookieName = '__Host-maimemo';
const prefix = 'maimemo:';
export async function command(...args) {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Redis configuration missing');
  const response = await fetch(url, { method: 'POST', redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(args), signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error('Redis unavailable');
  const data = await response.json();
  if (data.error) throw new Error('Redis command failed');
  return data.result;
}
export const store = {
  async read(key, fallback = null) {
    const raw = await command('GET', prefix + key);
    return raw === null ? fallback : JSON.parse(raw);
  },
  async write(key, value) { await command('SET', prefix + key, JSON.stringify(value)); }
};
export async function locked(job) {
  const id = randomUUID();
  const key = prefix + 'lock';
  if (!await command('SET', key, id, 'NX', 'EX', 120)) throw new Error('Sync in progress');
  try { return await job(); }
  finally { await command('EVAL', "if redis.call('get',KEYS[1]) == ARGV[1] then return redis.call('del',KEYS[1]) end return 0", 1, key, id); }
}
export async function oauth() {
  const { MAIMEMO_CLIENT_ID: clientId, MAIMEMO_CLIENT_SECRET: clientSecret } = process.env;
  if (!clientId || !clientSecret) throw new Error('OIDC configuration missing');
  return createOAuth(await import('openid-client'), { clientId, clientSecret, publicOrigin: origin,
    scope: (process.env.MAIMEMO_SCOPE || 'openid profile open.memo.study').trim().split(/\s+/),
    tokenAuth: process.env.MAIMEMO_TOKEN_AUTH || 'client_secret_post' });
}
export const sync = makeSynchronizer(store, async token => (await oauth()).refresh(token));
export function matches(input, secret) {
  if (!secret || secret.length < 32 || typeof input !== 'string') return false;
  const hash = s => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(input), hash(secret));
}
export function page(message, status = 200, inner = '') {
  return new Response('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>墨墨学习记录</title><main><h1>墨墨学习记录</h1><p>'+message+'</p>'+inner+'</main></html>', {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" }
  });
}
export function failure(e) {
  if (e.message === 'Reauthorization required') return page('请回到管理页重新授权。', 401);
  if (e.message === 'Sync in progress') return page('正在同步，请稍后重试。', 409);
  const hint = e.status === 403 ? '请核对学习数据权限，并在墨墨 App 开启自动同步。' : '请检查 Vercel 环境变量、Redis 连接和墨墨应用配置。';
  return page(hint, 502);
}
export function cookie(value, seconds) {
  return cookieName+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds;
}
