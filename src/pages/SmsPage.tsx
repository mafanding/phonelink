import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RefreshCw, Reply, Search, Send, X } from 'lucide-react';
import { useClient } from '../lib/client';
import type { SmsMessage, SmsReceipt, SwitchProfileResult } from '../lib/types';
import { ProfilePicker } from '../components/ProfilePicker';

const QUERY_STORAGE_KEY = 'phonelink:sms-query:v2';

export function SmsPage() {
  const { wsStatus, activeHost, activeHostId, apiFetch, requestHost, onSmsEvent } = useClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const composeRef = useRef<HTMLElement | null>(null);

  // Restore saved URL query params if landing on /sms with no query (per web-frontend.md)
  useEffect(() => {
    if ([...searchParams.keys()].length > 0) {
      try {
        localStorage.setItem(QUERY_STORAGE_KEY, searchParams.toString());
      } catch {}
    } else {
      try {
        const saved = localStorage.getItem(QUERY_STORAGE_KEY);
        if (saved) setSearchParams(new URLSearchParams(saved), { replace: true });
      } catch {}
    }
  }, [searchParams, setSearchParams]);

  const appliedQ = searchParams.get('q') || '';
  const appliedProfile = searchParams.get('profile') || '';
  const [draftQ, setDraftQ] = useState(appliedQ);
  useEffect(() => setDraftQ(appliedQ), [appliedQ]);

  const profiles = useMemo(() => activeHost?.profiles ?? [], [activeHost?.profiles]);
  const [number, setNumber] = useState('');
  const [body, setBody] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [manualSelectRequired, setManualSelectRequired] = useState(false);
  const [switchingProfile, setSwitchingProfile] = useState(false);
  const [replyNotice, setReplyNotice] = useState('');
  const [confirmSend, setConfirmSend] = useState(false);
  const confirmTimer = useRef<number | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [receipts, setReceipts] = useState<SmsReceipt[]>([]);
  const lastSentId = useRef('');

  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [nextId, setNextId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const online = wsStatus === 'online' && Boolean(activeHost?.connected);
  const numberValid = /^\+?[0-9]{3,20}$/.test(number.trim());
  const selectedProfile = useMemo(
    () => profiles.find(p => p.id === selectedProfileId) ?? null,
    [profiles, selectedProfileId]
  );
  const canSendProfile = profiles.length === 0 || (!manualSelectRequired && Boolean(selectedProfile?.active));

  useEffect(() => {
    if (!profiles.length) {
      setSelectedProfileId('');
      return;
    }
    if (manualSelectRequired) return;
    if (!selectedProfileId || !profiles.some(p => p.id === selectedProfileId)) {
      const firstActive = profiles.find(p => p.active) ?? profiles[0];
      setSelectedProfileId(firstActive.id);
    }
  }, [profiles, selectedProfileId, activeHostId, manualSelectRequired]);

  const loadSms = useCallback(
    async ({ beforeId = 0, sync = false } = {}) => {
      if (!activeHostId) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ limit: '30' });
        if (beforeId > 0) params.set('beforeId', String(beforeId));
        if (appliedQ) params.set('q', appliedQ);
        if (appliedProfile) params.set('localProfileId', appliedProfile);
        if (sync && online) params.set('sync', '1');
        const res = await apiFetch<{ messages: SmsMessage[]; nextId: number }>(
          `/api/hosts/${encodeURIComponent(activeHostId)}/sms?${params.toString()}`
        );
        setMessages(prev => {
          const merged = beforeId > 0 ? [...prev, ...res.messages] : res.messages;
          return [...new Map(merged.map(m => [m.id, m])).values()].sort((a, b) => b.id - a.id);
        });
        setNextId(res.nextId || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [activeHostId, apiFetch, appliedQ, appliedProfile, online]
  );

  useEffect(() => {
    void loadSms();
  }, [loadSms]);

  useEffect(
    () =>
      onSmsEvent(evt => {
        if (evt.hostId !== activeHostId) return;
        if (evt.type === 'sms') {
          const matchesQ = !appliedQ || evt.message.body.includes(appliedQ) || evt.message.number.includes(appliedQ);
          const matchesProfile = !appliedProfile || evt.message.localProfileId === appliedProfile;
          if (matchesQ && matchesProfile) {
            setMessages(prev => [evt.message, ...prev.filter(m => m.id !== evt.message.id)]);
          }
        } else if (evt.type === 'sms_status') {
          setReceipts(prev =>
            [...prev.filter(r => r.id !== evt.receipt.id || r.phase !== evt.receipt.phase || r.part !== evt.receipt.part), evt.receipt].slice(-50)
          );
          if (evt.receipt.phase === 'sent') void loadSms({ sync: true });
        }
      }),
    [onSmsEvent, activeHostId, appliedQ, appliedProfile, loadSms]
  );

  useEffect(() => {
    setConfirmSend(false);
    if (confirmTimer.current) clearTimeout(confirmTimer.current);
  }, [number, body, selectedProfileId, online]);

  const updateQuery = (mutate: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next);
    try {
      if (next.toString()) localStorage.setItem(QUERY_STORAGE_KEY, next.toString());
      else localStorage.removeItem(QUERY_STORAGE_KEY);
    } catch {}
  };

  const applySearch = () => {
    const clean = draftQ.trim();
    updateQuery(next => {
      if (clean) next.set('q', clean);
      else next.delete('q');
    });
  };

  const applyProfileFilter = (profileId: string) => {
    updateQuery(next => {
      if (profileId) next.set('profile', profileId);
      else next.delete('profile');
    });
  };

  const clearFilters = () => {
    setDraftQ('');
    setSearchParams({});
    try {
      localStorage.removeItem(QUERY_STORAGE_KEY);
    } catch {}
  };

  const handleSwitchProfile = async (profileId: string): Promise<SwitchProfileResult> => {
    if (!activeHostId) throw new Error('未选择设备线路');
    return apiFetch<SwitchProfileResult>(
      `/api/hosts/${encodeURIComponent(activeHostId)}/profiles/${encodeURIComponent(profileId)}/switch`,
      {
        method: 'POST',
        body: JSON.stringify({ confirm: true }),
        timeoutMs: 90000,
      }
    );
  };

  const handleReplyWithOriginal = (msg: SmsMessage) => {
    setNumber(msg.number || '');
    setReplyNotice('');
    // Resolve original profile strictly by localProfileId > localIccid > subscriptionId
    const matched =
      (msg.localProfileId && profiles.find(p => p.id === msg.localProfileId)) ||
      (msg.localIccid && profiles.find(p => p.iccid && p.iccid === msg.localIccid)) ||
      (msg.subscriptionId > 0 && profiles.find(p => p.subscriptionId === msg.subscriptionId)) ||
      null;
    if (matched) {
      setManualSelectRequired(false);
      setSelectedProfileId(matched.id);
      if (!matched.active) {
        setReplyNotice(`已定位到原卡「${matched.label} ${matched.phoneNumber || ''}」，该卡当前未激活，请先显式确认切换后再发送。`);
      } else {
        setReplyNotice(`已自动选定原卡：${matched.label} ${matched.phoneNumber || ''}`);
      }
    } else {
      // Never leave default SIM selected when original SIM cannot be confirmed
      setManualSelectRequired(true);
      setSelectedProfileId('');
      setReplyNotice('无法确认该短信的原卡归属，已清空发信号码以禁止默认卡误发，请先手动选择发信本机号码。');
    }
    composeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSend = async () => {
    if (!activeHostId || !online || sending || !numberValid || !canSendProfile || !body.trim()) return;
    if (!confirmSend) {
      setConfirmSend(true);
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = window.setTimeout(() => setConfirmSend(false), 4000);
      return;
    }
    setConfirmSend(false);
    setSending(true);
    setFeedback('');
    try {
      const args: { number: string; body: string; profileId?: string } = {
        number: number.trim(),
        body,
      };
      if (selectedProfileId) args.profileId = selectedProfileId;
      const res = await requestHost(activeHostId, { op: 'send', args });
      if (!res.ok) {
        setFeedback(res.error || '发送失败');
        return;
      }
      lastSentId.current = res.id;
      setBody('');
      setFeedback(`已提交 ${res.data?.parts ?? 1} 段短信，等待运营商发送/送达回执`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const receiptSummary = receipts
    .filter(r => r.id === lastSentId.current)
    .map(r => {
      const label = r.phase === 'sent' ? '发送' : '送达';
      const detail =
        r.phase === 'sent'
          ? r.resultCode === -1
            ? '成功'
            : `失败 (${r.resultCode})`
          : r.resultCode !== -1
            ? `报告失败 (${r.resultCode})`
            : r.deliveryStatus === 0
              ? '已送达'
              : `已回报 (${r.deliveryStatus ?? -1})`;
      return `${label} ${r.part + 1}/${r.parts}: ${detail}`;
    })
    .join('；');

  const formatLocalTag = (m: SmsMessage): string => {
    if (m.localLabel && m.localNumber) return `${m.localLabel} (${m.localNumber})`;
    if (m.localNumber) return m.localNumber;
    if (m.localLabel) return m.localLabel;
    if (m.subscriptionId > 0) return `历史 SIM #${m.subscriptionId}`;
    return '本机归属未知';
  };

  return (
    <>
      <section className="card" ref={composeRef}>
        <div className="card__head">
          <h2 className="card__title">发送短信</h2>
          <span className="muted">{body.length}/2000</span>
        </div>

        <ProfilePicker
          id="sms-profile"
          label="发信本机号码"
          profiles={profiles}
          selectedId={selectedProfileId}
          onChange={id => {
            setManualSelectRequired(false);
            setReplyNotice('');
            setSelectedProfileId(id);
          }}
          online={online}
          switchCapability={activeHost?.switchCapability}
          onSwitchConfirm={handleSwitchProfile}
          onSwitchingChange={setSwitchingProfile}
          actionLabel="发送短信"
          placeholderOption="原卡归属未知，请手动选择本机号码"
        />

        {replyNotice && (
          <p className="muted" style={{ color: manualSelectRequired ? 'var(--warn)' : 'var(--accent)' }}>
            {replyNotice}
          </p>
        )}

        <div className="field">
          <label htmlFor="sms-number">收件号码</label>
          <input
            id="sms-number"
            className="input mono"
            type="tel"
            autoComplete="off"
            maxLength={21}
            placeholder="输入 3–20 位号码，可带 +"
            value={number}
            onChange={e => setNumber(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="sms-body">短信内容</label>
          <textarea
            id="sms-body"
            className="textarea"
            rows={3}
            maxLength={2000}
            placeholder="输入短信正文"
            value={body}
            onChange={e => setBody(e.target.value)}
          />
        </div>
        <div className="row">
          <button
            className={`btn ${confirmSend ? 'btn--pending' : ''}`}
            disabled={!online || sending || switchingProfile || !numberValid || !canSendProfile || !body.trim()}
            onClick={() => void handleSend()}
          >
            <Send size={15} />
            {sending
              ? '提交中…'
              : confirmSend
                ? `再次点击确认经 ${selectedProfile?.label || '当前号码'} 发送至 ${number.trim()}`
                : '发送短信'}
          </button>
        </div>
        {(feedback || receiptSummary) && (
          <p className="muted" role="status">
            {feedback}
            {receiptSummary && (
              <>
                <br />
                {receiptSummary}
              </>
            )}
          </p>
        )}
      </section>

      <section className="card">
        <div className="card__head">
          <h2 className="card__title">短信记录</h2>
          <button className="btn btn--ghost" disabled={loading} onClick={() => void loadSms({ sync: online })}>
            <RefreshCw size={14} /> {loading ? '同步中…' : '刷新'}
          </button>
        </div>

        <form
          className="row"
          onSubmit={e => {
            e.preventDefault();
            applySearch();
          }}
        >
          <select
            aria-label="按本机号码筛选"
            className="select"
            style={{ width: 'auto', minWidth: 160 }}
            value={appliedProfile}
            onChange={e => applyProfileFilter(e.target.value)}
          >
            <option value="">全部本机号码</option>
            {profiles.map(p => (
              <option key={p.id} value={p.id}>
                {p.label} {p.phoneNumber ? `(${p.phoneNumber})` : ''}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ flex: 1, minWidth: 160 }}
            placeholder="搜索号码或正文，回车生效"
            value={draftQ}
            onChange={e => setDraftQ(e.target.value)}
            onBlur={applySearch}
          />
          <button className="btn btn--ghost" type="submit">
            <Search size={15} /> 搜索
          </button>
          {(appliedQ || appliedProfile) && (
            <button className="btn btn--ghost" type="button" onClick={clearFilters}>
              <X size={15} /> 清除
            </button>
          )}
        </form>

        {error && <p className="muted" role="alert">{error}</p>}
        {!messages.length ? (
          <p className="muted">{loading ? '正在加载短信…' : '暂无短信记录'}</p>
        ) : (
          <ul className="list">
            {messages.map(m => (
              <li key={m.id} className="list-item">
                <div className="list-item__top">
                  <span className="row" style={{ gap: 6 }}>
                    <strong className="mono">{m.number || '未知号码'}</strong>
                    <span className="pill">{formatLocalTag(m)}</span>
                  </span>
                  <span className="row" style={{ gap: 6 }}>
                    <span className="muted">
                      {m.type === 1 ? '收到' : m.type === 2 ? '已发送' : `类型 ${m.type}`} · {new Date(m.date).toLocaleString()}
                    </span>
                    {m.number && (
                      <button
                        type="button"
                        className="btn btn--ghost"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => handleReplyWithOriginal(m)}
                      >
                        <Reply size={13} /> 原卡回复
                      </button>
                    )}
                  </span>
                </div>
                <p className="list-item__body">{m.body}</p>
              </li>
            ))}
          </ul>
        )}
        {nextId > 0 && (
          <button className="btn btn--ghost" disabled={loading} onClick={() => void loadSms({ beforeId: nextId })}>
            加载更早短信
          </button>
        )}
      </section>
    </>
  );
}
