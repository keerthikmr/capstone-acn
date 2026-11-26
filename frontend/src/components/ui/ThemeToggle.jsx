import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Auto', icon: Monitor },
];

export default function ThemeToggle({ compact = false }) {
  const { themeMode, setThemeMode, cycleTheme } = useTheme();

  if (compact) {
    const active = OPTIONS.find((o) => o.value === themeMode) || OPTIONS[0];
    const Icon = active.icon;
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={cycleTheme}
        aria-label={`Switch color theme (current: ${active.label})`}
        title={`Theme: ${active.label} (click to switch)`}
      >
        <Icon size={15} />
        <span>{active.label}</span>
      </button>
    );
  }

  return (
    <div className="segmented-control" role="group" aria-label="Color theme mode">
      {OPTIONS.map((opt) => {
        const Icon = opt.icon;
        const active = themeMode === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            className={`segmented-btn ${active ? 'active' : ''}`}
            style={{ padding: '0.32rem 0.6rem', fontSize: '0.76rem' }}
            onClick={() => setThemeMode(opt.value)}
            aria-pressed={active}
            title={`${opt.label} theme`}
          >
            <Icon size={13} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
