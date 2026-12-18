import { useState } from 'react';
import { ChartNoAxesColumn, ChartLine } from 'lucide-react';

import { weeks, counts, points, line } from './signupSample';

export function ChartPreview() {
  const [bars, setBars] = useState(false);
  const [week, setWeek] = useState(weeks.length - 1);
  const delta = week ? counts[week] - counts[week - 1] : 0;
  return (
    <figure className="home-chart mt-4" aria-label="Sample chart of weekly signups">
      <div className="chart-header">
        <div><p>Weekly signups · Sample</p>
          <strong>{counts[week]}</strong>
          <span>{week ? (delta > 0 ? '+' : '') + delta + ' vs prior week' : 'First week'}</span>
        </div>
        <div className="chart-switch" role="group" aria-label="Chart type">
          <button aria-label="Line chart" aria-pressed={!bars} onClick={() => setBars(false)}><ChartLine /></button>
          <button aria-label="Bar chart" aria-pressed={bars} onClick={() => setBars(true)}><ChartNoAxesColumn /></button>
        </div>
      </div>
      <div className="chart-plot">
        <svg viewBox="0 0 460 148" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <pattern id="signup-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
              <path d="M0 0V6" stroke="currentColor" strokeWidth="2" opacity=".25" />
            </pattern>
          </defs>
          {[12,44,76,108,140].map(y => <path key={y} d={'M0 '+y+'H460'} stroke="#29332f" strokeDasharray="3 4" />)}
          {bars ? points.map(([x,y],i) =>
            <rect key={x} x={x-20} y={y} width="40" height={140-y} rx="4" fill="currentColor" opacity={week === i ? 1 : 0.45} />
          ) : <>
            <path d={line + 'V140H30Z'} fill="url(#signup-hatch)" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
            <line x1={points[week][0]} x2={points[week][0]} y1={points[week][1]} y2="140" stroke="currentColor" strokeDasharray="4 4" />
          </>}
        </svg>
        {weeks.map((date,i) => (
          <button key={date} aria-pressed={week === i} aria-label={date + ', ' + counts[i] + ' signups'}
            style={{ left: points[i][0] / 4.6 + '%' }} onClick={() => setWeek(i)}
            onMouseEnter={() => setWeek(i)} onFocus={() => setWeek(i)}>
            {!bars && <i style={{ top: points[i][1] / 1.48 + '%' }} />}
            <span>{date}</span>
          </button>
        ))}
      </div>
    </figure>
  );
}
