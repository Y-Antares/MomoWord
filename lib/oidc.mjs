import { credentialsFrom } from './study.mjs';
const issuer = new URL('https://accounts.maimemo.com/oidc');
const callbackPath = '/oauth/callback';
export function createOAuth(oidc, settings) {
  let configuration;
  function configure() {
    const secret = settings.clientSecret;
    const auth = settings.tokenAuth === 'client_secret_basic' ? oidc.ClientSecretBasic(secret) : oidc.ClientSecretPost(secret);
    configuration ??= oidc.discovery(issuer, settings.clientId, { client_secret: secret }, auth).catch(error => {
      error.stage = 'OIDC_DISCOVERY';
      configuration = undefined;
      throw error;
    });
    return configuration;
  }

  const operations = {
    async start() {
      const config = await configure();
      const state = oidc.randomState();
      const nonce = oidc.randomNonce();
      const verifier = oidc.randomPKCECodeVerifier();
      const params = {
        redirect_uri: settings.publicOrigin + callbackPath,
        response_type: 'code',
        scope: settings.scope.join(' '),
        state, nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
        code_challenge_method: 'S256'
      };
      if (settings.scope.includes('offline_access')) params.prompt = 'consent';
      return { state, nonce, verifier, url: oidc.buildAuthorizationUrl(config, params).href };
    },
    async finish(url, pending) {
      const config = await configure();
      const result = await oidc.authorizationCodeGrant(config, url, {
        expectedState: pending.state, expectedNonce: pending.nonce, pkceCodeVerifier: pending.verifier
      });
      const subject = result.claims()?.sub;
      if (!subject) throw new Error('Missing OIDC subject');
      return credentialsFrom(result, subject);
    },
    async refresh(token) {
      return oidc.refreshTokenGrant(await configure(), token);
    }
  };
  function withStage(method, stage) {
    return async (...args) => {
      try { return await operations[method](...args); }
      catch (error) { error.stage ??= stage; throw error; }
    };
  }
  return {
    start: withStage('start', 'OIDC_START'),
    finish: withStage('finish', 'OIDC_CALLBACK'),
    refresh: withStage('refresh', 'OIDC_REFRESH')
  };
}

