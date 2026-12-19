import { useState } from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { Plus, Minus } from 'lucide-react';

const faqs = [
  ['Which apps can I connect?', 'Google Workspace covers Gmail, Drive, Calendar, Tasks, Docs, Sheets and Slides. You can also connect GitHub, Slack, Notion, Linear and Sentry. Availability depends on the server configuration and your account permissions.'],
  ['Can I control what a connected app does?', 'New connections ask before running a tool. Review the proposed action, adjust tool access under Manage and check Activity to see what ran. Advanced settings let you add MCP servers and custom tools.'],
  ['Can I bring my own skills?', 'Yes. Under Apps → Skills, import a SKILL.md file or paste plain Markdown. Check the draft and save it. Imported skills start without automatic activation or linked tools.'],
  ['What happens in a temporary chat?', 'Temporary chats stay out of history unless you choose Save. Memory, persistent uploads and extension tools are off while the chat is temporary. The model and any search services you use still receive the information needed to answer.'],
  ['Can I install MakeChat on my phone?', 'On supported browsers, use Install MakeChat or the browser’s Add to Home Screen option. The app opens straight to chat. Sending messages, running tools and generating media require an internet connection.'],
  ['Can I switch models during a conversation?', 'Yes. Open the model picker before your next message. The context gauge estimates how much of the selected model’s input space your conversation is using.'],
];

const FAQItem = ({ question, answer, isOpen, onClick }) => {
  return (
    <div className="border-b border-white/10 last:border-0">
      <button
        onClick={onClick} aria-expanded={isOpen}
        className="w-full py-4 gap-3 flex items-center justify-between text-left group"
      >
        <span className={`text-lg font-medium transition-colors ${isOpen ? 'text-emerald-500' : 'text-white group-hover:text-emerald-400'}`}>
          {question}
        </span>
        <div className={`p-2 rounded-full border transition-all duration-300 ${isOpen ? 'bg-emerald-500 border-emerald-500 text-black rotate-180' : 'border-white/10 text-white/60 group-hover:border-emerald-500/50 group-hover:text-emerald-500'}`}>
          {isOpen ? <Minus size={16} /> : <Plus size={16} />}
        </div>
      </button>
      <AnimatePresence>
        {isOpen && (
          <Motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="overflow-hidden"
          >
            <p className="pb-6 text-white/60 leading-relaxed pr-8">
              {answer}
            </p>
          </Motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const FAQ = () => {
  const [openIndex, setOpenIndex] = useState(null);

  return (
    <section id="faq" className="py-16 bg-black">
      <div className="container mx-auto px-6 max-w-3xl">
        <Motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="mb-8"
        >
          <h2 className="text-sm font-mono text-white/65 mb-4 tracking-[0.2em] uppercase text-left">
            Frequently Asked Questions
          </h2>
          <div className="h-px w-full bg-white/10" />
        </Motion.div>

        <div className="bg-white/5 border border-white/10 rounded-3xl px-5 py-2 md:px-8 backdrop-blur-sm">
          {faqs.map((faq, i) => (
            <FAQItem
              key={i}
              question={faq[0]}
              answer={faq[1]}
              isOpen={openIndex === i}
              onClick={() => setOpenIndex(openIndex === i ? null : i)}
            />
          ))}
        </div>
      </div>
    </section >
  );
};
