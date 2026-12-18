import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../server/config.js';

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'phonelink-cfg-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const VALID_YAML = `
version: 1
server:
  host: 127.0.0.1
  port: 8080
admin:
  username: admin
  password: ""
auth:
  apiToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
telephony:
  stateDbPath: .data/test.db
  requestTimeoutMs: 10000
  maxAudioSeconds: 1800
  offlineNoticeDelayMs: 5000
  iceServers:
    - urls: ["stun:stun.cloudflare.com:3478"]
hosts:
  - id: demo
    name: Demo Phone
    token: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
`;

test('loadConfig loads valid YAML with empty admin.password and resolves relative stateDbPath', () => {
  withTempDir(dir => {
    writeFileSync(join(dir, 'config.yaml'), VALID_YAML);
    const cfg = loadConfig('config.yaml', dir);
    assert.equal(cfg.server.port, 8080);
    assert.equal(cfg.admin.username, 'admin');
    assert.equal(cfg.admin.configured, false);
    assert.equal(cfg.admin.passwordHash, null);
    assert.equal(cfg.telephony.stateDbPath, join(dir, '.data/test.db'));
    assert.equal(cfg.hosts.length, 1);
    assert.equal(cfg.hosts[0].id, 'demo');
  });
});

test('loadConfig rejects unknown keys without modifying original file', () => {
  withTempDir(dir => {
    const file = join(dir, 'config.yaml');
    const content = VALID_YAML + '\nextraKey: 1\n';
    writeFileSync(file, content);
    assert.throws(() => loadConfig('config.yaml', dir), /未知字段/);
    assert.equal(readFileSync(file, 'utf8'), content);
  });
});

test('loadConfig rejects YAML aliases', () => {
  withTempDir(dir => {
    const withAlias = `
version: 1
server: &srv
  host: 127.0.0.1
  port: 8080
admin:
  username: admin
  password: ""
auth:
  apiToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
telephony:
  stateDbPath: .data/test.db
  iceServers: []
hosts:
  - id: demo
    name: Demo
    token: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
`;
    writeFileSync(join(dir, 'config.yaml'), withAlias);
    assert.throws(() => loadConfig('config.yaml', dir), /anchor|alias/i);
  });
});

test('loadConfig rejects duplicate host ids or duplicate host tokens', () => {
  withTempDir(dir => {
    const dupToken =
      VALID_YAML +
      `
  - id: line-2
    name: Phone 2
    token: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
`;
    writeFileSync(join(dir, 'config.yaml'), dupToken);
    assert.throws(() => loadConfig('config.yaml', dir), /重复/);
  });
});
