import { useRef, useState } from 'react';
import { motion as Motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { Copy, BookOpen, PanelsTopLeft, Check } from 'lucide-react';
import { appLogos } from '../../utils/appLogos';
import { weeks, counts, line } from './signupSample';

const instructions = 'Summarize the trend, flag one risk and suggest a next step.';

function CopySkill() {
  const [status, setStatus] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(instructions);
      setStatus('Copied');
    } catch {
      setStatus('Select the instructions above to copy them.');
    }
  }
  return (
    <div className="flow-window p-5 sm:p-7">
      <div className="flex items-center gap-3 text-emerald-300 mb-5">
        <BookOpen size={20} /> <code>/weekly-review</code>
      </div>
      <p className="text-xs text-white/60 mb-2">Instructions</p>
      <p className="text-white/90 text-sm sm:text-base mb-4 rounded-lg bg-black/40 p-3 border border-white/10">{instructions}</p>
      <button className="inline-flex gap-2 items-center text-sm text-emerald-300 hover:text-white" onClick={copy}>
        <Copy size={16} /> Copy instructions
      </button>
      <span className="text-sm text-white/70 ml-3" role="status">{status}</span>
    </div>
  );
}

function SheetsPreview() {
  return (
    <div className="flow-window overflow-hidden text-sm">
      <div className="flex items-center gap-2 p-3">
        <img width="20" height="20" src={appLogos.sheets} alt="" />
        Weekly signups
        <span className="ml-auto text-xs text-emerald-300">@Sheets</span>
      </div>
      <table className="w-full tabular-nums text-left text-xs sm:text-sm">
        <thead><tr><th>Week</th><th>Signups</th><th aria-label="Relative volume" /></tr></thead>
        <tbody>
          {weeks.map((week, i) => (
            <tr key={week}>
              <td>{week}</td><td>{counts[i]}</td>
              <td className="w-2/5"><div className="bg-emerald-400 h-2 rounded-sm"
                style={{ width: counts[i] / Math.max(...counts) * 100 + '%' }} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CanvasPreview() {
  return (
    <div className="flow-window p-4 sm:p-5">
      <div className="flex items-center gap-2 text-sm">
        <PanelsTopLeft size={18} /> Review board
        <span className="flex items-center gap-1 ml-auto text-xs text-emerald-300"><Check size={14} /> Saved</span>
      </div>
      <div className="flex items-end gap-2 mt-4">
        <strong className="text-2xl sm:text-3xl">{counts.at(-1)}</strong>
        <span className="text-sm pb-1 text-white/75">signups on {weeks.at(-1)}</span>
      </div>
      <svg viewBox="0 0 460 148" className="w-full text-emerald-300" aria-hidden="true">
        {[32, 76, 120].map(y => <path key={y} d={`M0 ${y}H460`} stroke="#304138" strokeDasharray="4 6" />)}
        <path d={line + 'V140H30Z'} fill="currentColor" opacity=".1" />
        <path d={line} fill="none" stroke="currentColor" strokeWidth="4" />
      </svg>
      <p className="mt-2 border-l-2 border-emerald-400 pl-3 text-sm text-white/80">
        Signups rose by {counts.at(-1) - counts.at(-2)} this week. Check which channel drove the increase.
      </p>
    </div>
  );
}

const steps = [
  {
    id: '01',
    title: 'Connect your data',
    preview: <SheetsPreview />,
    description: 'Choose a model and connect Google Sheets in Apps. Type @ to select Sheets, paste a link and range, then ask for a chart of weekly signups. A CSV upload works too.',
    tags: ['Apps', '@Sheets', 'Files'],
  },
  {
    id: '02',
    title: 'Create a skill',
    preview: <CopySkill />,
    description: 'Open Apps → Skills → New skill. Name it Weekly review and paste the instructions below. Save it, then type /weekly-review in chat with the latest figures.',
    tags: ['Skills', '/weekly-review'],
  },
  {
    id: '03',
    title: 'Save your review',
    preview: <CanvasPreview />,
    description: 'Open the reply as an artifact. Add it to a project canvas beside your chart and save the board. Invite a teammate or branch the chat to explore a different idea.',
    tags: ['Artifacts', 'Canvas', 'Projects'],
  }
];

const StepCard = ({ step }) => (
  <div id={`step-${step.id}`} className="lg:min-h-screen flex items-center justify-center py-12 lg:py-16">
    <Motion.div
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={{ duration: 0.8 }}
      className="max-w-xl w-full min-w-0"
    >
      <div className="mb-4 flex flex-wrap gap-2">
        {step.tags.map(tag => (
          <span key={tag} className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full text-xs text-emerald-200 uppercase tracking-wider">
            {tag}
          </span>
        ))}
      </div>
      <h3 className="text-3xl md:text-5xl font-bold text-white mb-4">
        {step.title}
      </h3>
      <p className="text-base text-white/70 leading-relaxed mb-6">
        {step.description}
      </p>
      <div className="flow-preview">{step.preview}</div>
    </Motion.div>
  </div>
);

export const GrowthProtocol = () => {
  const [current, setCurrent] = useState(0);
  const containerRef = useRef(null);
  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ["start start", "end end"]
  });

  useMotionValueEvent(scrollYProgress, 'change', progress => {
    setCurrent(Math.round(progress * (steps.length - 1)));
  });

  return (
    <section id="workflow" ref={containerRef} className="relative bg-black">
      <div className="container mx-auto px-6 flex">

        {/* Sticky Sidebar */}
        <div className="w-1/3 hidden lg:flex flex-col justify-center h-screen sticky top-0 border-r border-white/5 pl-8">
           <h2 className="text-sm font-mono text-white/65 mb-12 tracking-widest uppercase">
             The Workflow
           </h2>
           <div className="flex flex-col gap-12 relative">
             {/* Progress Line */}
             <div className="absolute left-[7px] top-2 bottom-2 w-[1px] bg-white/10">
                <Motion.div
                  style={{ scaleY: scrollYProgress, transformOrigin: "top" }}
                  className="w-full h-full bg-emerald-500"
                />
             </div>

             {steps.map((step, index) => (
               <a key={step.id} href={`#step-${step.id}`} aria-current={index === current ? 'step' : undefined}
                 className="group relative pl-8 flex items-center gap-4 text-white/45 hover:text-white aria-[current=step]:text-emerald-300 transition-colors">
                 <span className="absolute left-0 w-4 h-4 bg-black border border-current rounded-full group-aria-[current=step]:bg-emerald-300" />
                 <span className="text-5xl font-bold">{step.id}</span>
                 <span className="text-sm">{step.title}</span>
               </a>
             ))}
           </div>
        </div>

        {/* Scrollable Content */}
        <div className="w-full min-w-0 lg:w-2/3 lg:pl-20">
          {steps.map(step => (
            <StepCard key={step.id} step={step} />
          ))}
        </div>

      </div>
    </section>
  );
};
