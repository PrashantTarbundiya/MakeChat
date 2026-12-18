import { Navbar } from '../components/landing/Navbar';
import { Hero } from '../components/landing/Hero';
import { Features } from '../components/landing/Features';
import { Footer } from '../components/landing/Footer';
import { LogoTicker } from '../components/landing/LogoTicker';
import { Stats } from '../components/landing/Stats';
import { GrowthProtocol } from '../components/landing/GrowthProtocol';
import { Outputs, CallToAction } from '../components/landing/Outputs';
import { FAQ } from '../components/landing/FAQ';

import { SmoothScroll } from '../components/landing/SmoothScroll';
import { Spotlight } from '../components/landing/Spotlight';
import { MotionConfig, useReducedMotion } from 'framer-motion';
import '../components/landing/landing.css';

const LandingPage = () => {
  const reduce = useReducedMotion();
  return (
    <MotionConfig reducedMotion="user">
      <SmoothScroll>
        <div id="top" className="mc-classic bg-black text-white min-h-screen selection:bg-emerald-500/30 font-inter">
          {!reduce && <Spotlight />}
          <Navbar />
          <main>
            <Hero />
            <Stats />
            <LogoTicker />
            <Features />
            <GrowthProtocol />
            <Outputs />
            <FAQ />
            <CallToAction />
          </main>
          <Footer />
        </div>
      </SmoothScroll>
    </MotionConfig>
  );
};

export default LandingPage;
