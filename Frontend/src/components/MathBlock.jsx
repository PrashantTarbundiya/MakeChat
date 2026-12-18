import { memo } from 'react';
import { equationBody } from '../utils/answerMath.js';
import katex from 'katex';
import 'katex/dist/katex.min.css';

export default memo(function MathBlock({ math, inline }) {
  const renderMath = (element) => {
    if (!element) return;
    try {
      katex.render(equationBody(math), element, {
        throwOnError: true, displayMode: !inline, trust: false, maxExpand: 1000, maxSize: 20,
      });
    } catch {
      element.textContent = math;
    }
  };
  return <span ref={renderMath} className={inline ? 'inline-block max-w-full overflow-x-auto align-middle' : 'block max-w-full overflow-x-auto text-base'} />;
});
