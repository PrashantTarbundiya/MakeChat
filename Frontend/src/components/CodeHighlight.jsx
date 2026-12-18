import Prism from 'react-syntax-highlighter/dist/esm/prism-async-light';
import theme from 'react-syntax-highlighter/dist/esm/styles/prism/vsc-dark-plus';

// The async build uses canonical grammar names until that grammar is loaded.
const aliases = {
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  ts: 'typescript',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  md: 'markdown',
  yml: 'yaml',
  rb: 'ruby',
  rs: 'rust',
  'c++': 'cpp',
  'c#': 'csharp',
  cs: 'csharp',
  ps1: 'powershell',
  dockerfile: 'docker',
  'objective-c': 'objectivec',
};

export default function CodeHighlight({ language, ...props }) {
  const name = language.toLowerCase();
  const grammar = Object.hasOwn(aliases, name) ? aliases[name] : name;
  return <Prism {...props} style={theme} language={grammar} />;
}
