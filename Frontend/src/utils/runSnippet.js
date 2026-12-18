// Execute only after Run. An opaque-origin iframe owns a disposable worker.
// Code crosses via postMessage and never enters the parent document's markup.
const frameSource = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; connect-src 'none'">
<script>
onmessage=e=>{
 if(e.source!==parent)return;
 const url=URL.createObjectURL(new Blob([e.data.program],{type:'text/javascript'}));
 const worker=new Worker(url);
 function finish(text){worker.terminate();URL.revokeObjectURL(url);parent.postMessage(String(text).slice(0,30000),'*')}
 worker.onerror=e=>finish(e.message||'Worker failed');
 worker.onmessage=e=>finish(e.data);
 worker.postMessage(e.data.code);
 setTimeout(()=>finish('Execution timed out.'),4000);
};
</script>`;

export async function runSnippet(language, code) {
  let runtime = '';
  if (language === 'python') {
    const [sk, lib] = await Promise.all([
      import('skulpt/dist/skulpt.min.js?raw'),
      import('skulpt/dist/skulpt-stdlib.js?raw'),
    ]);
    runtime = sk.default + '\n;' + lib.default + '\n;';
  }
  const program =
    runtime +
    `
 self.onmessage=async ({data})=>{
 let output='';
 const emit=value=>{output=(output+String(value)).slice(0,30000)};
 try{
 if(typeof Sk!=='undefined'){
 Sk.configure({output:emit,read:file=>{const src=Sk.builtinFiles.files[file];if(!src)throw Error('Unsupported module');return src},__future__:Sk.python3,execLimit:3000});
 await Sk.misceval.asyncToPromise(()=>Sk.importMainWithBody('<input>',false,data,true));
 }else{
 const result=Function('console','"use strict";\\n'+data)({log:(...args)=>emit(args.join(' ')+'\\n')});
 if(result!==undefined)emit(JSON.stringify(result));
 }
 self.postMessage(output||'Finished without output.');
 }catch(e){self.postMessage(String(e))}
 };`;
  return new Promise((resolve) => {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.setAttribute('sandbox', 'allow-scripts');
    const finish = (text) => {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      resolve(text);
    };
    function receive(e) {
      if (e.source === frame.contentWindow && typeof e.data === 'string') finish(e.data.slice(0, 30000));
    }
    const timer = setTimeout(() => finish('Execution timed out.'), 6000);
    window.addEventListener('message', receive);
    frame.onload = () => frame.contentWindow.postMessage({ program, code }, '*');
    frame.srcdoc = frameSource;
    document.body.append(frame);
  });
}
