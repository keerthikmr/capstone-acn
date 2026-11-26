import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import SegmentedControl from './SegmentedControl';

const OPTIONS = [
  { value: 'light', label: 'Light', icon: Sun, title: 'Light theme' },
  { value: 'dark', label: 'Dark', icon: Moon, title: 'Dark theme' },
  { value: 'system', label: 'Auto', icon: Monitor, title: 'System theme' },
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
    <SegmentedControl
      options={OPTIONS}
      value={themeMode}
      onChange={setThemeMode}
      layoutId="theme-toggle-pill"
      ariaLabel="Color theme mode"
      size="sm"
    />
  );
}
