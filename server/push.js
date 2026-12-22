import webpush from 'web-push';

const META_HOST = '__push__';
const META_KEY = 'vapid';
const VAPID_SUBJECT = 'https://github.com/mafanding/phonelink';
const MAX_SUBSCRIPTIONS = 64;

function validateSubscription(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('无效推送订阅');
  if (Object.keys(raw).some(key => !['endpoint', 'expirationTime', 'keys'].includes(key))) {
    throw new Error('推送订阅包含未知字段');
  }
  const endpoint = raw.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 2048 || !/^https:\/\/[^\s]+$/.test(endpoint)) {
    throw new Error('无效推送订阅地址');
  }
  const keys = raw.keys;
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) throw new Error('无效推送订阅密钥');
  if (Object.keys(keys).some(key => !['p256dh', 'auth'].includes(key))) throw new Error('推送订阅密钥包含未知字段');
  if (typeof keys.p256dh !== 'string' || !/^[A-Za-z0-9_-]{20,300}$/.test(keys.p256dh)) {
    throw new Error('无效 p256dh 密钥');
  }
  if (typeof keys.auth !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(keys.auth)) {
    throw new Error('无效 auth 密钥');
  }
  return { endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

export function createPushManager(store) {
  let vapid = null;

  function ensureKeys() {
    if (vapid) return vapid;
    const stored = store.getMeta(META_HOST, META_KEY);
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        if (typeof parsed.publicKey === 'string' && typeof parsed.privateKey === 'string') {
          vapid = parsed;
          return vapid;
        }
      } catch {}
    }
    vapid = webpush.generateVAPIDKeys();
    store.setMeta(META_HOST, META_KEY, JSON.stringify(vapid));
    return vapid;
  }

  return {
    publicKey() {
      return ensureKeys().publicKey;
    },

    subscribe(raw) {
      const sub = validateSubscription(raw);
      const existing = store.listPushSubscriptions();
      if (existing.length >= MAX_SUBSCRIPTIONS && !existing.some(item => item.endpoint === sub.endpoint)) {
        throw new Error('推送订阅数量已达上限');
      }
      store.upsertPushSubscription(sub.endpoint, sub.p256dh, sub.auth);
      return { endpoint: sub.endpoint };
    },

    unsubscribe(endpoint) {
      if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) throw new Error('无效推送订阅地址');
      store.deletePushSubscription(endpoint);
    },

    async send(payload) {
      const subs = store.listPushSubscriptions();
      if (subs.length === 0) return;
      const keys = ensureKeys();
      const body = JSON.stringify(payload);
      if (Buffer.byteLength(body, 'utf8') > 3800) return;
      await Promise.allSettled(
        subs.map(async sub => {
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              body,
              {
                vapidDetails: { subject: VAPID_SUBJECT, publicKey: keys.publicKey, privateKey: keys.privateKey },
                TTL: 300,
                urgency: 'high',
              }
            );
          } catch (error) {
            const status = error?.statusCode;
            if (status === 404 || status === 410) {
              store.deletePushSubscription(sub.endpoint);
              return;
            }
            console.warn(`[push] send failed${status ? ` (${status})` : ''}: ${error?.message || error}`);
          }
        })
      );
    },
  };
}
