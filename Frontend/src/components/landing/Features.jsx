import { useRef, useState } from 'react';
import { motion as Motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import {
  ArrowUpRight, AudioLines, BookOpen, Box, Brain, ChartLine, Code2, FileText, FolderOpen,
  Globe, History, Layers, MapPin, Mic, MonitorDown, Network, Plug, Users, Workflow, X,
} from 'lucide-react';
import { ChartPreview } from './ChartPreview';

const groups = [
  {
    id: 'chat',
    label: 'Chat',
    cards: [
      [Brain, 'Multi-model chat', 'Switch between ten models or compare replies with LLM Council.'],
      [Globe, 'Web research', 'Search live pages and check the sources behind a report.'],
      [Plug, 'Apps and MCP', 'Select an app with @, review actions or add an MCP server.'],
      [BookOpen, 'Reusable skills', 'Save instructions or import Markdown, then run a skill with /.'],
      [History, 'Context and memory', 'Check context usage, branch a reply or start a temporary chat.'],
      [ChartLine, 'Interactive charts', 'Plot data from a CSV or Google Sheets.'],
    ],
  },
  {
    id: 'workspace',
    label: 'Workspace',
    cards: [
      [FolderOpen, 'Projects and artifacts', 'Save project notes, edit replies and preview Markdown or HTML.'],
      [Layers, 'Canvas', 'Arrange notes, files and charts on a board you can reopen.'],
      [Box, '3D studio', 'Edit shapes, inspect molecules and open saved scenes full screen.'],
      [Code2, 'Code runner', 'Run JavaScript or a subset of Python in your browser.'],
      [Workflow, 'Tasks and workflows', 'Chain up to six steps, follow background jobs and check usage.'],
      [Users, 'Team projects', 'Invite teammates to edit shared work while keeping chats private.'],
    ],
  },
  {
    id: 'studio',
    label: 'Creative studio',
    cards: [
      [AudioLines, 'Image, video and audio', 'Generate images, video or speech with a supported model.'],
      [Mic, 'Voice input', 'Dictate a question and review the text before sending it.'],
      [Network, 'Diagrams and graphs', 'Create flowcharts or explore related work in Knowledge.'],
      [MapPin, 'Interactive maps', 'Find places and explore map markers inside a reply.'],
      [FileText, 'Documents and exports', 'Analyze uploads and download documents, spreadsheets or code.'],
      [MonitorDown, 'Install MakeChat', 'Launch chat from your home screen or desktop on supported devices.'],
    ],
  },
];

function FeatureCard({ card, preview }) {
  const [Icon, title, text] = card;
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotateX = useTransform(useSpring(y), [-0.5, 0.5], [5, -5]);
  const rotateY = useTransform(useSpring(x), [-0.5, 0.5], [-5, 5]);

  function tilt(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    x.set((e.clientX - rect.left) / rect.width - 0.5);
    y.set((e.clientY - rect.top) / rect.height - 0.5);
  }

  return (
    <Motion.article
      onMouseMove={reduce ? undefined : tilt}
      onMouseLeave={() => { x.set(0); y.set(0); }}
      style={{ rotateX, rotateY, transformPerspective: 900 }}
      className="group flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-3 md:p-5 lg:p-6 hover:bg-emerald-400/[.07] hover:border-emerald-400/30 transition-colors"
    >
      <span className="shrink-0 grid place-items-center size-9 md:size-10 rounded-xl text-emerald-400 bg-emerald-400/10 border border-emerald-400/15 shadow-[0_0_16px_rgba(16,185,129,0.12)] motion-safe:group-hover:scale-110 transition-transform">
        <Icon size={20} aria-hidden="true" />
      </span>
      <div>
        <h3 className="font-semibold text-base lg:text-lg">{title}</h3>
        <p className="mt-1 text-[13px] md:text-sm text-white/65 leading-snug">{text}</p>
        {Icon === ChartLine && (
          <button className="mt-1 inline-flex items-center gap-1 text-sm text-emerald-300 hover:text-white"
            aria-haspopup="dialog" onClick={preview}>
            Try the chart <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        )}
      </div>
    </Motion.article>
  );
}

export function Features() {
  const [selected, setSelected] = useState(0);
  const chart = useRef(null);
  const reduce = useReducedMotion();

  function navigateTabs(event) {
    const next = {
      ArrowRight: (selected + 1) % groups.length,
      ArrowLeft: (selected + groups.length - 1) % groups.length,
      Home: 0,
      End: groups.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
  }

  return (
    <section id="features" aria-labelledby="features-heading" className="bg-black py-12 md:py-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5 mb-6">
          <h2 id="features-heading" className="text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight">
            INTELLIGENCE <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-200 to-emerald-500">UNLEASHED</span>
          </h2>
          <div role="tablist" aria-label="Explore features" onKeyDown={navigateTabs}
            className="flex self-start xl:self-auto max-w-full bg-white/5 border border-white/10 rounded-full p-1">
            {groups.map(({ id, label }, index) => (
              <button key={id} id={'tab-' + id} role="tab" aria-selected={selected === index}
                aria-controls={'panel-' + id} tabIndex={selected === index ? 0 : -1}
                className="px-2 min-[360px]:px-3 sm:px-5 py-2.5 text-xs sm:text-sm font-medium rounded-full text-white/70 hover:text-white aria-selected:text-black aria-selected:bg-emerald-300 transition-colors"
                onClick={() => setSelected(index)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {groups.map(({ id, cards }, index) => (
          <div key={id} role="tabpanel" id={'panel-' + id} aria-labelledby={'tab-' + id}
            hidden={selected !== index} tabIndex={0}>
            {selected === index && (
              <Motion.div initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }} className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 md:gap-4">
                {cards.map(card => (
                  <FeatureCard key={card[1]} card={card} preview={() => chart.current.showModal()} />
                ))}
              </Motion.div>
            )}
          </div>
        ))}
        <dialog ref={chart} aria-labelledby="chart-heading" data-lenis-prevent
          className="m-auto w-[min(92vw,560px)] rounded-3xl border border-white/15 bg-neutral-950 text-white p-4 sm:p-6 backdrop:bg-black/80">
          <div className="flex justify-between items-center gap-3">
            <h3 id="chart-heading" className="font-semibold text-lg">Interactive charts</h3>
            <button aria-label="Close chart" className="p-2 rounded-full hover:bg-white/10" onClick={() => chart.current.close()}>
              <X size={20} />
            </button>
          </div>
          <p className="text-white/70 text-sm">Select a week to compare signups, or switch chart types.</p>
          <ChartPreview />
        </dialog>
      </div>
    </section>
  );
}
