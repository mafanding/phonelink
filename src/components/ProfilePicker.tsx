import { useState } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import type { NumberProfile, SwitchCapability, SwitchProfileResult } from '../lib/types';

export function formatProfileTitle(p: NumberProfile): string {
  const num = p.phoneNumber || '号码未知';
  return `${p.label} · ${num}`;
}

export function isProfileServiceReady(p: NumberProfile | null | undefined): boolean {
  return Boolean(p && p.active && (p.cellularState === 'in_service' || p.imsRegistered === true));
}

export function formatSwitchResultFeedback(
  res: SwitchProfileResult,
  label: string
): { tone: 'ok' | 'warn' | 'danger'; text: string } {
  if (!res.activated) {
    return {
      tone: 'danger',
      text: `切卡未确认生效：目标「${label}」未在预期卡槽激活（ICCID 未匹配），请核对设备 SIM 状态，切勿继续拨号或发信。`,
    };
  }
  if (res.serviceReady) {
    return {
      tone: 'ok',
      text: `已切换到「${label}」，订阅激活且蜂窝/IMS 注册就绪。`,
    };
  }
  if (res.registrationState === 'iwlan_only') {
    return {
      tone: 'warn',
      text: `已激活「${label}」，但当前仅 IWLAN 已连接、IMS 尚未注册（注册超时/未就绪），暂不建议拨号或发信。`,
    };
  }
  return {
    tone: 'warn',
    text: `已激活「${label}」，但蜂窝与 IMS 均未注册（注册超时/未就绪），请等待网络注册后再操作。`,
  };
}

export function cellularBadge(p: NumberProfile): { text: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' } {
  if (!p.active) return { text: '未激活', tone: 'neutral' };
  switch (p.cellularState) {
    case 'in_service':
      return {
        text: `蜂窝可用${p.cellularNetworkType && p.cellularNetworkType !== 'UNKNOWN' ? ` (${p.cellularNetworkType})` : ''}`,
        tone: 'ok',
      };
    case 'power_off':
      return { text: '蜂窝关闭', tone: 'warn' };
    case 'out_of_service':
      return { text: '蜂窝无服务', tone: 'danger' };
    case 'emergency_only':
      return { text: '仅紧急呼叫', tone: 'warn' };
    default:
      return { text: '蜂窝状态未知', tone: 'neutral' };
  }
}

export function imsBadge(p: NumberProfile): { text: string; tone: 'ok' | 'warn' | 'danger' | 'neutral' } {
  if (!p.active) return { text: 'IMS 未激活', tone: 'neutral' };
  if (p.wifiCallingRegistered === true) {
    return { text: 'Wi-Fi Calling 已注册', tone: 'ok' };
  }
  if (p.imsRegistered === true) {
    const tech = p.imsRegistrationTech && p.imsRegistrationTech !== 'none' && p.imsRegistrationTech !== 'unknown'
      ? p.imsRegistrationTech.toUpperCase()
      : 'IMS';
    return { text: `IMS 已注册 (${tech})`, tone: 'ok' };
  }
  if (p.iwlanRegistered === true) {
    return { text: 'IWLAN 已连 · IMS 未注册', tone: 'warn' };
  }
  if (p.imsRegistered === false) {
    return { text: 'IMS 未注册', tone: 'warn' };
  }
  return { text: 'IMS 状态未知', tone: 'neutral' };
}

export function ProfileStatusBadges({ profile }: { profile: NumberProfile }) {
  const cell = cellularBadge(profile);
  const ims = imsBadge(profile);
  const toneClass = (t: 'ok' | 'warn' | 'danger' | 'neutral') => (t === 'neutral' ? '' : `pill--${t}`);
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className={`pill ${profile.active ? 'pill--ok' : 'pill--warn'}`}>
        {profile.active ? `已激活${profile.slot != null ? ` · 槽${profile.slot + 1}` : ''}` : '未激活'}
      </span>
      {profile.active && <span className={`pill ${toneClass(cell.tone)}`}>{cell.text}</span>}
      {profile.active && <span className={`pill ${toneClass(ims.tone)}`}>{ims.text}</span>}
      {profile.active && !profile.phoneAccountReady && (
        <span className="pill pill--danger">PhoneAccount 未映射</span>
      )}
    </span>
  );
}

interface ProfilePickerProps {
  id: string;
  label: string;
  profiles: NumberProfile[];
  selectedId: string;
  onChange: (profileId: string) => void;
  online: boolean;
  switchCapability?: SwitchCapability;
  onSwitchConfirm: (profileId: string) => Promise<SwitchProfileResult>;
  onSwitchingChange?: (switching: boolean) => void;
  actionLabel: string;
  placeholderOption?: string;
}

export function ProfilePicker({
  id,
  label,
  profiles,
  selectedId,
  onChange,
  online,
  switchCapability,
  onSwitchConfirm,
  onSwitchingChange,
  actionLabel,
  placeholderOption,
}: ProfilePickerProps) {
  const [confirmingSwitch, setConfirmingSwitch] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [switchFeedback, setSwitchFeedback] = useState<{ tone: 'ok' | 'warn' | 'danger' | 'neutral'; text: string } | null>(null);

  const selected = profiles.find(p => p.id === selectedId) ?? null;

  const setSwitchingState = (val: boolean) => {
    setSwitching(val);
    onSwitchingChange?.(val);
  };

  const handleSwitch = async () => {
    if (!selected || switching) return;
    if (!confirmingSwitch) {
      setConfirmingSwitch(true);
      return;
    }
    setConfirmingSwitch(false);
    setSwitchingState(true);
    setSwitchFeedback({ tone: 'neutral', text: '正在通过受保护 STK 流程切换并等待目标 ICCID 激活与业务注册…' });
    try {
      const res = await onSwitchConfirm(selected.id);
      setSwitchFeedback(formatSwitchResultFeedback(res, selected.label));
    } catch (err) {
      setSwitchFeedback({ tone: 'danger', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSwitchingState(false);
    }
  };

  const feedbackColor =
    switchFeedback?.tone === 'danger'
      ? 'var(--danger)'
      : switchFeedback?.tone === 'warn'
        ? 'var(--warn)'
        : switchFeedback?.tone === 'ok'
          ? 'var(--ok)'
          : 'var(--text-muted)';

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        className="select"
        disabled={switching}
        value={selectedId}
        onChange={e => {
          setConfirmingSwitch(false);
          setSwitchFeedback(null);
          onChange(e.target.value);
        }}
      >
        {profiles.length === 0 && <option value="">当前设备无可用号码</option>}
        {profiles.length > 0 && selectedId === '' && (
          <option value="">{placeholderOption || '请手动选择本机号码'}</option>
        )}
        {profiles.map(p => (
          <option key={p.id} value={p.id}>
            {p.active ? '● ' : '○ '}
            {p.label} · {p.phoneNumber || '号码未知'}
            {p.active ? (p.slot != null ? ` (槽${p.slot + 1})` : ' (已激活)') : ' (未激活，需切换)'}
          </option>
        ))}
      </select>

      {selected && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
          <ProfileStatusBadges profile={selected} />

          {selected.active && !isProfileServiceReady(selected) && (
            <p className="muted" style={{ color: 'var(--warn)' }}>
              提示：当前号码已激活，但蜂窝与 IMS 均未注册
              {selected.iwlanRegistered ? '（仅 IWLAN 已连，IMS 尚未注册）' : ''}，{actionLabel}可能失败。
            </p>
          )}

          {!selected.active && (
            <div className="list-item" style={{ borderColor: 'var(--warn)' }}>
              <div className="row" style={{ gap: 6 }}>
                <ShieldAlert size={15} style={{ color: 'var(--warn)' }} />
                <strong>该号码当前未激活，禁止直接{actionLabel}（不会回退其他卡）</strong>
              </div>
              {switchCapability && !switchCapability.available && (
                <p className="muted" style={{ color: 'var(--warn)' }}>
                  远程切卡受限：{switchCapability.reason}
                </p>
              )}
              {!selected.iccid && (
                <p className="muted" style={{ color: 'var(--danger)' }}>
                  缺少目标 ICCID（18–22位），无法可靠核实切卡结果，禁止切换。
                </p>
              )}
              <div className="row">
                <button
                  type="button"
                  className={`btn ${confirmingSwitch ? 'btn--pending' : 'btn--ghost'}`}
                  disabled={
                    !online ||
                    switching ||
                    !selected.iccid ||
                    switchCapability?.available === false
                  }
                  onClick={() => void handleSwitch()}
                >
                  <RefreshCw size={14} />
                  {switching
                    ? '正在切换并等待注册…'
                    : confirmingSwitch
                      ? `再次点击确认切换到 ${selected.label}`
                      : `切换到 ${selected.label}`}
                </button>
                {confirmingSwitch && (
                  <button type="button" className="btn btn--ghost" onClick={() => setConfirmingSwitch(false)}>
                    取消
                  </button>
                )}
              </div>
            </div>
          )}

          {switchFeedback && (
            <p className="muted" role="status" style={{ color: feedbackColor }}>
              {switchFeedback.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
