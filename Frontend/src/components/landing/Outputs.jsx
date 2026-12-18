import { usePwaInstall } from '../../utils/pwa';
import { Link } from 'react-router-dom';
import { motion as Motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

import openai from '../../assets/models/openai.svg';
import claude from '../../assets/models/claude-color.svg';
import gemini from '../../assets/models/gemini-color.svg';
import deepseek from '../../assets/models/deepseek-color.svg';

const outputs = [
  { id: '01', title: 'GPT OSS', category: 'OpenAI', logo: openai, accent: '52 211 153', angle: 28 },
  { id: '02', title: 'Claude Opus 4.5', category: 'Anthropic', logo: claude, accent: '242 127 83', angle: -18 },
  { id: '03', title: 'Gemini Pro', category: 'Google', logo: gemini, accent: '157 128 255', angle: 55 },
  { id: '04', title: 'DeepSeek V4 Flash', category: 'DeepSeek', logo: deepseek, accent: '64 141 255', angle: -42 },
];

const ModelCard = ({ output }) => {
  const x = useMotionValue(0);
  const y = useMotionValue(0);

  const rotateX = useTransform(useSpring(y), [-0.5, 0.5], ["7deg", "-7deg"]);
  const rotateY = useTransform(useSpring(x), [-0.5, 0.5], ["-7deg", "7deg"]);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = (e.clientX - rect.left) / rect.width - 0.5;
    const yPct = (e.clientY - rect.top) / rect.height - 0.5;
    x.set(xPct);
    y.set(yPct);
  };

  const handleMouseLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <Motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      whileInView={{ opacity: 1, scale: 1 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
      className="group relative h-[260px] md:h-[320px] w-full overflow-hidden rounded-2xl border border-white/5 bg-white/5 perspective-1000"
    >
      <div className="model-art" aria-hidden="true" style={{ '--accent': output.accent }}>
        <svg viewBox="0 0 480 320" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor">
          {Array.from({ length: 12 }, (_, i) => (
            <ellipse key={i} cx="240" cy="160" rx={122 + i * 14} ry={68 + i * 5}
              transform={`rotate(${output.angle + i * 5} 240 160)`} opacity={0.38 - i * 0.022} />
          ))}
        </svg>
        <img src={output.logo} alt="" width="88" height="88" className={output.logo === openai ? 'invert' : ''} />
      </div>

      {/* Content */}
      <div style={{ transform: "translateZ(30px)" }} className="absolute inset-0 p-5 sm:p-7 flex flex-col justify-between z-20">
         <div className="flex justify-between items-start">
            <span className="px-3 py-1 text-xs border border-white/20 rounded-full text-white/60 uppercase tracking-widest backdrop-blur-md bg-black/50">
               {output.category}
            </span>
            <span className="font-mono text-white/40">/{output.id}</span>
         </div>

         <div>
            <h3 className="text-2xl lg:text-3xl font-bold text-white mb-2 group-hover:translate-x-2 transition-transform duration-300 drop-shadow-xl">
               {output.title}
            </h3>
            <div className="h-px w-full bg-white/20 origin-left scale-x-0 group-hover:scale-x-100 transition-transform duration-500 shadow-[0_0_10px_white]" />
         </div>
      </div>
    </Motion.div>
  );
}

export const Outputs = () => {
  return (
    <section id="models" className="py-16 bg-black">
      <div className="container mx-auto px-6">
        <div className="mb-8">
           <h2 className="text-sm font-mono text-white/65 mb-4 tracking-[0.2em] uppercase">
             Featured Models
           </h2>
           <div className="h-px w-full bg-white/10" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {outputs.map(output => (
            <ModelCard key={output.id} output={output} />
          ))}
        </div>
      </div>
    </section>
  );
};

export function CallToAction() {
  const { canInstall, installApp } = usePwaInstall();
  return (
    <section id="get-started" className="py-16 bg-black">
      <div className="container mx-auto px-6">
        <div className="flex flex-col items-center justify-center text-center relative py-20 overflow-hidden rounded-3xl border border-white/10 bg-white/5">
           <div className="absolute inset-0 bg-emerald-500/10 blur-[100px]" />
           <h2 className="text-4xl sm:text-6xl lg:text-8xl font-bold text-white mb-8 relative z-10">
             READY TO <span className="text-emerald-500">CHAT?</span>
           </h2>
           <div className="relative z-10 flex items-center justify-center gap-4 flex-wrap">
             <Link to="/chat" className="px-8 py-4 bg-white text-black text-base font-bold rounded-full hover:scale-105 transition-transform">
               START CHATTING
             </Link>
             {canInstall && (
               <button onClick={installApp} className="px-8 py-4 rounded-full border border-emerald-400/50 text-emerald-300 hover:bg-emerald-500/10 transition-colors">
                 Install MakeChat
               </button>
             )}
           </div>
        </div>
      </div>
    </section>
  );
};
