export function BarChart({ data, series, height = 240 }) {
  if (!data || data.length === 0) {
    return <div className="chart-empty">Нет данных за выбранный период</div>;
  }

  const width = 720;
  const padding = { top: 16, right: 12, bottom: 34, left: 34 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(1, ...data.flatMap((item) => series.map((serie) => item[serie.key] || 0)));
  const groupWidth = chartWidth / data.length;
  const barWidth = Math.max(2, Math.min(14, (groupWidth - 8) / series.length));
  const ticks = 4;
  const labelStep = Math.ceil(data.length / 8);

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Диаграмма по дням">
        {Array.from({ length: ticks + 1 }).map((_, index) => {
          const value = Math.round((maxValue / ticks) * index);
          const y = padding.top + chartHeight - (chartHeight / ticks) * index;
          return (
            <g key={index}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} className="chart-grid" />
              <text x={padding.left - 6} y={y + 4} textAnchor="end" className="chart-tick">{value}</text>
            </g>
          );
        })}

        {data.map((item, index) => {
          const groupX = padding.left + index * groupWidth;
          return (
            <g key={item.date || index}>
              {series.map((serie, serieIndex) => {
                const value = item[serie.key] || 0;
                const barHeight = (value / maxValue) * chartHeight;
                const x = groupX + groupWidth / 2 - (series.length * barWidth) / 2 + serieIndex * barWidth;
                return (
                  <rect
                    key={serie.key}
                    x={x}
                    y={padding.top + chartHeight - barHeight}
                    width={Math.max(barWidth - 1, 1)}
                    height={barHeight}
                    rx={2}
                    fill={serie.color}
                    opacity={0.92}
                  >
                    <title>{`${item.label}: ${serie.label} — ${value}`}</title>
                  </rect>
                );
              })}
              {(index % labelStep === 0 || index === data.length - 1) && (
                <text x={groupX + groupWidth / 2} y={height - 10} textAnchor="middle" className="chart-tick">
                  {item.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="chart-legend">
        {series.map((serie) => (
          <span key={serie.key} className="legend-item">
            <i style={{ background: serie.color }} />
            {serie.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function DonutChart({ data, total, centerLabel = 'Всего' }) {
  const sum = data.reduce((accumulator, item) => accumulator + item.value, 0);
  const visible = data.filter((item) => item.value > 0);
  const radius = 62;
  const stroke = 22;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg viewBox="0 0 180 180" className="donut" role="img" aria-label="Распределение по статусам">
        <circle cx="90" cy="90" r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={stroke} />
        {sum > 0 && visible.map((item) => {
          const length = (item.value / sum) * circumference;
          const dash = `${Math.max(length - 2, 0)} ${circumference}`;
          const circle = (
            <circle
              key={item.label}
              cx="90"
              cy="90"
              r={radius}
              fill="none"
              stroke={item.color}
              strokeWidth={stroke}
              strokeDasharray={dash}
              strokeDashoffset={-offset}
              strokeLinecap="round"
              transform="rotate(-90 90 90)"
            >
              <title>{`${item.label}: ${item.value}`}</title>
            </circle>
          );
          offset += length;
          return circle;
        })}
        <text x="90" y="86" textAnchor="middle" className="donut-value">{total ?? sum}</text>
        <text x="90" y="106" textAnchor="middle" className="donut-label">{centerLabel}</text>
      </svg>
      <ul className="donut-legend">
        {data.map((item) => (
          <li key={item.label}>
            <i style={{ background: item.color }} />
            <span>{item.label}</span>
            <b>{item.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
