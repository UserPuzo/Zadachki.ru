function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

const PRESETS = [
  { label: '7 дней', days: 7 },
  { label: '14 дней', days: 14 },
  { label: '30 дней', days: 30 },
  { label: '90 дней', days: 90 },
];

export default function DateRangeFilter({ from, to, onChange }) {
  const applyPreset = (days) => {
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (days - 1));
    onChange({ from: isoDate(start), to: isoDate(end) });
  };

  return (
    <div className="date-range">
      <div className="date-range-inputs">
        <input
          type="date"
          className="input input-date"
          value={from}
          onChange={(event) => onChange({ from: event.target.value, to })}
          aria-label="Дата начала периода"
        />
        <span className="date-range-dash">—</span>
        <input
          type="date"
          className="input input-date"
          value={to}
          onChange={(event) => onChange({ from, to: event.target.value })}
          aria-label="Дата конца периода"
        />
      </div>
      <div className="date-presets">
        {PRESETS.map((preset) => (
          <button key={preset.days} type="button" className="chip" onClick={() => applyPreset(preset.days)}>
            {preset.label}
          </button>
        ))}
      </div>
    </div>
  );
}
