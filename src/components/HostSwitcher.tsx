import { useClient } from '../lib/client';

export function HostSwitcher({ onSelect }: { onSelect?: (hostId: string) => void }) {
  const { hosts, activeHostId, setActiveHostId } = useClient();
  if (hosts.length <= 1) return null;

  return (
    <div className="host-bar">
      <div className="chip-strip" role="tablist" aria-label="选择托管线路">
        {hosts.map(h => (
          <button
            key={h.id}
            type="button"
            role="tab"
            aria-selected={h.id === activeHostId}
            className={`sim-chip ${h.id === activeHostId ? 'sim-chip--selected' : ''}`}
            onClick={() => {
              if (h.id === activeHostId) return;
              if (onSelect) onSelect(h.id);
              else setActiveHostId(h.id);
            }}
          >
            <span className={`dot ${h.connected ? 'dot--ok' : 'dot--warn'}`} />
            <span className="sim-chip__label">{h.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
