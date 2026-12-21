// 生成 README 截图与演示 GIF（全部为脱敏演示数据，不连接真实服务端与托管机）。
//
// 用法：
//   npm run build && npx vite preview --port 4173 --strictPort &
//   PLAYWRIGHT_MODULE=/usr/lib/node_modules/playwright/index.mjs \
//   CHROME_PATH=/usr/bin/google-chrome node scripts/capture-readme-media.mjs [scene...]
//
// 依赖：Playwright（全局或本地安装均可，经 PLAYWRIGHT_MODULE 指定）、ffmpeg。
// 原理：在页面注入假 WebSocket 与 /api 路由，按脚本推送 host_state / sms / alert / media 事件；
// 语音通话在页面内建立一条 WebRTC 回环连接，使前端真实走到「双向语音已接通」状态。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/screenshots');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4173';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'phonelink-media-'));
const VIEWPORT = { width: 390, height: 844 };
const GIF_WIDTH = 360;
const HOST_ID = 'demo-host';
const NOW = Date.now();

function profile(id, label, phoneNumber, iccid, subscriptionId, slot, active, extra = {}) {
  return {
    id,
    hostId: HOST_ID,
    label,
    phoneNumber,
    boundNumber: phoneNumber,
    detectedNumber: phoneNumber,
    phoneNumberSource: 'config',
    iccid,
    slot,
    subscriptionId,
    active,
    displayName: label,
    carrierName: active ? 'Demo Carrier' : '无服务',
    phoneAccountReady: active,
    phoneAccountId: active ? String(subscriptionId) : null,
    cellularState: active ? 'in_service' : 'inactive',
    cellularNetworkType: active ? 'LTE' : 'UNKNOWN',
    signalLevel: active ? 3 : null,
    signalDbm: active ? -94 : null,
    iwlanRegistered: false,
    imsRegistered: active,
    imsRegistrationTech: active ? 'lte' : 'none',
    wifiCallingEnabled: null,
    wifiCallingRegistered: false,
    switchTarget: iccid,
    source: 'config',
    ...extra,
  };
}

const PROFILES = [
  profile('sim1', '主号', '+8613800138000', '89860000000000000001', 1, 0, true, {
    cellularNetworkType: 'NR',
    signalLevel: 4,
    signalDbm: -81,
    switchTarget: '',
  }),
  profile('uk1', 'UK eSIM 1', '+447700900123', '89440000000000000101', 2, 1, true, {
    iwlanRegistered: true,
    imsRegistrationTech: 'iwlan',
    wifiCallingEnabled: true,
    wifiCallingRegistered: true,
  }),
  profile('uk2', 'UK eSIM 2', '+447700900456', '89440000000000000102', 3, 1, false),
  profile('ph1', 'PH eSIM 1', '+639170001234', '89630000000000000201', 4, 1, false),
];

const IDLE_CALL = { state: 'idle', phase: 'idle', precise: true, foreground: 'idle', background: 'idle', ringing: 'idle', number: '', at: NOW, subscriptionId: null };

function buildHost(profiles, call = IDLE_CALL) {
  return {
    id: HOST_ID,
    name: 'Android Host 01',
    connected: true,
    at: Date.now(),
    error: null,
    callRecordId: null,
    call,
    subscriptions: profiles.map(p => ({
      id: p.subscriptionId,
      slot: p.active ? p.slot : -1,
      label: p.label,
      active: p.active,
      iccid: p.iccid,
      phoneNumber: p.phoneNumber,
      phoneNumberSource: p.phoneNumberSource,
      phoneAccountId: p.phoneAccountId,
      cellularState: p.cellularState,
      cellularNetworkType: p.cellularNetworkType,
      signalLevel: p.signalLevel,
      signalDbm: p.signalDbm,
      iwlanRegistered: p.iwlanRegistered,
      imsRegistered: p.imsRegistered,
      imsRegistrationTech: p.imsRegistrationTech,
      wifiCallingEnabled: p.wifiCallingEnabled,
      wifiCallingRegistered: p.wifiCallingRegistered,
    })),
    profiles,
    battery: { level: 82, charging: true, full: false, plugged: true, pluggedType: 'ac', temperatureC: 26.4 },
    switchCapability: { method: 'stk_ui', available: true, locked: false, reason: '支持受保护 STK 界面切卡' },
    webrtc: { phase: 'connected', ice: 'completed', rtpPackets: 0, decodedFrames: 0 },
  };
}

function sms(id, number, body, minutesAgo, type, profileId) {
  const p = PROFILES.find(x => x.id === profileId);
  return {
    id,
    number,
    body,
    date: NOW - minutesAgo * 60 * 1000,
    type,
    subscriptionId: p.subscriptionId,
    localNumber: p.phoneNumber,
    localIccid: p.iccid,
    localLabel: p.label,
    localProfileId: p.id,
  };
}

const SMS = [
  sms(108, 'CloudAuth', 'Your verification code is 482916. Valid for 10 minutes. Do not share this code with anyone.', 2, 1, 'uk1'),
  sms(107, '95588', '【示例银行】您尾号 0000 的储蓄卡于 08:30 快捷支付人民币 38.00 元，当前余额 12,480.00 元。', 18, 1, 'sim1'),
  sms(106, '+447700900999', 'Hi! Are you free for a quick call later today?', 52, 1, 'uk1'),
  sms(105, '+447700900999', 'Sure, call me on this number around 3 PM.', 55, 2, 'uk1'),
  sms(104, '+447700900999', 'Hey, just checking if your UK line is reachable.', 60, 1, 'uk1'),
  sms(103, '10001', '【中国电信】尊敬的客户，您本月套餐内通用流量剩余 28.6GB，语音剩余 240 分钟。', 240, 1, 'sim1'),
  sms(102, 'GitHub', '739104 is your GitHub authentication code.', 540, 1, 'uk1'),
];

function call(id, number, direction, minutesAgo, durationSec, profileId, answered = true) {
  const p = PROFILES.find(x => x.id === profileId);
  const startedAt = NOW - minutesAgo * 60 * 1000;
  return {
    id,
    hostId: HOST_ID,
    number,
    direction,
    startedAt,
    activeAt: answered ? startedAt + 4000 : null,
    endedAt: startedAt + 4000 + durationSec * 1000,
    phase: 'disconnected',
    disconnectCause: answered ? 2 : 1,
    preciseDisconnectCause: 16,
    imsCode: null,
    subscriptionId: p.subscriptionId,
    localNumber: p.phoneNumber,
    localLabel: p.label,
    localProfileId: p.id,
  };
}

const CALLS = [
  call(14, '+447700900999', 'incoming', 12, 184, 'uk1'),
  call(13, '+639170009876', 'incoming', 95, 0, 'ph1', false),
  call(12, '10000', 'outgoing', 180, 95, 'sim1'),
  call(11, '+447700900888', 'outgoing', 1500, 312, 'uk1'),
];

// ---------------------------------------------------------------------------
// 页面内注入：假 WebSocket、原生桥接、WebRTC 回环应答方
// ---------------------------------------------------------------------------
function pageInit({ theme }) {
  localStorage.setItem('phonelink:theme:v1', theme);
  let speaker = false;
  window.PhoneLinkNative = {
    isNative: () => true,
    getVersionName: () => '2.3',
    getOrigin: () => 'https://phonelink.example.com',
    getUsername: () => 'demo',
    isKeepAliveEnabled: () => true,
    isKeepAliveConnected: () => true,
    getKeepAliveStatus: () => '保活已连接 · 在线线路 1/1',
    setKeepAliveEnabled: () => {},
    openSettings: () => {},
    logout: () => {},
    setTheme: () => {},
    isSpeakerphoneOn: () => speaker,
    setSpeakerphoneOn: on => {
      speaker = Boolean(on);
      return true;
    },
    setCallAudioActive: () => {},
  };

  const sockets = [];
  const handlers = { onSend: null };
  window.__mock = {
    sockets,
    handlers,
    emit(msg) {
      for (const ws of sockets) ws.__deliver(msg);
    },
  };

  let remotePeer = null;
  async function handleMedia(ws, msg) {
    if (msg.op === 'start') {
      remotePeer?.close();
      const peer = new RTCPeerConnection();
      remotePeer = peer;
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const dest = ctx.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      for (const track of dest.stream.getTracks()) peer.addTrack(track, dest.stream);
      peer.onicecandidate = e => {
        if (e.candidate) ws.__deliver({ t: 'media', hostId: msg.hostId, event: 'candidate', candidate: e.candidate.toJSON() });
      };
      await peer.setRemoteDescription({ type: 'offer', sdp: msg.sdp });
      await peer.setLocalDescription(await peer.createAnswer());
      ws.__deliver({ t: 'media', hostId: msg.hostId, event: 'answer', sdp: peer.localDescription.sdp });
      ws.__deliver({ t: 'media', hostId: msg.hostId, event: 'state', media: { active: true, ready: true, phase: 'ready' } });
    } else if (msg.op === 'candidate' && remotePeer) {
      await remotePeer.addIceCandidate(msg.candidate).catch(() => {});
    } else if (msg.op === 'stop') {
      remotePeer?.close();
      remotePeer = null;
      ws.__deliver({ t: 'media', hostId: msg.hostId, event: 'state', media: { active: false, ready: false, phase: 'idle' } });
    }
  }

  class FakeWebSocket extends EventTarget {
    static CONNECTING = 0;
    static OPEN = 1;
    static CLOSING = 2;
    static CLOSED = 3;
    constructor(url) {
      super();
      this.url = url;
      this.readyState = 0;
      this.onopen = this.onmessage = this.onclose = this.onerror = null;
      sockets.push(this);
      setTimeout(async () => {
        const hosts = await window.__mockHosts();
        this.readyState = 1;
        this.onopen?.(new Event('open'));
        this.__deliver({ t: 'ready', hosts, media: {}, iceServers: [] });
      }, 30);
    }
    __deliver(msg) {
      if (this.readyState !== 1) return;
      const event = new MessageEvent('message', { data: JSON.stringify(msg) });
      this.onmessage?.(event);
      this.dispatchEvent(event);
    }
    send(raw) {
      const msg = JSON.parse(raw);
      if (msg.t === 'media') {
        void handleMedia(this, msg);
        return;
      }
      handlers.onSend?.(msg);
    }
    close() {
      this.readyState = 3;
    }
  }
  window.WebSocket = FakeWebSocket;
}

async function newPage(browser, { theme = 'light', hosts, video = false } = {}) {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    permissions: ['microphone', 'clipboard-read', 'clipboard-write'],
    ...(video ? { recordVideo: { dir: TMP, size: VIEWPORT } } : {}),
  });
  await context.addInitScript(pageInit, { theme });
  await context.exposeFunction('__mockHosts', () => hosts.current);
  await context.route('**/api/**', route => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p === '/api/auth/me') return route.fulfill({ json: { ok: true, authenticated: true, username: 'demo', authMode: 'session' } });
    if (p === '/api/hosts') return route.fulfill({ json: { ok: true, hosts: hosts.current } });
    if (p === `/api/hosts/${HOST_ID}/profiles`) return route.fulfill({ json: { ok: true, profiles: hosts.current[0].profiles } });
    if (p === `/api/hosts/${HOST_ID}/sms`) {
      const number = url.searchParams.get('number');
      const list = number ? hosts.sms.filter(m => m.number === number) : hosts.sms;
      return route.fulfill({ json: { ok: true, messages: list, nextId: null } });
    }
    if (p.startsWith(`/api/hosts/${HOST_ID}/sms/`)) {
      const id = Number(p.split('/').pop());
      return route.fulfill({ json: { ok: true, message: hosts.sms.find(m => m.id === id) } });
    }
    if (p === `/api/hosts/${HOST_ID}/calls`) return route.fulfill({ json: { ok: true, calls: CALLS } });
    if (p.endsWith('/switch') && hosts.onSwitch) return hosts.onSwitch(route, p);
    if (p === '/api/client/apk/info') {
      return route.fulfill({ json: { ok: true, available: true, versionName: '2.3', versionCode: 11, filename: 'phonelink-client-v2.3.apk', sizeBytes: 4200000 } });
    }
    if (p === '/api/config/ice') return route.fulfill({ json: { ok: true, iceServers: [] } });
    return route.fulfill({ json: { ok: true } });
  });
  const page = await context.newPage();
  page.on('pageerror', err => console.error(`[pageerror] ${err.message}`));
  return { context, page };
}

function mockState() {
  return { current: [buildHost(PROFILES)], sms: [...SMS], onSwitch: null };
}

const emit = (page, msg) => page.evaluate(m => window.__mock.emit(m), msg);
const pushHost = (page, host) => emit(page, { t: 'host_state', hostId: HOST_ID, host });
const wait = ms => new Promise(r => setTimeout(r, ms));

async function tapKeys(page, text) {
  for (const ch of text) {
    await page.locator(`.dialpad__key[aria-label="${ch}"]`).click();
    await wait(140);
  }
}

async function finishVideo(context, page, name, { speed = 1, trimStart = 0.4 } = {}) {
  const video = page.video();
  await context.close();
  const webm = await video.path();
  const gif = path.join(OUT_DIR, `${name}.gif`);
  const pts = speed === 1 ? '' : `setpts=PTS/${speed},`;
  const filter = `${pts}fps=12,scale=${GIF_WIDTH}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(trimStart), '-i', webm, '-vf', filter, '-loop', '0', gif]);
  console.log(`Saved ${path.relative(ROOT, gif)} (${(fs.statSync(gif).size / 1024).toFixed(0)} KB)`);
}

// ---------------------------------------------------------------------------
// 场景
// ---------------------------------------------------------------------------
const scenes = {
  async screenshots(browser) {
    for (const theme of ['light', 'dark']) {
      const hosts = mockState();
      const { context, page } = await newPage(browser, { theme, hosts });
      const suffix = theme === 'dark' ? '-dark' : '';
      await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
      await page.locator('#dial-number').fill('+447700900999');
      await wait(400);
      await page.screenshot({ path: path.join(OUT_DIR, `dialer${suffix}.png`) });
      await page.goto(`${BASE}/sms`, { waitUntil: 'networkidle' });
      await wait(500);
      await page.screenshot({ path: path.join(OUT_DIR, `sms-list${suffix}.png`) });
      await page.goto(`${BASE}/sms?thread=${encodeURIComponent('+447700900999')}`, { waitUntil: 'networkidle' });
      await wait(500);
      await page.screenshot({ path: path.join(OUT_DIR, `sms-thread${suffix}.png`) });
      await page.goto(`${BASE}/calls`, { waitUntil: 'networkidle' });
      await wait(500);
      await page.screenshot({ path: path.join(OUT_DIR, `calls${suffix}.png`) });
      await page.goto(`${BASE}/status`, { waitUntil: 'networkidle' });
      await wait(500);
      await page.screenshot({ path: path.join(OUT_DIR, `settings${suffix}.png`) });
      await context.close();
      console.log(`Saved ${theme} screenshots`);
    }
  },

  async call(browser) {
    const hosts = mockState();
    const { context, page } = await newPage(browser, { hosts, video: true });
    const uk1 = PROFILES.find(p => p.id === 'uk1');
    const caller = '+447700900999';
    const setCall = c => {
      hosts.current = [buildHost(PROFILES, { ...IDLE_CALL, at: Date.now(), ...c })];
      return pushHost(page, hosts.current[0]);
    };
    await page.exposeFunction('__onSend', async msg => {
      if (msg.t !== 'request') return;
      await emit(page, { t: 'result', id: msg.id, hostId: HOST_ID, ok: true, data: { accepted: true } });
      if (msg.op === 'answer') {
        await wait(400);
        await setCall({ state: 'offhook', phase: 'active', foreground: 'active', number: caller, subscriptionId: uk1.subscriptionId });
      } else if (msg.op === 'hangup') {
        await setCall({ state: 'idle', phase: 'disconnected', foreground: 'disconnected', number: caller });
        await wait(600);
        await setCall({});
      }
    });
    await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
    await page.evaluate(() => (window.__mock.handlers.onSend = m => window.__onSend(m)));
    await wait(1200);

    await setCall({ state: 'ringing', phase: 'incoming', ringing: 'incoming', number: caller, subscriptionId: uk1.subscriptionId });
    await emit(page, { t: 'alert', hostId: HOST_ID, kind: 'incoming_call', title: `来电 · ${uk1.label}`, body: caller, at: Date.now(), number: caller });
    await wait(2200);
    await page.locator('.call-stage button', { hasText: '接听' }).click();
    await page.locator('.call-stage', { hasText: '双向语音已接通' }).waitFor({ timeout: 15000 });
    await page.locator('.alert-banner .icon-btn').first().click().catch(() => {});
    await wait(2200);
    await page.locator('.call-stage button', { hasText: '免提' }).click();
    await wait(1600);
    await page.locator('.call-stage button', { hasText: '静音' }).click();
    await wait(1400);
    await page.locator('.call-stage button', { hasText: '取消静音' }).click();
    await wait(1200);
    await page.locator('.call-stage button', { hasText: '挂断' }).click();
    await wait(1800);
    await finishVideo(context, page, 'demo-call');
  },

  async sms(browser) {
    const hosts = mockState();
    const { context, page } = await newPage(browser, { hosts, video: true });
    await page.exposeFunction('__onSend', async msg => {
      if (msg.t !== 'request' || msg.op !== 'send') return;
      await emit(page, { t: 'result', id: msg.id, hostId: HOST_ID, ok: true, data: { accepted: true, parts: 1 } });
      const sent = { ...sms(110, msg.args.number, msg.args.body, 0, 2, 'uk1'), date: Date.now() };
      hosts.sms = [sent, ...hosts.sms];
      await wait(300);
      await emit(page, { t: 'sms', hostId: HOST_ID, message: sent });
      await emit(page, { t: 'sms_status', hostId: HOST_ID, receipt: { id: msg.id, part: 0, parts: 1, resultCode: -1, phase: 'sent' } });
    });
    await page.goto(`${BASE}/sms`, { waitUntil: 'networkidle' });
    await page.evaluate(() => (window.__mock.handlers.onSend = m => window.__onSend(m)));
    await wait(1500);

    const incoming = { ...sms(109, 'Steam', '【Steam】您的登录验证码为 615273，10 分钟内有效，请勿泄露。', 0, 1, 'uk1'), date: Date.now() };
    hosts.sms = [incoming, ...hosts.sms];
    await emit(page, { t: 'sms', hostId: HOST_ID, message: incoming });
    await emit(page, { t: 'alert', hostId: HOST_ID, kind: 'sms', title: `短信 · ${incoming.number}`, body: incoming.body, at: Date.now(), smsId: incoming.id, number: incoming.number });
    await wait(2000);
    await page.locator('.alert-banner .icon-btn').first().click().catch(() => {});
    await wait(500);
    const otp = page.locator('button', { hasText: '615273' }).first();
    await otp.click();
    await wait(1800);

    await page.getByText('+447700900999').first().click();
    await wait(1500);
    const input = page.locator('.chat-composer__input');
    await input.click();
    await input.pressSequentially('OK, talk at 3 PM 👍', { delay: 70 });
    await wait(500);
    const send = page.locator('.chat-composer button', { hasText: /发送|确认/ });
    await send.click();
    await wait(500);
    if (await page.locator('.chat-composer button', { hasText: '确认' }).count()) {
      await page.locator('.chat-composer button', { hasText: '确认' }).click();
    }
    await wait(2000);
    await page.goBack();
    await wait(1500);
    await finishVideo(context, page, 'demo-sms');
  },

  async esim(browser) {
    const hosts = mockState();
    const { context, page } = await newPage(browser, { hosts, video: true });
    hosts.onSwitch = async route => {
      await wait(16000);
      const next = PROFILES.map(p => {
        if (p.id === 'uk2') return profile('uk2', p.label, p.phoneNumber, p.iccid, p.subscriptionId, 1, true, { signalLevel: 4, signalDbm: -86 });
        if (p.slot === 1) return profile(p.id, p.label, p.phoneNumber, p.iccid, p.subscriptionId, 1, false);
        return p;
      });
      hosts.current = [buildHost(next)];
      await pushHost(page, hosts.current[0]);
      return route.fulfill({
        json: { ok: true, switched: true, alreadyActive: false, matched: true, activated: true, serviceReady: true, registrationState: 'ready', registrationTimedOut: false, profile: next.find(p => p.id === 'uk2') },
      });
    };
    await page.goto(`${BASE}/status`, { waitUntil: 'networkidle' });
    await wait(600);
    const row = page.locator('.feed-row', { hasText: 'UK eSIM 2' });
    await row.scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 160));
    await wait(1200);
    const btn = row.getByRole('button', { name: /切换/ });
    await btn.click();
    await wait(1100);
    await row.getByRole('button', { name: /确认切换/ }).click();
    await page.getByText('订阅激活且蜂窝/IMS 注册就绪').waitFor({ timeout: 30000 });
    await wait(3000);
    await finishVideo(context, page, 'demo-esim-switch', { speed: 2 });
  },
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
});
try {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const selected = process.argv.slice(2);
  for (const name of selected.length ? selected : Object.keys(scenes)) {
    if (!scenes[name]) throw new Error(`未知场景：${name}`);
    console.log(`== ${name}`);
    await scenes[name](browser);
  }
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
