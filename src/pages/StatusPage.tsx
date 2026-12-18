import { useState } from 'react';
import { Edit2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useClient } from '../lib/client';
import type { NumberProfile, SwitchProfileResult } from '../lib/types';
import { formatSwitchResultFeedback, ProfileStatusBadges } from '../components/ProfilePicker';

interface ProfileFormState {
  id: string;
  label: string;
  phoneNumber: string;
  iccid: string;
  slot: string;
  switchTarget: string;
  editingExisting: boolean;
}

const EMPTY_FORM: ProfileFormState = {
  id: '',
  label: '',
  phoneNumber: '',
  iccid: '',
  slot: '',
  switchTarget: '',
  editingExisting: false,
};

export function StatusPage() {
  const { hosts, activeHost, activeHostId, wsStatus, alerts, apiFetch } = useClient();
  const [form, setForm] = useState<ProfileFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [switchingId, setSwitchingId] = useState('');
  const [confirmSwitchId, setConfirmSwitchId] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'danger' | 'neutral'; text: string } | null>(null);

  const profiles = activeHost?.profiles ?? [];

  const openEdit = (p: NumberProfile) => {
    setFeedback(null);
    setForm({
      id: p.id,
      label: p.label,
      phoneNumber: p.boundNumber || p.phoneNumber,
      iccid: p.iccid,
      slot: p.slot != null ? String(p.slot) : '',
      switchTarget: p.switchTarget,
      editingExisting: true,
    });
  };

  const openNew = () => {
    setFeedback(null);
    setForm({ ...EMPTY_FORM });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !activeHostId || saving) return;
    const cleanId = form.id.trim().toLowerCase();
    if (!cleanId) {
      setFeedback({ tone: 'warn', text: '请填写稳定的配置 ID（例如 work / travel）' });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/hosts/${encodeURIComponent(activeHostId)}/profiles/${encodeURIComponent(cleanId)}`, {
        method: 'PUT',
        body: JSON.stringify({
          label: form.label.trim(),
          phoneNumber: form.phoneNumber.trim(),
          iccid: form.iccid.trim(),
          slot: form.slot === '' ? null : Number(form.slot),
          switchTarget: form.switchTarget.trim(),
        }),
      });
      setForm(null);
      setFeedback({ tone: 'ok', text: `已保存号码绑定 ${cleanId}` });
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (profileId: string) => {
    if (!activeHostId) return;
    setFeedback(null);
    try {
      await apiFetch(`/api/hosts/${encodeURIComponent(activeHostId)}/profiles/${encodeURIComponent(profileId)}`, {
        method: 'DELETE',
      });
      setFeedback({ tone: 'ok', text: `已移除人工绑定 ${profileId}` });
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSwitch = async (profile: NumberProfile) => {
    if (!activeHostId || switchingId) return;
    if (confirmSwitchId !== profile.id) {
      setConfirmSwitchId(profile.id);
      return;
    }
    setConfirmSwitchId('');
    setSwitchingId(profile.id);
    setFeedback({ tone: 'neutral', text: `正在切换到 ${profile.label} 并等待目标 ICCID 激活与业务注册…` });
    try {
      const res = await apiFetch<SwitchProfileResult>(
        `/api/hosts/${encodeURIComponent(activeHostId)}/profiles/${encodeURIComponent(profile.id)}/switch`,
        {
          method: 'POST',
          body: JSON.stringify({ confirm: true }),
          timeoutMs: 90000,
        }
      );
      setFeedback(formatSwitchResultFeedback(res, profile.label));
    } catch (err) {
      setFeedback({ tone: 'danger', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSwitchingId('');
    }
  };

  return (
    <>
      <section className="card">
        <div className="card__head">
          <h2 className="card__title">线路与托管设备</h2>
          <span className={`pill ${wsStatus === 'online' ? 'pill--ok' : 'pill--warn'}`}>
            服务端 {wsStatus === 'online' ? '已连接' : wsStatus === 'connecting' ? '连接中' : '断开'}
          </span>
        </div>

        {hosts.length === 0 ? (
          <p className="muted">尚无已配置的托管线路。</p>
        ) : (
          hosts.map(host => (
            <div key={host.id} className="list-item">
              <div className="list-item__top">
                <strong>
                  {host.name} <span className="muted mono">({host.id})</span>
                </strong>
                <span className={`pill ${host.connected ? 'pill--ok' : 'pill--danger'}`}>
                  <span className={`dot ${host.connected ? 'dot--ok' : 'dot--danger'}`} />
                  {host.connected ? '在线' : '离线'}
                </span>
              </div>
              <div className="kv-grid">
                <div className="kv-item">
                  <div className="kv-item__label">精确通话信令</div>
                  <div className="kv-item__value">{host.call.precise ? '已就绪' : '未就绪'}</div>
                </div>
                <div className="kv-item">
                  <div className="kv-item__label">托管 WebRTC</div>
                  <div className="kv-item__value">
                    {host.webrtc?.phase ?? 'disconnected'} · RTP {host.webrtc?.rtpPackets ?? 0}
                  </div>
                </div>
                <div className="kv-item">
                  <div className="kv-item__label">远程切卡能力</div>
                  <div className="kv-item__value">
                    {host.switchCapability
                      ? host.switchCapability.available
                        ? '就绪 (受保护 STK)'
                        : host.switchCapability.locked
                          ? '已锁屏 (需先解锁)'
                          : '不可用'
                      : '未知'}
                  </div>
                </div>
                <div className="kv-item">
                  <div className="kv-item__label">最近心跳</div>
                  <div className="kv-item__value">{host.at ? new Date(host.at).toLocaleTimeString() : '从未'}</div>
                </div>
              </div>
              {host.switchCapability && !host.switchCapability.available && (
                <p className="muted">{host.switchCapability.reason}</p>
              )}
              {host.error && <p className="muted">{host.error}</p>}
            </div>
          ))
        )}
      </section>

      {activeHost && (
        <section className="card">
          <div className="card__head">
            <div>
              <h2 className="card__title">号码与 SIM 配置管理 · {activeHost.name}</h2>
              <p className="muted">按设备（{activeHost.id}）与稳定配置身份隔离；区分卡读取与人工绑定号码。</p>
            </div>
            <button type="button" className="btn btn--ghost" onClick={openNew}>
              <Plus size={15} /> 新增绑定
            </button>
          </div>

          {feedback && (
            <p
              className="muted"
              role="status"
              style={{
                color:
                  feedback.tone === 'danger'
                    ? 'var(--danger)'
                    : feedback.tone === 'warn'
                      ? 'var(--warn)'
                      : feedback.tone === 'ok'
                        ? 'var(--ok)'
                        : 'var(--accent)',
              }}
            >
              {feedback.text}
            </p>
          )}

          {form && (
            <form className="list-item" onSubmit={e => void handleSave(e)} style={{ borderColor: 'var(--accent)' }}>
              <div className="card__head">
                <strong>{form.editingExisting ? `编辑绑定：${form.id}` : '新增人工号码绑定'}</strong>
                <button type="button" className="btn btn--ghost" style={{ padding: '4px 10px' }} onClick={() => setForm(null)}>
                  取消
                </button>
              </div>
              <div className="kv-grid">
                <div className="field">
                  <label htmlFor="pf-id">稳定配置 ID</label>
                  <input
                    id="pf-id"
                    className="input mono"
                    disabled={form.editingExisting}
                    placeholder="如 work / travel / home"
                    value={form.id}
                    onChange={e => setForm({ ...form, id: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-label">展示别名</label>
                  <input
                    id="pf-label"
                    className="input"
                    placeholder="如 工作号 / 旅行卡"
                    value={form.label}
                    onChange={e => setForm({ ...form, label: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-number">本机号码（人工绑定）</label>
                  <input
                    id="pf-number"
                    className="input mono"
                    placeholder="+15550000001"
                    value={form.phoneNumber}
                    onChange={e => setForm({ ...form, phoneNumber: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-iccid">ICCID（18–22位，可选）</label>
                  <input
                    id="pf-iccid"
                    className="input mono"
                    placeholder="89000000000000000001"
                    value={form.iccid}
                    onChange={e => setForm({ ...form, iccid: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="pf-slot">卡槽提示（可选）</label>
                  <select
                    id="pf-slot"
                    className="select"
                    value={form.slot}
                    onChange={e => setForm({ ...form, slot: e.target.value })}
                  >
                    <option value="">自动</option>
                    <option value="0">卡槽 1</option>
                    <option value="1">卡槽 2</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="pf-switch">STK 切换菜单名（非激活切卡用）</label>
                  <input
                    id="pf-switch"
                    className="input"
                    placeholder="可选，默认使用 ICCID"
                    value={form.switchTarget}
                    onChange={e => setForm({ ...form, switchTarget: e.target.value })}
                  />
                </div>
              </div>
              <div className="row">
                <button type="submit" className="btn" disabled={saving}>
                  {saving ? '保存中…' : '保存绑定'}
                </button>
              </div>
            </form>
          )}

          {profiles.length === 0 ? (
            <p className="muted">暂无号码配置，等待设备上报或手动新增绑定。</p>
          ) : (
            <ul className="list">
              {profiles.map(p => (
                <li key={p.id} className="list-item">
                  <div className="list-item__top">
                    <span className="row" style={{ gap: 8 }}>
                      <strong>{p.label}</strong>
                      <span className="mono">{p.phoneNumber || '号码未知'}</span>
                      <span className="muted mono">[{p.id}]</span>
                    </span>
                    <span className="row" style={{ gap: 6 }}>
                      {!p.active && p.iccid && (
                        <button
                          type="button"
                          className={`btn ${confirmSwitchId === p.id ? 'btn--pending' : 'btn--ghost'}`}
                          style={{ padding: '4px 10px', fontSize: 12 }}
                          disabled={!activeHost.connected || Boolean(switchingId) || activeHost.switchCapability?.available === false}
                          onClick={() => void handleSwitch(p)}
                        >
                          <RefreshCw size={12} />
                          {switchingId === p.id
                            ? '切换中…'
                            : confirmSwitchId === p.id
                              ? '确认切换'
                              : '切换激活'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn--ghost"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => openEdit(p)}
                      >
                        <Edit2 size={12} /> 编辑
                      </button>
                      {p.source === 'manual' && (
                        <button
                          type="button"
                          className="btn btn--ghost"
                          style={{ padding: '4px 8px', fontSize: 12 }}
                          onClick={() => void handleDelete(p.id)}
                        >
                          <Trash2 size={12} /> 删除
                        </button>
                      )}
                    </span>
                  </div>

                  <ProfileStatusBadges profile={p} />

                  <div className="muted mono" style={{ fontSize: 12 }}>
                    ICCID: {p.iccid || '未知'}
                    {p.subscriptionId != null ? ` · subId=${p.subscriptionId}` : ''}
                    {p.detectedNumber ? ` · 卡读取=${p.detectedNumber}` : ''}
                    {p.boundNumber ? ` · 人工/配置绑定=${p.boundNumber}` : ''}
                    {p.switchTarget ? ` · STK菜单=${p.switchTarget}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">最近页内提醒</h2>
          <span className="muted">{alerts.length} 条</span>
        </div>
        {alerts.length === 0 ? (
          <p className="muted">暂无实时提醒（来电、新短信、托管端掉线会在此实时出现）。</p>
        ) : (
          <ul className="list">
            {alerts.map(a => (
              <li key={a.id} className="list-item">
                <div className="list-item__top">
                  <strong>{a.title}</strong>
                  <span className="muted">{new Date(a.at).toLocaleTimeString()}</span>
                </div>
                <p className="muted">{a.body}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
