import { lazyFeature } from './utils/lazyFeature.jsx';
import { GenerationLoader } from './components/GenerationLoader';
import { livePresentation, replyActivity } from './utils/generationProgress';
import { answerText } from './utils/replyFiles.js';
import { saveChat } from './utils/chatRequests';
import { artifactFrom,branchMessages,workspace } from './utils/workspace';
import { PanelsTopLeft, Ghost } from 'lucide-react';
import { ContextMeter } from './components/ContextMeter';
import React from "react";
import { useExtensions } from './useExtensions';
import { ToolExecutionView } from './components/ToolExecutionView';
import { PromptInputBox } from "@/components/ui/ai-prompt-box";
import { MessageBubble } from "@/components/MessageBubble";
import { MessageActions } from "@/components/MessageActions";
import { EditMessage } from "@/components/EditMessage";
import { CanvasView } from "@/components/CanvasView";
import { ThinkingView } from "@/components/ThinkingView";
import { SearchView } from "@/components/SearchView";
import { Sidebar } from "@/components/Sidebar";
import { Settings } from "@/components/Settings";
import { Header } from "@/components/Header";
import { QueryOutline } from "@/components/QueryOutline";
import { Spotlight } from "@/components/landing/Spotlight";
import { useState, useRef, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { motion as Motion } from "framer-motion";
import { Code2, Palette, Lightbulb, FileText, Sparkles } from "lucide-react";

import toast from 'react-hot-toast';
import { connection } from "@/utils/apiFetch";
import { useConversation } from './useConversation';

const Workspace = lazyFeature(()=>import('./components/Workspace'), 'Workspace', { overlay: true });
const ExtensionsModal = lazyFeature(() => import('./components/ExtensionsModal'), 'Apps', { overlay: true });

// Streaming updates only redraw this subtree, independent of conversation length.
function LiveReply({ run, connectivity }) {
  const { content, thinking, toolCalls, progress, thinkingMs } = React.useSyncExternalStore(
    run.subscribe, run.getSnapshot
  );
  const { kind, text, stage, detail } = livePresentation(run.kind, content, progress);
  React.useEffect(() => {
    if (kind === '3d') import('./components/ThreeView').catch(() => {});
    if (kind === 'graph' || kind === 'chart') import('./components/Charts').catch(() => {});
  }, [kind]);
  const activity = replyActivity({ kind }, thinking, toolCalls, connectivity);
  const reasoning = activity === 'thinking';
  return (
    <div className="flex flex-col gap-2 w-full min-w-0">
      <ToolExecutionView calls={toolCalls} />
      {(reasoning || thinking) && (
        <ThinkingView key={reasoning ? 'active' : 'done'} content={thinking} isLoading={reasoning}
          stage={stage} startedAt={run.startedAt} duration={thinkingMs} />
      )}
      {text && (
        <div className="max-w-[95%]">
          {run.mode === 'search' ? <SearchView content={text} isLoading />
            : <MessageBubble content={text} role="assistant" streaming />}
        </div>
      )}
      {activity === 'generation' && (
        <GenerationLoader kind={kind} stage={stage} detail={detail} bytes={progress?.bytes} startedAt={run.startedAt} />
      )}
    </div>
  );
}

function App({ user, isShared = false }) {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const [options,setOptions] = useState({fallback:false,recall:false});
  const ext = useExtensions(chatId,user,isShared);
  const [panel,setPanel]=useState(null);
  useEffect(()=>{
    if(!ext.signedIn || isShared) return;
    const controller=new AbortController();
    let timer;
    let previous=new Set();
    let inFlight=false;
    async function watch(){
      if(inFlight) return;
      inFlight=true;
      clearTimeout(timer);
      try{
        const jobs=await workspace('/jobs',null,'GET',controller.signal);
        if(!Array.isArray(jobs)||controller.signal.aborted)return;
        for(const row of jobs){
          if(previous.has(row._id) && ['completed','failed'].includes(row.status)){
            toast(row.status==='completed'?'Task ready in Workspace → Tasks':'Task failed. See Workspace → Tasks.');
          }
        }
        previous=new Set(jobs.filter(row=>['running','queued'].includes(row.status)).map(row=>row._id));
      }catch{/* The task list also refreshes when opened. */}
      finally{
        inFlight=false;
        if(previous.size&&!controller.signal.aborted)timer=setTimeout(watch,10000);
      }
    }
    window.addEventListener('makechat-task',watch);
    return ()=>{clearTimeout(timer);controller.abort();window.removeEventListener('makechat-task',watch)};
  },[ext.signedIn,isShared]);
  const { temporary,projectId,messages, run, opening, send, selectVersion, revision, active, discard, stop, decide } = useConversation(user, isShared, ext.requestPrefs, options);
  const isLoading = !!run || opening;
  const connectivity = React.useSyncExternalStore(connection.subscribe, connection.snapshot);
  const reconnecting = connectivity === 'offline' || connectivity === 'database';
  const [recovery,setRecovery] = useState(0);
  const retryConnection = async () => {
    try {
      await connection.wait();
      setRecovery(value => value + 1);
      ext.refresh();
    } catch { /* The connection banner stays available for another attempt. */ }
  };
  const currentChatId = chatId || null;
  const [selectedModel, setSelectedModel] = useState('nemotron-super');
  const [editingIndex, setEditingIndex] = useState(null);
  const [editText, setEditText] = useState('');
  const [copiedIndex, setCopiedIndex] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(window.innerWidth >= 1024);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const lastUserMessageRef = useRef(null);
  const messageRefs = useRef({});

  useEffect(() => {
    if (run && messages.at(-1)?.role === 'user') {
      lastUserMessageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [run, messages]);

  const handleScrollToMessage = (index) => {
    const el = messageRefs.current[index];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Flash highlight
      el.classList.add('ring-1', 'ring-emerald-500/50', 'bg-emerald-500/5', 'rounded-xl');
      setTimeout(() => {
        el.classList.remove('ring-1', 'ring-emerald-500/50', 'bg-emerald-500/5', 'rounded-xl');
      }, 1500);
    }
  };

  const handleSendMessage = (message, files, model) => {
    if (isLoading) return;
    setEditingIndex(null);
    setSelectedModel(model);
    return send(message, files, model);
  };

  async function branch(i){
    try{
      const copied=branchMessages(messages,i);
      const chat=await saveChat(null,copied,undefined,false,{projectId,parentId:chatId,title:'Branch · '+copied[0].content.slice(0,40)});
      navigate('/chat/'+chat._id);
    }catch{toast.error('Could not save branch.');}
  }
  const handleRegenerate = () => {
    const previous = messages.at(-1);
    const question = messages.at(-2);
    if (previous?.role !== 'assistant' || question?.role !== 'user') return;
    send(question.content, [], previous.model || selectedModel, { previous });
  };

  const handleEdit = (index) => {
    setEditingIndex(index);
    setEditText(messages[index].content);
  };

  const handleSaveEdit = (editIndex) => {
    if (!editText.trim() || isLoading) return;
    setEditingIndex(null);
    send(editText, [], selectedModel, { editIndex });
  };

  const handleCopy = (text, index) => {
    const cleanText = text.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    navigator.clipboard.writeText(cleanText);
    setCopiedIndex(index);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  const handleNewChat = () => {
    if (!user || user.id === 'guest' || !localStorage.getItem('token')) {
      window.location.href = '/login';
      return;
    }
    setEditingIndex(null);
    if (!currentChatId && !isShared && !temporary && !projectId) discard('');
    else navigate('/chat', { replace: true });
  };

  const handleSelectChat = (id) => {
    const prefixes = { 'mode-diagram': '[Diagram: ', 'mode-map': '[Map: ', 'mode-3d': '[3D: ', 'mode-file': '[File:docx] ' };
    if (Object.hasOwn(prefixes, id)) {
      setSidebarOpen(false);
      window.dispatchEvent(new CustomEvent('inject-prompt', { detail: prefixes[id] }));
    } else if (['bytez-image', 'bytez-video', 'bytez-audio', 'bytez-music', 'flux-tts', 'llm-council'].includes(id)) {
      handleNewChat();
      setSelectedModel(id);
    } else {
      setEditingIndex(null);
      navigate(`/chat/${id}`, { replace: true });
    }
  };

  const handleShareCurrentChat = async () => {
    if (!currentChatId || user?.id === 'guest') {
      toast.error('You need an account to share chats');
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`${import.meta.env.VITE_API_URL}/api/chat/${currentChatId}/share`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        const shareUrl = `${window.location.origin}/share/${data.shareToken}`;
        if (navigator.share) {
          await navigator.share({ url: shareUrl, title: 'Check out this MakeChat conversation' });
        } else {
          navigator.clipboard.writeText(shareUrl);
          toast.success('Share link copied to clipboard!');
        }
      } else {
        toast.error('Failed to share chat');
      }
    } catch (error) {
      console.error('Share failed:', error);
      toast.error('Share failed');
    }
  };

  return (
    <div className="flex w-full h-screen bg-black overflow-hidden relative">
      <Spotlight />

      <Header 
        sidebarOpen={sidebarOpen} 
        setSidebarOpen={setSidebarOpen} 
        currentChatId={currentChatId}
        onShare={handleShareCurrentChat}
      >
        {ext.signedIn && !isShared && <>
          {temporary ? <button className="text-sm flex items-center gap-1 text-emerald-300 p-2" title="End temporary chat" onClick={handleNewChat}><Ghost size={16}/>Temporary<span className="hidden sm:inline"> · End</span></button> :
          <button aria-label="Workspace" className="text-sm flex items-center gap-2 text-zinc-300 hover:text-emerald-300 hover:bg-white/10 rounded-lg transition-colors duration-200 p-2" onClick={()=>setPanel({tab:'Projects'})}><PanelsTopLeft size={17}/><span className="hidden sm:inline">{projectId?'Project':'Workspace'}</span></button>}
        </>}
        {!isShared && <ContextMeter privateMode={temporary||!!projectId} run={run} messages={messages} options={options} change={setOptions} />}
      </Header>
      <Sidebar
        user={user}
        onNewChat={handleNewChat}
        onSelectChat={handleSelectChat}
        currentChatId={currentChatId}
        backgroundGenerations={active}
        onDeleted={discard}
        refreshTrigger={revision + recovery}
        isOpen={sidebarOpen}
        setIsOpen={setSidebarOpen}
        onExtensions={!temporary && ext.signedIn ? ext.open : null}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <div className={`flex flex-col flex-1 min-w-0 transition-all duration-300 ${sidebarOpen ? 'lg:ml-64' : 'ml-0'} h-screen`}>
        <div className="flex-1 overflow-y-auto p-2 sm:p-4 pt-[70px] md:pt-[80px] pb-[120px] md:pb-[140px] scrollbar-thin scrollbar-thumb-black scrollbar-track-black">
          <div className="mx-auto space-y-4 w-full transition-all duration-300 max-w-[800px]">
            {messages.length === 0 && !isLoading && (
              <div className="flex flex-col items-center justify-center min-h-[50vh] px-4 relative z-10 w-full">
                {/* Background ambient glow - scaled down */}
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-emerald-500/10 rounded-full blur-[100px] pointer-events-none opacity-40" />
                <div className="absolute top-1/3 left-1/3 -translate-x-1/2 -translate-y-1/2 w-[300px] h-[300px] bg-indigo-500/10 rounded-full blur-[80px] pointer-events-none opacity-40" />

                <Motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: [0.25, 0.4, 0.25, 1] }}
                  className="text-center mb-8 relative"
                >
                  <Motion.div
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.2, duration: 0.5 }}
                    className="inline-flex items-center justify-center p-1.5 bg-white/5 border border-white/10 rounded-xl mb-4 shadow-lg backdrop-blur-md"
                  >
                    <Sparkles className="w-5 h-5 text-emerald-400" />
                  </Motion.div>
                  <h1 className="text-3xl md:text-4xl lg:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-br from-white via-white to-white/40 tracking-tight mb-2 drop-shadow-sm pb-1">
                    {user?.name ? `Welcome back, ${user.name}` : 'Welcome to MakeChat'}
                  </h1>
                  <p className="text-gray-400 text-base md:text-lg max-w-xl mx-auto font-medium">
                    {temporary?'Messages stay in this tab. No history, memory or tools.':projectId?'New chat in your project':'How can I help you today?'}
                  </p>
                </Motion.div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 w-full max-w-[650px] relative">
                  {[
                    { icon: <Code2 className="w-5 h-5 text-emerald-400 group-hover:text-white transition-colors" />, bg: "from-emerald-500/20 to-transparent", title: 'Write code', desc: 'Create a Python script for data analysis' },
                    { icon: <Palette className="w-5 h-5 text-purple-400 group-hover:text-white transition-colors" />, bg: "from-purple-500/20 to-transparent", title: 'Design UI', desc: 'Generate a modern landing page design' },
                    { icon: <Lightbulb className="w-5 h-5 text-amber-400 group-hover:text-white transition-colors" />, bg: "from-amber-500/20 to-transparent", title: 'Brainstorm', desc: 'Ideas for a new marketing campaign' },
                    { icon: <FileText className="w-5 h-5 text-blue-400 group-hover:text-white transition-colors" />, bg: "from-blue-500/20 to-transparent", title: 'Summarize', desc: 'Condense a long article or document' }
                  ].map((item, i) => (
                    <Motion.button
                      key={i}
                      initial={{ opacity: 0, y: 15 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.2 + i * 0.1, duration: 0.4, ease: "easeOut" }}
                      onClick={() => handleSendMessage(item.desc, [], selectedModel)}
                      className="group relative flex flex-col items-start gap-3 p-4 bg-[#16171A]/80 hover:bg-[#1A1C20] border border-white/[0.05] hover:border-white/[0.15] rounded-2xl transition-all duration-300 text-left overflow-hidden shadow-md hover:shadow-xl hover:-translate-y-0.5"
                    >
                      {/* Hover Gradient Background */}
                      <div className={`absolute inset-0 bg-gradient-to-br ${item.bg} opacity-0 group-hover:opacity-10 transition-opacity duration-500 pointer-events-none`} />

                      <div className="p-2.5 bg-white/[0.03] border border-white/[0.05] group-hover:bg-white/[0.08] group-hover:border-white/[0.1] rounded-lg transition-all duration-300">
                        {item.icon}
                      </div>
                      <div>
                        <div className="text-white font-medium text-sm mb-0.5 tracking-wide">{item.title}</div>
                        <div className="text-gray-400 text-xs font-medium leading-relaxed">{item.desc}</div>
                      </div>
                    </Motion.button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((msg, i) => {
              const isLastAssistant = msg.role === 'assistant' && i === messages.length - 1;
              const isLastUser = msg.role === 'user' && i === messages.length - 1;
              // Show a divider AFTER each assistant message (end of exchange), except after the last one
              const isEndOfExchange = msg.role === 'assistant' && i < messages.length - 1;

              return (
                <React.Fragment key={`${currentChatId}:${i}`}>
                  <Motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="group transition-all duration-500"
                    ref={(el) => {
                      messageRefs.current[i] = el;
                      if (isLastUser) lastUserMessageRef.current = el;
                    }}
                  >
                    <div className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                      <div className={`space-y-2 ${msg.role === 'user' ? 'max-w-[80%]' : msg.mode === 'canvas' ? 'w-full' : 'max-w-[95%]'}`}>
                        {editingIndex === i ? (
                          <EditMessage
                            value={editText}
                            onChange={setEditText}
                            onSave={() => handleSaveEdit(i)}
                            onCancel={() => setEditingIndex(null)}
                            role={msg.role}
                            onRemoveFile={async () => {
                              if (!isShared && msg.filePublicId) {
                                try {
                                  await fetch(`${import.meta.env.VITE_API_URL}/api/upload/delete`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ publicId: msg.filePublicId })
                                  });
                                } catch (e) {
                                  console.error('Failed to delete file:', e);
                                }
                              }
                            }}
                          />
                        ) : msg.role === 'assistant' ? (
                          <div className="flex flex-col gap-2 w-full">
                            <ToolExecutionView calls={msg.toolCalls} onDecide={isLastAssistant && !isLoading && !isShared ? decide : null} />
                            {msg.thinking && (
                              <ThinkingView content={msg.thinking} duration={msg.thinkingMs} stopped={msg.content?.endsWith('[Stopped]')} />
                            )}
                            {msg.toolCalls?.some(c=>c.status==='pending') ? null : msg.mode === 'canvas' ? (
                              <CanvasView content={msg.content} />
                            ) : msg.mode === 'search' ? (
                              <SearchView content={msg.content} />
                            ) : (msg.content || !msg.thinking) ? (
                              <MessageBubble
                                content={msg.content}
                                role={msg.role}
                                onSendMessage={(text) => handleSendMessage(text, [], selectedModel)}
                              />
                            ) : null}
                          </div>
                        ) : (
                           <MessageBubble
                              content={msg.content}
                              role={msg.role}
                              onSendMessage={(text) => handleSendMessage(text, [], selectedModel)}
                            />
                        )}
                      </div>
                    </div>
                    {editingIndex === null && !isLoading && (
                      <MessageActions
                        content={msg.content}
                        retryConnector={msg.retryConnector && !msg.toolCalls?.length && !isShared}
                        role={msg.role}
                        isLast={isLastAssistant}
                        isLoading={isLoading}
                        onBranch={!temporary && !isShared && chatId ? ()=>branch(i):null}
                        onArtifact={!temporary && !isShared && msg.content && !msg.toolCalls?.some(c=>c.status==='pending') ? ()=>setPanel({tab:'Artifacts',asset:artifactFrom(answerText(msg.content))}):null}
                        onRegenerate={handleRegenerate}
                        onEdit={() => handleEdit(i)}
                        onCopy={() => handleCopy(msg.role === 'assistant' ? answerText(msg.content) : msg.content, i)}
                        isCopied={copiedIndex === i}
                        versions={msg.versions}
                        currentVersion={msg.currentVersion || 0}
                        onVersionChange={(v) => selectVersion(i, v)}
                      />
                    )}
                  </Motion.div>
                  {/* Exchange divider — rendered after each assistant reply, except the last */}
                  {isEndOfExchange && (
                    <div className="flex items-center gap-3 py-2 opacity-0 group-hover:opacity-100 transition-opacity" style={{ opacity: 0.35 }}>
                      <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                      <div className="text-[10px] text-white/30 font-mono tracking-widest uppercase select-none">
                        {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <div className="flex-1 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />
                    </div>
                  )}
                </React.Fragment>
              );
            })}
            {opening && !run && !reconnecting && <p role="status" className="text-gray-400">Loading chat…</p>}
            {run && <LiveReply run={run} connectivity={connectivity} />}
          </div>
        </div>
        <div className={`fixed bottom-0 left-0 right-0 p-2 sm:p-3 bg-gradient-to-t from-black via-black/95 to-transparent backdrop-blur-sm ${sidebarOpen ? 'lg:left-64' : 'left-0'} z-10 pb-safe`}>
          <div className="w-full mx-auto max-w-[800px]">
            {(reconnecting || connectivity === 'failed') && (
              <div role="status" className="text-center text-zinc-300 text-sm py-2 bg-black">
                {connectivity === 'database' ? 'Connecting to chat storage…'
                  : reconnecting ? 'Reconnecting to MakeChat…'
                  : 'MakeChat is offline. Retry when the server is available.'}
                {connectivity === 'failed' && <button type="button" className="ml-2 text-emerald-300 hover:underline"
                  onClick={retryConnection}>Retry</button>}
              </div>
            )}
            {!opening && <PromptInputBox
              extensions={!temporary && ext.signedIn ? ext : null}
              onSend={handleSendMessage}
              isLoading={isLoading}
              defaultModel={selectedModel}
              selectedModel={selectedModel}
              onStop={stop}
            />}
          </div>
        </div>
      </div>
      {panel && <React.Suspense fallback={<div role="status" className="fixed top-12 right-4 text-zinc-300">Opening workspace…</div>}><Workspace onChatDeleted={id=>{discard(id);setRecovery(n=>n+1)}} onProjectDeleted={id=>{if(projectId===id)navigate('/chat',{replace:true})}} initial={panel} projectId={projectId} messages={messages} close={()=>setPanel(null)} navigate={path=>{setPanel(null);navigate(path)}}/></React.Suspense>}
      <QueryOutline messages={messages} onScrollTo={handleScrollToMessage} />
      {ext.visible && <React.Suspense fallback={<p role="status" className="fixed top-20 left-1/2">Opening Extensions…</p>}>
        <ExtensionsModal ext={ext} chatId={chatId} />
      </React.Suspense>}
      <Settings onExtensions={ext.open} user={user} isOpen={settingsOpen} setIsOpen={setSettingsOpen} onLogout={handleLogout} />



    </div>
  );
}

export default App;
