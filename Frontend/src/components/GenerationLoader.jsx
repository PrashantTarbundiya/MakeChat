import { memo, useEffect, useState } from 'react';
import {
  AudioLines,
  Box,
  ChartNoAxesCombined,
  Clapperboard,
  FileText,
  Globe,
  Image,
  MapPin,
  Network,
  PenLine,
  Sparkles,
  Table2,
  Users,
  Wrench,
} from 'lucide-react';
import './generationLoader.css';

const styles = {
  '3d': [Box, 'Generating 3D scene', 'Building scene', 'Starting 3D viewer'],
  graph: [Network, 'Building knowledge graph', 'Connecting nodes', 'Drawing graph'],
  diagram: [Network, 'Creating diagram', 'Connecting steps', 'Rendering diagram'],
  chart: [ChartNoAxesCombined, 'Creating chart', 'Reading chart data', 'Drawing chart'],
  dashboard: [ChartNoAxesCombined, 'Creating dashboard', 'Reading data', 'Drawing dashboard'],
  table: [Table2, 'Creating table', 'Reading rows', 'Formatting table'],
  image: [Image, 'Generating image', 'Generating image', 'Loading image'],
  video: [Clapperboard, 'Generating video', 'Generating video', 'Loading video'],
  audio: [AudioLines, 'Generating audio', 'Receiving audio', 'Loading audio'],
  map: [MapPin, 'Preparing map', 'Reading locations', 'Loading map'],
  file: [FileText, 'Creating document', 'Writing document', 'Formatting document'],
  canvas: [PenLine, 'Preparing canvas'],
  search: [Globe, 'Searching the web'],
  think: [Sparkles, 'Thinking'],
  council: [Users, 'Gathering responses'],
  connector: [Wrench, 'Choosing a connector action'],
  normal: [Sparkles, 'Preparing reply'],
};

function Elapsed({ start }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const sec = Math.max(0, Math.floor((now - start) / 1000));
  return (
    <span className="mc-time" aria-hidden="true">
      {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
    </span>
  );
}

function Layers() {
  return (
    <>
      <path stroke="#505955" strokeDasharray="3 5" d="M110 4V135M15 123l172-86M33 37l172 86" />
      {[1, 0, -1].map((i) => (
        <g key={i} transform={`translate(110 ${64 + 26 * i})`}>
          <g className="mc-layer" style={{ '--lift': i * -12 + 'px' }}>
            <path fill="#1c463b" d="M-48 0v11l48 24V24Z" />
            <path fill="#102821" d="M48 0v11L0 35V24Z" />
            <path fill={i === -1 ? '#386d5e' : '#224b40'} d="M0-24 48 0 0 24-48 0Z" />
            <path
              opacity=".48"
              d="M-32 8 16-16M-16 16 32-8M16 16-32-8M32 8-16-16M-16 16v11M16 16v11M-32 8v11M32 8v11"
            />
            {i === -1 && <path fill="#b4f6db" stroke="none" d="M0-8 16 0 0 8-16 0Z" />}
          </g>
        </g>
      ))}
    </>
  );
}

function Connections() {
  const nodes = [
    [22, 75],
    [67, 28],
    [80, 109],
    [119, 64],
    [162, 30],
    [192, 90],
    [145, 111],
  ];
  return (
    <>
      <path
        d="M22 75 67 28 119 64 162 30 192 90 145 111 80 109 22 75M67 28 80 109 119 64 192 90M119 64 145 111"
        stroke="#46685d"
      />
      <path className="mc-trace" d="M22 75 67 28 119 64 162 30 192 90 145 111 80 109 22 75" strokeWidth="2" />
      {nodes.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <circle r={i === 3 ? 14 : 8} fill="#152722" />
          <circle
            className="mc-grow"
            style={{ animationDelay: -i * 0.31 + 's' }}
            r={i === 3 ? 8 : 4}
            fill="currentColor"
            stroke="none"
          />
        </g>
      ))}
    </>
  );
}

function Landscape({ video }) {
  return (
    <>
      <rect x="36" y="24" width="148" height="94" rx="8" fill="#182d29" />
      <circle className="mc-sun" cx="137" cy="55" r="13" fill="#9eedd0" />
      <path fill="#2c6052" d="M37 91 85 50 145 107H37Z" />
      <path fill="#143f32" d="M37 98Q80 71 122 91L158 69 183 87V108H37Z" />
      {video ? (
        <>
          <path d="M37 32h146M37 110h146" strokeDasharray="6 7" strokeWidth="4" className="mc-film" />
          <path fill="#ddfff2" stroke="none" d="M103 58 124 71 103 84Z" />
        </>
      ) : (
        <>
          <path fill="#1b2522" d="M37 99Q87 77 183 100V110Q183 118 175 118H45Q37 118 37 110Z" />
          <path className="mc-scan" stroke="#d1ffeb" d="M29 32H191" />
        </>
      )}
    </>
  );
}

function Drawing({ kind }) {
  if (kind === '3d') return <Layers />;
  if (kind === 'diagram' || kind === 'graph') return <Connections />;
  if (kind === 'image' || kind === 'video') return <Landscape video={kind === 'video'} />;
  if (kind === 'audio')
    return Array.from({ length: 39 }, (_, i) => {
      const h = 10 + Math.abs(Math.sin(i * 0.31) * Math.cos(i * 0.54)) * 78;
      return (
        <rect
          key={i}
          x={13 + i * 5}
          y={70 - h / 2}
          width="3"
          height={h}
          rx="1.5"
          fill="currentColor"
          stroke="none"
          className="mc-wave"
          style={{ animationDelay: -i * 0.073 + 's' }}
        />
      );
    });
  if (kind === 'file' || kind === 'table')
    return (
      <>
        <path fill="#1f3932" d="M73 20h49l25 25v76H73Z" />
        <path d="M122 20v25h25" />
        {[42, 58, 74, 90, 106].map((y, i) => (
          <path
            key={i}
            className="mc-write"
            strokeWidth={i === 0 ? 5 : 3}
            style={{ animationDelay: i * 0.2 + 's' }}
            d={`M87 ${y}h${i === 0 ? 19 : i === 4 ? 28 : 46}`}
          />
        ))}
      </>
    );
  if (kind === 'map')
    return (
      <>
        <path fill="#203e34" d="M42 46 86 29 133 46 178 29V96L133 113 86 96 42 113Z" />
        <path d="M86 29V96M133 46V113M42 85 86 57 133 84 178 55" opacity=".5" />
        <path className="mc-trace" d="M56 92 85 71 122 90 157 67" strokeWidth="2" />
        <path className="mc-sun" fill="#a2efd1" d="M110 72Q78 26 110 26Q142 26 110 72Z" />
        <circle cx="110" cy="42" r="6" fill="#133027" />
      </>
    );
  return (
    <>
      <path d="M26 34H194M26 71H194M26 108H194" stroke="#3a4944" strokeDasharray="3 4" />
      {[26, 42, 30, 62, 50, 76, 58].map((h, i) => (
        <rect
          key={i}
          x={32 + i * 23}
          y={108 - h}
          width="16"
          height={h}
          rx="3"
          fill="#2f6855"
          className="mc-bar"
          style={{ animationDelay: -i * 0.25 + 's' }}
        />
      ))}
      <path className="mc-trace" d="M40 70 63 52 86 64 109 33 132 46 155 18 178 36" strokeWidth="2" />
    </>
  );
}

const Illustration = memo(function Illustration({ kind }) {
  return (
    <div className="mc-drawing" aria-hidden="true">
      <svg
        viewBox="0 0 220 140"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <Drawing kind={kind} />
      </svg>
    </div>
  );
});

function captions(kind, stage, style) {
  const [, title, building, opening] = style;
  switch (stage) {
    case 'planning':
      return ['Choosing a connector action', 'Waiting for the selected model'];
    case 'waiting_for_model':
      return ['Still waiting for the model', 'You can stop this request'];
    case 'opening':
      return [opening || 'Loading preview', 'Preparing preview'];
    case 'building':
      return [building || title, 'Receiving content'];
    case 'exporting':
      return ['Preparing download', 'Formatting file'];
    case 'searching':
      return ['Searching the web', 'Finding sources'];
    case 'reading':
      return ['Reading attachment', 'Processing file'];
    case 'encoding':
      return ['Preparing audio', 'Encoding audio'];
    case 'receiving':
      return ['Receiving audio', 'Reading stream'];
    case 'received':
      return ['Finishing up', 'Response received'];
    case 'generating': {
      if (kind === 'search') return ['Preparing answer'];
      if (kind === 'image' || kind === 'video' || kind === 'audio')
        return [title, 'Request sent to the model'];
      return [title, 'Waiting for model output'];
    }
    default:
      return [title, 'Preparing request'];
  }
}

export function GenerationLoader({ kind, stage, detail, bytes, startedAt }) {
  const style = Object.hasOwn(styles, kind) ? styles[kind] : styles.normal;
  const [Icon, , , opening] = style;
  const [label, hint] = captions(kind, stage, style);
  const subtitle = detail || (bytes > 0 ? Math.ceil(bytes / 1024).toLocaleString() + ' KB received' : hint);
  return (
    <div className={opening ? 'mc-generation' : 'mc-generation mc-compact'} data-generation={kind}>
      {opening && <Illustration kind={kind} />}
      <div className="mc-caption">
        <Icon size={18} aria-hidden="true" />
        <div>
          <div role="status">{label}</div>
          {opening && <div className="mc-detail">{subtitle}</div>}
        </div>
        {startedAt && <Elapsed start={startedAt} />}
      </div>
    </div>
  );
}
