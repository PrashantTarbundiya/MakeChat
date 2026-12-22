import { ExtensionBar } from '../ExtensionBar';
import { suggestions } from '../../utils/extensions';
import React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowUp, Paperclip, Square, X, StopCircle, Mic, Globe, Brain, FolderCode, Cuboid } from "lucide-react";
import { motion as Motion, AnimatePresence } from "framer-motion";

const isImageFile = (file) => file.type.startsWith("image/");
const isDocFile = (file) => ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'].includes(file.type);

const cn = (...classes) => classes.filter(Boolean).join(" ");

const styles = `
  *:focus-visible {
    outline-offset: 0 !important;
    --ring-offset: 0 !important;
  }
  textarea::-webkit-scrollbar {
    width: 6px;
  }
  textarea::-webkit-scrollbar-track {
    background: transparent;
  }
  textarea::-webkit-scrollbar-thumb {
    background-color: #444444;
    border-radius: 3px;
  }
  textarea::-webkit-scrollbar-thumb:hover {
    background-color: #555555;
  }
`;

const styleSheet = document.createElement("style");
styleSheet.innerText = styles;
document.head.appendChild(styleSheet);

const Textarea = React.forwardRef(({ className, ...props }, ref) => (
  <textarea
    className={cn(
      "flex w-full rounded-md border-none bg-transparent px-3 py-2.5 text-base text-gray-100 placeholder:text-gray-400 focus-visible:outline-none focus-visible:ring-0 disabled:cursor-not-allowed disabled:opacity-50 min-h-[44px] resize-none scrollbar-thin scrollbar-thumb-[#444444] scrollbar-track-transparent hover:scrollbar-thumb-[#555555]",
      className
    )}
    ref={ref}
    rows={1}
    {...props}
  />
));
Textarea.displayName = "Textarea";

const TooltipProvider = TooltipPrimitive.Provider;
const Tooltip = TooltipPrimitive.Root;
const TooltipTrigger = TooltipPrimitive.Trigger;
const TooltipContent = React.forwardRef(({ className, sideOffset = 4, ...props }, ref) => (
  <TooltipPrimitive.Content
    ref={ref}
    sideOffset={sideOffset}
    className={cn(
      "z-60 overflow-hidden rounded-md border border-white/10 bg-[#0A0A0A] px-3 py-1.5 text-sm text-white shadow-md animate-in fade-in-0 zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2",
      className
    )}
    {...props}
  />
));
TooltipContent.displayName = TooltipPrimitive.Content.displayName;

const Dialog = DialogPrimitive.Root;
const DialogPortal = DialogPrimitive.Portal;
const DialogOverlay = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-60 bg-black/60 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

const DialogContent = React.forwardRef(({ className, children, ...props }, ref) => (
  <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed left-[50%] top-[50%] z-60 grid w-full max-w-[90vw] md:max-w-[800px] translate-x-[-50%] translate-y-[-50%] gap-4 border border-white/10 bg-[#0A0A0A] p-0 shadow-xl duration-300 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 rounded-2xl",
        className
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 z-10 rounded-full bg-[#2E3033]/80 p-2 hover:bg-[#2E3033] transition-all">
        <X className="h-5 w-5 text-gray-200 hover:text-white" />
        <span className="sr-only">Close</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

const DialogTitle = React.forwardRef(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold leading-none tracking-tight text-gray-100", className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

const Button = React.forwardRef(({ className, variant = "default", size = "default", ...props }, ref) => {
  const variantClasses = {
    default: "bg-white hover:bg-white/80 text-black",
    outline: "border border-[#444444] bg-transparent hover:bg-[#3A3A40]",
    ghost: "bg-transparent hover:bg-[#3A3A40]",
  };
  const sizeClasses = {
    default: "h-10 px-4 py-2",
    sm: "h-8 px-3 text-sm",
    lg: "h-12 px-6",
    icon: "h-8 w-8 rounded-full aspect-[1/1]",
  };
  return (
    <button
      className={cn(
        "inline-flex items-center justify-center font-medium transition-colors focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50",
        variantClasses[variant],
        sizeClasses[size],
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Button.displayName = "Button";

function useVoiceRecording(setInput) {
  const [phase, setPhase] = React.useState('idle');
  const session = React.useRef(null);

  React.useEffect(() => () => {
    const current = session.current;
    session.current = null;
    current?.controller.abort();
    current?.stream?.getTracks().forEach(track => track.stop());
  }, []);

  const toggle = async () => {
    const current = session.current;
    if (current) {
      if (current.recorder?.state === 'recording') {
        setPhase('transcribing');
        current.recorder.stop();
        current.stream.getTracks().forEach(track => track.stop());
      } else {
        session.current = null;
        current.controller.abort();
        setPhase('idle');
      }
      return;
    }

    const job = { controller: new AbortController() };
    session.current = job;
    setPhase('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (session.current !== job) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      job.stream = stream;
      const recorder = new MediaRecorder(stream);
      job.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = e => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        if (session.current !== job) return;
        const body = new FormData();
        body.append('audio', new Blob(chunks, { type: recorder.mimeType }));
        try {
          const response = await fetch(`${import.meta.env.VITE_API_URL}/api/ai/transcribe`, {
            method: 'POST', body, signal: job.controller.signal
          });
          const { text } = await response.json();
          if (session.current === job && text?.trim()) setInput(text);
        } catch (error) {
          if (!job.controller.signal.aborted) console.error('Transcription failed:', error);
        } finally {
          if (session.current === job) {
            session.current = null;
            setPhase('idle');
          }
        }
      };
      recorder.start();
      setPhase('recording');
    } catch (error) {
      job.stream?.getTracks().forEach(track => track.stop());
      if (session.current === job) {
        session.current = null;
        setPhase('idle');
        console.error('Recording failed:', error);
      }
    }
  };
  return [phase, toggle];
}

const VoiceRecorder = ({ phase, visualizerBars = 32 }) => {
  const [time, setTime] = React.useState(0);
  React.useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => setTime(t => t + 1), 1000);
    return () => clearInterval(timer);
  }, [phase]);

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center w-full transition-all duration-300 py-3",
        "opacity-100"
      )}
    >
      <div className="flex items-center gap-2 mb-3">
        <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
        <span className="font-mono text-sm text-white/80">{phase === 'recording' ? formatTime(time) : phase === 'requesting' ? 'Requesting microphone…' : 'Transcribing…'}</span>
      </div>
      <div className="w-full h-10 flex items-center justify-center gap-0.5 px-4">
        {[...Array(visualizerBars)].map((_, i) => (
          <div
            key={i}
            className="w-0.5 rounded-full bg-white/50 animate-pulse"
            style={{
              height: `${15 + (i * 53) % 85}%`,
              animationDelay: `${i * 0.05}s`,
              animationDuration: `${0.5 + (i % 5) / 10}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
};

const ImageViewDialog = ({ imageUrl, onClose }) => {
  if (!imageUrl) return null;
  return (
    <Dialog open={!!imageUrl} onOpenChange={onClose}>
      <DialogContent className="p-0 border-none bg-transparent shadow-none max-w-[90vw] md:max-w-[800px]">
        <DialogTitle className="sr-only">Image Preview</DialogTitle>
        <Motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="relative bg-[#1F2023] rounded-2xl overflow-hidden shadow-2xl"
        >
          <img
            src={imageUrl}
            alt="Full preview"
            className="w-full max-h-[80vh] object-contain rounded-2xl"
          />
          <button
            onClick={(e) => {
              e.stopPropagation();
              const a = document.createElement('a');
              a.href = imageUrl;
              a.download = 'image.png';
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }}
            className="absolute bottom-4 right-4 p-2 bg-black/60 hover:bg-black/80 rounded-full text-white backdrop-blur-sm transition-colors"
          >
            <ArrowUp className="h-5 w-5 rotate-180" />
          </button>
        </Motion.div>
      </DialogContent>
    </Dialog>
  );
};

const PromptInputContext = React.createContext({
  isLoading: false,
  value: "",
  setValue: () => { },
  maxHeight: 240,
  onSubmit: undefined,
  disabled: false,
});

function usePromptInput() {
  const context = React.useContext(PromptInputContext);
  if (!context) throw new Error("usePromptInput must be used within a PromptInput");
  return context;
}

const PromptInput = React.forwardRef(
  (
    {
      className,
      isLoading = false,
      maxHeight = 240,
      value,
      onValueChange,
      onSubmit,
      children,
      disabled = false,
      onDragOver,
      onDragLeave,
      onDrop,
    },
    ref
  ) => {
    const [internalValue, setInternalValue] = React.useState(value || "");
    const handleChange = (newValue) => {
      setInternalValue(newValue);
      onValueChange?.(newValue);
    };
    return (
      <TooltipProvider>
        <PromptInputContext.Provider
          value={{
            isLoading,
            value: value ?? internalValue,
            setValue: onValueChange ?? handleChange,
            maxHeight,
            onSubmit,
            disabled,
          }}
        >
          <div
            ref={ref}
            className={cn(
              "rounded-3xl border border-white/10 bg-[#0A0A0A] p-2 shadow-[0_8px_30px_rgba(0,0,0,0.24)] transition-all duration-300",
              isLoading && "border-red-500/70",
              className
            )}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            {children}
          </div>
        </PromptInputContext.Provider>
      </TooltipProvider>
    );
  }
);
PromptInput.displayName = "PromptInput";

const PromptInputTextarea = ({ className, onKeyDown, disableAutosize = false, placeholder, ...props }) => {
  const { value, setValue, maxHeight, onSubmit, disabled } = usePromptInput();
  const textareaRef = React.useRef(null);

  React.useEffect(() => {
    if (disableAutosize || !textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height =
      typeof maxHeight === "number"
        ? `${Math.min(textareaRef.current.scrollHeight, maxHeight)}px`
        : `min(${textareaRef.current.scrollHeight}px, ${maxHeight})`;
  }, [value, maxHeight, disableAutosize]);

  const handleKeyDown = (e) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === "Enter" && !e.shiftKey) {
      // Prevent default to avoid new line
      e.preventDefault();
      // Only submit if not empty or has files (handled in onSubmit)
      onSubmit?.();
    }
  };

  return (
    <Textarea
      ref={textareaRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onKeyDown={handleKeyDown}
      className={cn("text-base", className)}
      disabled={disabled}
      placeholder={placeholder}
      {...props}
    />
  );
};

const PromptInputActions = ({ children, className, ...props }) => (
  <div className={cn("flex items-center gap-2", className)} {...props}>
    {children}
  </div>
);

const PromptInputAction = ({ tooltip, children, className, side = "top", ...props }) => {
  const { disabled } = usePromptInput();
  return (
    <Tooltip {...props}>
      <TooltipTrigger asChild disabled={disabled}>
        {children}
      </TooltipTrigger>
      <TooltipContent side={side} className={className}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
};

const CustomDivider = () => (
  <div className="relative h-6 w-[1.5px] mx-1">
    <div
      className="absolute inset-0 bg-gradient-to-t from-transparent via-[#9b87f5]/70 to-transparent rounded-full"
      style={{
        clipPath: "polygon(0% 0%, 100% 0%, 100% 40%, 140% 50%, 100% 60%, 100% 100%, 0% 100%, 0% 60%, -40% 50%, 0% 40%)",
      }}
    />
  </div>
);

export const PromptInputBox = React.forwardRef((props, ref) => {
  const { onSend = () => { }, isLoading = false, placeholder = "Type your message here...", className, defaultModel = 'nemotron-super', onStop = () => { }, selectedModel: externalModel } = props;
  const [input, setInput] = React.useState("");
  const [mode, setMode] = React.useState('normal');
  const showSearch = mode === 'search';
  const showThink = mode === 'think';
  const showCanvas = mode === 'canvas';
  const ext = props.extensions;
  const [cursor,setCursor] = React.useState(0);
  const [dismissed,setDismissed] = React.useState(null);
  const choices = ext && dismissed !== input ? suggestions(input,ext.catalog) : [];
  const choose = item => {
    // A connector selection can remove the @mention from the draft.
    if (showSearch) setMode('normal');
    const source = item.source;
    if (source) {
      const key = ['remote','hosted','stdio'].includes(source.kind) ? 'mcp' : 'connectors';
      ext.change({ [key]: Array.from(new Set([...ext.prefs[key],source._id])) });
    }
    setInput(input.replace(/[/@][\w-]*$/,item.connector ? '' : item.command+' '));
    setCursor(0);
    promptBoxRef.current?.querySelector('textarea')?.focus();
  };
  const onMenuKey = event => {
    if (!choices.length || event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') setDismissed(input);
    else if (event.key === 'ArrowDown') setCursor((cursor+1)%choices.length);
    else if (event.key === 'ArrowUp') setCursor((cursor+choices.length-1)%choices.length);
    else if (event.key === 'Enter' || event.key === 'Tab') choose(choices[cursor%choices.length]);
    else return;
    event.preventDefault();
  };
  const [files, setFiles] = React.useState([]);
  const [filePreviews, setFilePreviews] = React.useState({});
  const [selectedImage, setSelectedImage] = React.useState(null);
  const [voicePhase, toggleRecording] = useVoiceRecording(setInput);
  const isRecording = voicePhase !== 'idle';
  const [selectedModel, setSelectedModel] = React.useState(defaultModel);
  const [showModelDropdown, setShowModelDropdown] = React.useState(false);
  const uploadInputRef = React.useRef(null);
  const promptBoxRef = React.useRef(null);

  React.useEffect(() => {
    if (externalModel) setSelectedModel(externalModel);
  }, [externalModel]);

  React.useEffect(() => {
    const handleInject = (e) => {
      setInput(e.detail);
      if (promptBoxRef.current) {
        const textarea = promptBoxRef.current.querySelector('textarea');
        if (textarea) textarea.focus();
      }
    };
    window.addEventListener('inject-prompt', handleInject);
    return () => window.removeEventListener('inject-prompt', handleInject);
  }, []);

  React.useEffect(() => {
    const handleClickOutside = (e) => {
      if (showModelDropdown && !e.target.closest('.model-dropdown-container')) {
        setShowModelDropdown(false);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [showModelDropdown]);

  const models = [
    { id: 'nemotron-super', name: 'Nemotron 550B Ultra' },
    { id: 'nemotron-lightning', name: 'Nemotron Lightning' },
    { id: 'gpt-oss', name: 'GPT OSS' },
    { id: 'groq', name: 'Groq · Llama 3.3' },
    { id: 'gemini-pro', name: 'Gemini Pro' },
    { id: 'deepseek-v4', name: 'DeepSeek V4 Flash' },
    { id: 'qwen-32b', name: 'Qwen 32B' },
    { id: 'glm-5.2', name: 'GLM 5.2' },
    { id: 'claude-opus', name: 'Claude Opus 4.5' },
    { id: 'kimi-k3', name: 'Kimi K3' },
    { id: 'muse-glimmer', name: 'Muse Glimmer 30B' },
    { id: 'llm-council', name: '🏛️ LLM Council' },
    { id: 'bytez-image', name: 'Image Gen' },
    { id: 'bytez-video', name: 'Video Gen' },
    { id: 'flux-tts', name: 'Audio Gen' }
  ];

  const SPECIAL_MODEL_LABELS = {
    'mode-diagram': '📊 Diagram Gen',
    'mode-map': '🗺️ Map Gen',
    'mode-3d': '📦 3D Expert',
    'mode-file': '📄 File Gen'
  };



  const handleToggleChange = value => setMode(current => current === value ? 'normal' : value);
  const handleCanvasToggle = () => handleToggleChange('canvas');

  const processFile = React.useCallback((file) => {
    if (files.length >= 5) {
      alert("Maximum 5 files per message");
      return;
    }
    if (!isImageFile(file) && !isDocFile(file)) {
      alert("Only image and document files are allowed");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert("File too large (max 10MB)");
      return;
    }
    setFiles(prev => [...prev, file]);
    if (isImageFile(file)) {
      const reader = new FileReader();
      reader.onload = (e) => setFilePreviews(prev => ({ ...prev, [file.name]: e.target?.result }));
      reader.readAsDataURL(file);
    } else {
      setFilePreviews(prev => ({ ...prev, [file.name]: 'document' }));
    }
  }, [files.length]);

  const handleDragOver = React.useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDragLeave = React.useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
  }, []);

  const handleDrop = React.useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    const files = Array.from(e.dataTransfer.files);
    const validFiles = files.filter((file) => isImageFile(file) || isDocFile(file));
    if (validFiles.length > 0) processFile(validFiles[0]);
  }, [processFile]);

  const handleRemoveFile = (index) => {
    const fileToRemove = files[index];
    setFiles(prev => prev.filter((_, i) => i !== index));
    if (fileToRemove && filePreviews[fileToRemove.name]) {
      setFilePreviews(prev => {
        const newPreviews = { ...prev };
        delete newPreviews[fileToRemove.name];
        return newPreviews;
      });
    }
  };

  const openImageModal = (imageUrl) => setSelectedImage(imageUrl);

  const handlePaste = React.useCallback((e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.indexOf("image") !== -1) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          processFile(file);
          break;
        }
      }
    }
  }, [processFile]);

  React.useEffect(() => {
    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [handlePaste]);

  const handleSubmit = () => {
    if (isLoading || isRecording) return;
    if (input.trim() || files.length > 0) {
      let messagePrefix = "";
      if (showThink) messagePrefix = "[Think: ";
      else if (showCanvas) messagePrefix = "[Canvas: ";

      const formattedInput = messagePrefix
        ? `${messagePrefix}${input}]`
        : input;

      const sent = onSend(formattedInput, files, selectedModel, { webSearch: showSearch });
      // Restore the original draft only if setup failed before a message was added.
      sent?.then?.((accepted) => {
        if (accepted === false) {
          setInput(current => current || input);
          setFiles(files);
          setFilePreviews(filePreviews);
        }
      });
      setInput("");
      setFiles([]);
      setFilePreviews({});
    }
  };

  const hasContent = input.trim() !== "" || files.length > 0;


  return (
    <>
      <PromptInput
        value={input}
        onValueChange={setInput}
        isLoading={isLoading}
        onSubmit={handleSubmit}
        className={cn(
          "w-full bg-[#0A0A0A] border-white/10 shadow-[0_8px_30px_rgba(0,0,0,0.24)] transition-all duration-300 ease-in-out focus-within:border-emerald-500/50 focus-within:shadow-[0_0_20px_rgba(16,185,129,0.1)]",
          isRecording && "border-red-500/70",
          className
        )}
        disabled={isLoading || isRecording}
        ref={ref || promptBoxRef}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {files.length > 0 && !isRecording && (
          <div className="flex flex-wrap gap-2 p-0 pb-1 transition-all duration-300">
            {files.map((file, index) => (
              <div key={index} className="relative group">
                {file.type.startsWith("image/") && filePreviews[file.name] && filePreviews[file.name] !== 'document' ? (
                  <div
                    className="w-16 h-16 rounded-xl overflow-hidden cursor-pointer transition-all duration-300"
                    onClick={() => openImageModal(filePreviews[file.name])}
                  >
                    <img
                      src={filePreviews[file.name]}
                      alt={file.name}
                      className="h-full w-full object-cover"
                    />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveFile(index);
                      }}
                      className="absolute top-1 right-1 rounded-full bg-black/70 p-0.5 opacity-100 transition-opacity"
                    >
                      <X className="h-3 w-3 text-white" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3 py-2 bg-white/10 rounded-xl">
                    <Paperclip className="h-4 w-4" />
                    <span className="text-xs max-w-[100px] truncate">{file.name}</span>
                    <button
                      onClick={() => handleRemoveFile(index)}
                      className="rounded-full bg-black/70 p-0.5"
                    >
                      <X className="h-3 w-3 text-white" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div
          className={cn(
            "transition-all duration-300",
            isRecording ? "h-0 overflow-hidden opacity-0" : "opacity-100"
          )}
        >
          {ext && <ExtensionBar ext={{...ext,insert:setInput}} input={input} choices={choices}
            cursor={cursor%Math.max(1,choices.length)} setCursor={setCursor} choose={choose} />}
          <PromptInputTextarea
            onKeyDown={onMenuKey}
            placeholder={
              showSearch
                ? "Search the web..."
                : showThink
                  ? "Think deeply..."
                  : showCanvas
                    ? "Create on canvas..."
                    : (selectedModel === 'mode-3d' || input.startsWith('[3D:'))
                      ? "Ask the 3D Engineer to visualize something..."
                      : selectedModel === 'bytez-image'
                        ? "Describe the image you want to generate..."
                        : selectedModel === 'bytez-video'
                          ? "Describe the video you want to create..."
                          : selectedModel === 'bytez-audio'
                            ? "Describe the audio you want to generate..."
                            : selectedModel === 'bytez-music'
                              ? "Describe the music you want to create..."
                              : placeholder
            }
            className="text-base"
          />
        </div>

        {isRecording && <VoiceRecorder phase={voicePhase} />}

        <PromptInputActions className="flex items-center justify-between gap-2 p-0 pt-2">
          <div
            className={cn(
              "flex items-center gap-1 transition-opacity duration-300 flex-wrap",
              isRecording ? "opacity-0 invisible h-0" : "opacity-100 visible"
            )}
          >
            <div className="relative model-dropdown-container">
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setShowModelDropdown(!showModelDropdown);
                }}
                className="flex h-8 px-2 sm:px-3 text-[#9CA3AF] cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-gray-600/30 hover:text-[#D1D5DB] text-[10px] sm:text-xs font-medium gap-1"
                disabled={isRecording}
              >
                <span className="hidden sm:inline">
                  {models.find(m => m.id === selectedModel)?.name || SPECIAL_MODEL_LABELS[selectedModel] || 'AI Model'}
                </span>
                <span className="sm:hidden">
                  {(models.find(m => m.id === selectedModel)?.name || SPECIAL_MODEL_LABELS[selectedModel] || 'AI').split(' ')[0]}
                </span>
                <span className="text-[10px]">▼</span>
              </button>
              {showModelDropdown && (
                <div className="absolute bottom-full left-0 mb-2 bg-[#1F2023] border border-[#444444] rounded-xl shadow-lg overflow-hidden z-60 min-w-[180px] max-h-[300px] overflow-y-auto scrollbar-thin scrollbar-thumb-gray-600 scrollbar-track-transparent">
                  {models.map(model => (
                    <button
                      key={model.id}
                      onClick={() => {
                        setSelectedModel(model.id);
                        setShowModelDropdown(false);
                      }}
                      className={`w-full px-4 py-2 text-left text-sm transition-colors ${selectedModel === model.id
                        ? 'bg-white/10 text-white'
                        : 'text-[#9CA3AF] hover:bg-gray-600/30 hover:text-white'
                        }`}
                    >
                      {model.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <CustomDivider />

            <PromptInputAction tooltip="Upload image">
              <button
                onClick={() => uploadInputRef.current?.click()}
                className="flex h-8 w-8 text-[#9CA3AF] cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-gray-600/30 hover:text-[#D1D5DB]"
                disabled={isRecording}
              >
                <Paperclip className="h-5 w-5 transition-colors" />
                <input
                  ref={uploadInputRef}
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      Array.from(e.target.files).slice(0, 5 - files.length).forEach(file => processFile(file));
                    }
                    if (e.target) e.target.value = "";
                  }}
                  accept="image/*,.pdf,.docx,.txt"
                  multiple
                />
              </button>
            </PromptInputAction>

            <CustomDivider />

            <div className="flex items-center flex-wrap gap-0">
              <button
                type="button"
                aria-label="Web search"
                title={showSearch ? "Search the public web without apps or skills" : "Web search"}
                aria-pressed={showSearch}
                onClick={() => handleToggleChange("search")}
                className={cn(
                  "rounded-full transition-all flex items-center gap-1 px-1.5 sm:px-2 py-1 border h-8",
                  showSearch
                    ? "bg-[#1EAEDB]/15 border-[#1EAEDB] text-[#1EAEDB]"
                    : "bg-transparent border-transparent text-[#9CA3AF] hover:text-[#D1D5DB]"
                )}
              >
                <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                  <Motion.div
                    animate={{ rotate: showSearch ? 360 : 0, scale: showSearch ? 1.1 : 1 }}
                    whileHover={{ rotate: showSearch ? 360 : 15, scale: 1.1, transition: { type: "spring", stiffness: 300, damping: 10 } }}
                    transition={{ type: "spring", stiffness: 260, damping: 25 }}
                  >
                    <Globe className={cn("w-4 h-4", showSearch ? "text-[#1EAEDB]" : "text-inherit")} />
                  </Motion.div>
                </div>
                <AnimatePresence>
                  {showSearch && (
                    <Motion.span
                      initial={{ width: 0, opacity: 0 }}
                      animate={{ width: "auto", opacity: 1 }}
                      exit={{ width: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-[10px] sm:text-xs overflow-hidden whitespace-nowrap text-[#1EAEDB] flex-shrink-0 hidden sm:inline"
                    >
                      {ext && (ext.prefs.tools || ext.prefs.connectors.length || ext.prefs.mcp.length || ext.prefs.skills.length)
                        ? 'Web only' : 'Search'}
                    </Motion.span>
                  )}
                </AnimatePresence>
              </button>

              <CustomDivider />

              <button
                type="button"
                aria-label="Deep thinking"
                title="Deep thinking"
                aria-pressed={showThink}
                onClick={() => handleToggleChange("think")}
                className={cn(
                  "rounded-full transition-colors duration-200 flex items-center justify-center gap-1.5 px-2 border h-8",
                  showThink
                    ? "bg-emerald-400/10 border-emerald-400/25 text-emerald-300"
                    : "bg-transparent border-transparent text-[#9CA3AF] hover:text-white hover:bg-white/5"
                )}
              >
                <Brain className="w-4 h-4" />
                {showThink && <span className="text-xs hidden sm:inline whitespace-nowrap">Deep thinking</span>}
              </button>

              <CustomDivider />

              <button
                type="button"
                onClick={handleCanvasToggle}
                className={cn(
                  "rounded-full transition-all flex items-center gap-1 px-1.5 sm:px-2 py-1 border h-8",
                  showCanvas
                    ? "bg-[#F97316]/15 border-[#F97316] text-[#F97316]"
                    : "bg-transparent border-transparent text-[#9CA3AF] hover:text-[#D1D5DB]"
                )}
              >
                <div className="w-5 h-5 flex items-center justify-center flex-shrink-0">
                  <Motion.div
                    animate={{ rotate: showCanvas ? 360 : 0, scale: showCanvas ? 1.1 : 1 }}
                    whileHover={{ rotate: showCanvas ? 360 : 15, scale: 1.1, transition: { type: "spring", stiffness: 300, damping: 10 } }}
                    transition={{ type: "spring", stiffness: 260, damping: 25 }}
                  >
                    <FolderCode className={cn("w-4 h-4", showCanvas ? "text-[#F97316]" : "text-inherit")} />
                  </Motion.div>
                </div>
                <AnimatePresence>
                  {showCanvas && (
                    <Motion.span
                      initial={{ width: 0, opacity: 0 }}
                      animate={{ width: "auto", opacity: 1 }}
                      exit={{ width: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="text-[10px] sm:text-xs overflow-hidden whitespace-nowrap text-[#F97316] flex-shrink-0 hidden sm:inline"
                    >
                      Canvas
                    </Motion.span>
                  )}
                </AnimatePresence>
              </button>
            </div>
          </div>



          <PromptInputAction
            tooltip={
              isLoading
                ? "Stop generation"
                : isRecording
                  ? (voicePhase === 'recording' ? 'Stop recording' : 'Cancel voice input')
                  : hasContent
                    ? "Send message"
                    : "Voice message"
            }
          >
            <Button
              variant="default"
              size="icon"
              className={cn(
                "h-8 w-8 rounded-full transition-all duration-200",
                isRecording
                  ? "bg-transparent hover:bg-gray-600/30 text-red-500 hover:text-red-400"
                  : hasContent
                    ? "bg-white hover:bg-white/80 text-[#1F2023]"
                    : "bg-transparent hover:bg-gray-600/30 text-[#9CA3AF] hover:text-[#D1D5DB]"
              )}
              onClick={() => {
                if (isLoading) onStop();
                else if (isRecording) toggleRecording();
                else if (hasContent) handleSubmit();
                else toggleRecording();
              }}
              disabled={false}
            >
              {isLoading ? (
                <Square className="h-4 w-4 fill-[#1F2023] animate-pulse" />
              ) : isRecording ? (
                <StopCircle className="h-5 w-5 text-red-500" />
              ) : hasContent ? (
                <ArrowUp className="h-4 w-4 text-[#1F2023]" />
              ) : (
                <Mic className="h-5 w-5 text-[#1F2023] transition-colors" />
              )}
            </Button>
          </PromptInputAction>
        </PromptInputActions>
      </PromptInput>

      <ImageViewDialog imageUrl={selectedImage} onClose={() => setSelectedImage(null)} />
    </>
  );
});
PromptInputBox.displayName = "PromptInputBox";
