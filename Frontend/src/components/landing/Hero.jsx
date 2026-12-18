import { motion as Motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { MessageSquarePlus } from 'lucide-react';

export const Hero = () => {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();

  // Parallax effects
  const y1 = useTransform(scrollY, [0, 500], [0, -100]);
  const y2 = useTransform(scrollY, [0, 500], [0, -150]);
  const glowOpacity = useTransform(scrollY, [0, 300], [1, 0.5]);
  const scale = useTransform(scrollY, [0, 300], [1, 0.95]);

  return (
    <section className="relative min-h-[100svh] w-full flex items-center justify-center overflow-hidden pt-24 pb-10">

      {/* Background Glows */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-emerald-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute top-0 left-0 w-full h-full bg-[radial-gradient(circle_at_center,transparent_0%,black_100%)] z-10 pointer-events-none" />

      <div className="relative z-20 container mx-auto px-4 flex flex-col items-center justify-center h-full">

        {/* Chat shortcuts */}
        <Motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="absolute left-6 top-1/3 hidden lg:block"
        >
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-white/60 tracking-[0.2em]">CUSTOM SKILLS</span>
            <span className="text-xs text-white/80 font-mono">/weekly-review</span>
          </div>
        </Motion.div>

        <Motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="absolute right-6 top-1/3 hidden lg:block text-right"
        >
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-white/60 tracking-[0.2em]">CONNECTED APPS</span>
            <span className="text-xs text-emerald-400 font-mono flex items-center gap-2 justify-end">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              @Sheets
            </span>
          </div>
        </Motion.div>

        {/* Central Graphic Container */}
        <div className="relative w-full max-w-5xl hero-orbit flex items-center justify-center">

          {/* The Ring */}
          <Motion.div
            style={{ scale, opacity: glowOpacity }}
            animate={reduce ? undefined : { rotate: 360 }}
            transition={{ duration: 40, repeat: Infinity, ease: "linear" }}
            className="absolute size-[var(--orbit)] rounded-full border border-white/5 shadow-[0_0_100px_rgba(16,185,129,0.2)]"
          >
            {/* Orbital elements */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1.5 w-3 h-3 bg-emerald-500/80 rounded-full shadow-[0_0_20px_#10b981]" />
            <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1.5 w-3 h-3 bg-white/50 rounded-full" />
            <div className="absolute left-0 top-1/2 -translate-x-1.5 -translate-y-1/2 w-2 h-8 bg-emerald-500/20 rounded-full blur-sm" />
          </Motion.div>

          {/* Inner Ring */}
          <Motion.div
            style={{ scale, opacity: glowOpacity }}
            animate={reduce ? undefined : { rotate: -360 }}
            transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
            className="absolute size-[calc(var(--orbit)*0.7)] rounded-full border border-dashed border-white/10"
          />

          {/* Main Title */}
          <h1 className="relative z-30 text-center flex flex-col items-center justify-center pointer-events-none select-none mix-blend-difference">
            <Motion.span
              style={reduce ? undefined : { y: y1 }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="hero-title font-bold tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-white via-white to-white/40 leading-none mb-2 md:mb-4"
            >
              UNIFIED AI
            </Motion.span>
            <Motion.span
              style={reduce ? undefined : { y: y2 }}
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.8, delay: 0.2, ease: "easeOut" }}
              className="hero-title font-bold tracking-tighter text-transparent bg-clip-text bg-gradient-to-t from-white via-white to-white/40 leading-none"
            >
              INTELLIGENCE
            </Motion.span>
          </h1>
        </div>

        {/* Subtitle */}
        <Motion.p
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.6 }}
          className="relative z-30 text-white/75 text-center max-w-xl mx-auto text-sm md:text-lg leading-relaxed mt-6 text-balance"
        >
          Switch between AI models, connect your apps and run custom skills. Save charts, code and 3D scenes in your workspace.
        </Motion.p>

        {/* Mobile CTA Button */}
        <Motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.8 }}
          className="relative z-30 mt-8 lg:hidden"
        >
          <button
            onClick={() => navigate('/chat')}
            className="bg-white text-black px-8 py-3 rounded-full text-base font-bold hover:bg-gray-200 transition-colors flex items-center gap-2 shadow-[0_0_20px_rgba(255,255,255,0.3)]"
          >
            START CHATTING <MessageSquarePlus className="w-5 h-5" />
          </button>
        </Motion.div>

        <a href="#apps" className="mt-8 hidden lg:flex flex-col items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-white/60 hover:text-emerald-300 transition-colors">
          Explore apps
          <span className="w-px h-8 bg-gradient-to-b from-emerald-300/60 to-transparent" />
        </a>
      </div>
    </section>
  );
};
