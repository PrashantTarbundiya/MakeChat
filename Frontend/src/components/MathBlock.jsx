import { useEffect, useRef } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export default function MathBlock({ math, inline }) {
  const container = useRef(null);
  useEffect(() => {
    const element = container.current;
    try {
      katex.render(math, element, { throwOnError: false, displayMode: !inline, trust: false });
    } catch {
      element.textContent = math;
    }
  }, [math, inline]);
  return <span ref={container} className={inline ? undefined : 'block overflow-x-auto text-xl'} />;
}
