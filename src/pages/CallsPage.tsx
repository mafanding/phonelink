import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PhoneIncoming, PhoneOutgoing, RefreshCw, X } from 'lucide-react';
import { useClient } from '../lib/client';
import type { CallRecord } from '../lib/types';

const QUERY_STORAGE_KEY = 'phonelink:calls-query:v1';

function formatDuration(active: number | null, end: number | null): string {
  if (!active || !end || end < active) return '未接通';
  const sec = Math.max(0, Math.round((end - active) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

function formatLocalCallTag(c: CallRecord): string {
  if (c.localLabel && c.localNumber) return `${c.localLabel} (${c.localNumber})`;
  if (c.localNumber) return c.localNumber;
  if (c.localLabel) return c.localLabel;
  if (c.subscriptionId && c.subscriptionId > 0) return `SIM #${c.subscriptionId}`;
  return '本机归属未知';
}

export function CallsPage() {
  const { activeHost, activeHostId, apiFetch } = useClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [nextId, setNextId] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  const appliedProfile = searchParams.get('profile') || '';
  const profiles = useMemo(() => activeHost?.profiles ?? [], [activeHost?.profiles]);

  const setProfileFilter = (profileId: string) => {
    const next = new URLSearchParams(searchParams);
    if (profileId) next.set('profile', profileId);
    else next.delete('profile');
    setSearchParams(next);
    try {
      if (next.toString()) localStorage.setItem(QUERY_STORAGE_KEY, next.toString());
      else localStorage.removeItem(QUERY_STORAGE_KEY);
    } catch {}
  };

  const load = useCallback(
    async (beforeId = 0) => {
      if (!activeHostId) return;
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ limit: '30' });
        if (beforeId > 0) params.set('beforeId', String(beforeId));
        if (appliedProfile) params.set('localProfileId', appliedProfile);
        const res = await apiFetch<{ calls: CallRecord[]; nextId: number }>(
          `/api/hosts/${encodeURIComponent(activeHostId)}/calls?${params.toString()}`
        );
        setCalls(prev => (beforeId > 0 ? [...prev, ...res.calls] : res.calls));
        setNextId(res.nextId || 0);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [activeHostId, apiFetch, appliedProfile]
  );

  useEffect(() => {
    void load(0);
  }, [load]);

  return (
    <section className="card">
      <div className="card__head">
        <h2 className="card__title">通话记录</h2>
        <button className="btn btn--ghost" disabled={loading} onClick={() => void load(0)}>
          <RefreshCw size={14} /> {loading ? '加载中…' : '刷新'}
        </button>
      </div>

      <div className="row">
        <select
          aria-label="按本机号码筛选通话"
          className="select"
          style={{ width: 'auto', minWidth: 180 }}
          value={appliedProfile}
          onChange={e => setProfileFilter(e.target.value)}
        >
          <option value="">全部本机号码</option>
          {profiles.map(p => (
            <option key={p.id} value={p.id}>
              {p.label} {p.phoneNumber ? `(${p.phoneNumber})` : ''}
            </option>
          ))}
        </select>
        {appliedProfile && (
          <button type="button" className="btn btn--ghost" onClick={() => setProfileFilter('')}>
            <X size={14} /> 清除筛选
          </button>
        )}
      </div>

      {error && <p className="muted" role="alert">{error}</p>}
      {!calls.length ? (
        <p className="muted">{loading ? '正在加载通话记录…' : '暂无通话记录'}</p>
      ) : (
        <ul className="list">
          {calls.map(c => (
            <li key={c.id} className="list-item">
              <div className="list-item__top">
                <span className="row" style={{ gap: 6 }}>
                  {c.direction === 'incoming' ? <PhoneIncoming size={14} /> : <PhoneOutgoing size={14} />}
                  <strong className="mono">{c.number || '未知号码'}</strong>
                  <span className="pill">{formatLocalCallTag(c)}</span>
                </span>
                <span className="muted">{new Date(c.startedAt).toLocaleString()}</span>
              </div>
              <div className="muted">
                {c.direction === 'incoming' ? '呼入' : '呼出'} · {c.endedAt ? formatDuration(c.activeAt, c.endedAt) : '进行中'}
                {c.disconnectCause != null ? ` · 挂断码 ${c.disconnectCause}` : ''}
                {c.imsCode != null ? ` · IMS ${c.imsCode}` : ''}
              </div>
            </li>
          ))}
        </ul>
      )}
      {nextId > 0 && (
        <button className="btn btn--ghost" disabled={loading} onClick={() => void load(nextId)}>
          加载更早通话
        </button>
      )}
    </section>
  );
}
