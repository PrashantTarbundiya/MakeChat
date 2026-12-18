import { useEffect, useRef } from 'react';
import { equationBody } from '../utils/answerMath.js';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export default function MathBlock({ math, inline }) {
  const container = useRef(null);
  useEffect(() => {
    const element = container.current;
    try {
      katex.render(equationBody(math), element, {
        throwOnError: true, displayMode: !inline, trust: false, maxExpand: 1000, maxSize: 20,
      });
    } catch {
      element.textContent = math;
    }
  }, [math, inline]);
  return <span ref={container} className={inline ? 'inline-block max-w-full overflow-x-auto align-middle' : 'block max-w-full overflow-x-auto text-base'} />;
}
