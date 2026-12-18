import { useState, useEffect } from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { Menu, X, MessageSquarePlus } from 'lucide-react';

const navLinks = [
  { name: 'APPS', href: '#apps' },
  { name: 'FEATURES', href: '#features' },
  { name: 'WORKFLOW', href: '#workflow' },
  { name: 'MODELS', href: '#models' },
  { name: 'FAQ', href: '#faq' },
];

export const Navbar = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const navigate = useNavigate();

  const [active, setActive] = useState('');

  useEffect(() => {
    const sections = navLinks.map(({ href }) => document.getElementById(href.slice(1))).filter(Boolean);
    let frame = 0;

    function update() {
      frame = 0;
      const threshold = Math.min(200, window.innerHeight * 0.25);
      const current = sections.findLast(section => section.getBoundingClientRect().top <= threshold);
      setActive(current ? '#' + current.id : '');
      setIsScrolled(window.scrollY > 20);
    }

    function scheduleUpdate() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    // The landing route can mount after the browser has tried to resolve a deep link.
    const target = sections.find(section => '#' + section.id === window.location.hash);
    target?.scrollIntoView({ block: 'start', behavior: 'instant' });
    scheduleUpdate();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, []);

  return (
    <>
      <Motion.nav layoutRoot
        initial={{ y: -80 }}
        animate={{ y: 0 }}
        className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-300 ${
          isScrolled ? 'bg-black/80 backdrop-blur-md py-4' : 'bg-transparent py-6'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 flex justify-between items-center">
          {/* Logo */}
          <a className="flex items-center gap-2 group" href="#top">
             <img
               src="/makechat.png"
               alt=""
               className="w-10 h-10 rounded-full shadow-[0_0_15px_rgba(16,185,129,0.3)] transition-transform duration-300 group-hover:scale-110"
             />
             <span className="text-xl font-bold tracking-wider text-white">MAKECHAT</span>
          </a>

          {/* Desktop Nav */}
          <div className="hidden lg:flex items-center gap-8">
            <div className="flex items-center gap-1 bg-white/5 rounded-full p-1 border border-white/10 backdrop-blur-sm">
              {navLinks.map((link) => (
                <a
                  key={link.name}
                  href={link.href}
                  aria-current={active === link.href ? 'location' : undefined}
                  className="relative rounded-full text-white/65 hover:text-white aria-[current=location]:text-emerald-200 text-xs font-medium tracking-widest px-4 py-2 transition-colors"
                >
                  {active === link.href && (
                    <Motion.span layoutId="landing-nav-active" aria-hidden="true"
                      transition={{ type: 'spring', stiffness: 440, damping: 36 }}
                      className="absolute inset-0 rounded-full bg-emerald-400/15 border border-emerald-400/40" />
                  )}
                  <span className="relative">{link.name}</span>
                </a>
              ))}
            </div>
          </div>

          {/* CTA Button */}
          <div className="hidden lg:block">
            <button
              onClick={() => navigate('/chat')}
              className="bg-white text-black px-6 py-2.5 rounded-lg text-sm font-semibold hover:bg-gray-200 transition-colors flex items-center gap-2"
            >
              START CHATTING <MessageSquarePlus className="w-4 h-4" />
            </button>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            aria-label="Open menu" aria-expanded={mobileMenuOpen}
            className="lg:hidden text-white"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu className="w-6 h-6" />
          </button>
        </div>
      </Motion.nav>

      {/* Mobile Menu Overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <Motion.div
            initial={{ opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: '100%' }}
            role="dialog" aria-label="Navigation"
            onKeyDown={e => { if (e.key === 'Escape') setMobileMenuOpen(false); }}
            className="fixed inset-0 z-[60] bg-black flex flex-col p-6 overflow-y-auto"
          >
            <div className="flex justify-between items-center mb-12">
              <span className="text-xl font-bold tracking-wider text-white">MAKECHAT</span>
              <button autoFocus aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} className="text-white/70 hover:text-white">
                <X className="w-8 h-8" />
              </button>
            </div>

            <div className="flex flex-col gap-4 items-center">
              {navLinks.map((link) => (
                <a
                  key={link.name}
                  href={link.href}
                  aria-current={active === link.href ? 'location' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-5 py-2 rounded-full text-xl tracking-widest text-white/80 hover:text-white aria-[current=location]:bg-emerald-400/15 aria-[current=location]:text-emerald-200 transition-colors"
                >
                  {link.name}
                </a>
              ))}
              <button
                onClick={() => {
                  navigate('/chat');
                  setMobileMenuOpen(false);
                }}
                className="mt-8 bg-white text-black px-8 py-3 rounded-full text-lg font-bold w-full"
              >
                START CHATTING
              </button>
            </div>
          </Motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
