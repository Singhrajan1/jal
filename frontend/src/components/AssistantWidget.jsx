import { useEffect, useRef, useState } from 'react';
import {
  Bot,
  X,
  Send,
  Sparkles,
  Lightbulb,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Languages,
} from 'lucide-react';
import api, { extractErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';

function renderFormattedText(text) {
  const lines = String(text || '').split('\n');
  return lines.map((line, lineIdx) => {
    const segments = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={lineIdx} className="block min-h-[1.25rem]">
        {segments.map((seg, i) => {
          if (seg.startsWith('**') && seg.endsWith('**') && seg.length > 4) {
            return (
              <strong key={i} className="font-semibold text-navy-900">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          return <span key={i}>{seg}</span>;
        })}
      </span>
    );
  });
}

const DEFAULT_PROMPTS = {
  en: [
    'How do I add a reading?',
    'Summarize my water data',
    'What do alerts mean?',
    'How is the conservation score calculated?',
    'Why did my reading show an error?',
  ],
  hi: [
    'रीडिंग कैसे जोड़ें?',
    'पानी की खपत का सारांश बताओ',
    'अलर्ट क्या हैं?',
    'कंजर्वेशन स्कोर कैसे बनता है?',
    'रीडिंग एरर कैसे ठीक करें?',
  ],
};

export default function AssistantWidget() {
  const { user, demoStatus } = useAuth();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('chat');
  const [lang, setLang] = useState(() => localStorage.getItem('jalrakshak_lang') || 'en');
  const [status, setStatus] = useState(null);
  const [insights, setInsights] = useState(null);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState('');

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [quickPrompts, setQuickPrompts] = useState(DEFAULT_PROMPTS.en);
  const endRef = useRef(null);

  const isHi = lang === 'hi';

  useEffect(() => {
    localStorage.setItem('jalrakshak_lang', lang);
    setQuickPrompts(DEFAULT_PROMPTS[lang] || DEFAULT_PROMPTS.en);
  }, [lang]);

  useEffect(() => {
    if (!open || !user) return;
    api
      .get('/assistant/status')
      .then((res) => setStatus(res.data))
      .catch(() => {});
  }, [open, user]);

  useEffect(() => {
    if (!open || tab !== 'insights' || !user) return;
    let active = true;
    setInsightsLoading(true);
    setInsightsError('');
    api
      .get('/assistant/insights', { params: { lang } })
      .then((res) => {
        if (active) setInsights(res.data);
      })
      .catch((err) => {
        if (active) setInsightsError(extractErrorMessage(err, 'Could not load suggestions.'));
      })
      .finally(() => {
        if (active) setInsightsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, lang, user]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  if (!user) return null;

  const sendMessage = async (textOverride) => {
    const trimmed = (textOverride ?? input).trim();
    if (!trimmed || sending) return;

    const nextMessages = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setInput('');
    setSending(true);

    try {
      const history = nextMessages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await api.post('/assistant/chat', {
        message: trimmed,
        language: lang,
        history,
      });
      const d = res.data;
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: d.reply,
          notice: d.notice,
          disclaimer: d.disclaimer,
          mode: d.mode,
          used_fallback: d.used_fallback,
        },
      ]);
      if (Array.isArray(d.suggestions) && d.suggestions.length > 0) {
        setQuickPrompts(d.suggestions);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: extractErrorMessage(
            err,
            isHi
              ? 'माफ करें, अभी उत्तर नहीं मिल सका। कृपया थोड़ी देर बाद दोबारा कोशिश करें।'
              : 'Sorry, I could not respond right now. Please try again in a moment.'
          ),
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const toggleLanguage = () => {
    setLang((prev) => (prev === 'en' ? 'hi' : 'en'));
  };

  const severityStyles = {
    critical: 'border-rose-200 bg-rose-50/70',
    high: 'border-orange-200 bg-orange-50/70',
    medium: 'border-amber-200 bg-amber-50/70',
    low: 'border-sky-200 bg-sky-50/70',
  };

  return (
    <div className="no-print">
      {/* Floating Action Button */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-navy-900 to-water-700 text-white text-sm font-semibold shadow-elevated hover:opacity-95 transition"
          aria-label="Open JalRakshak Assistant"
        >
          <Bot className="w-5 h-5 text-tealx-300" />
          <span>{isHi ? 'सहायक / AI' : 'Help / AI'}</span>
        </button>
      )}

      {/* Assistant Drawer Panel */}
      {open && (
        <div
          className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 sm:w-[400px] h-[560px] max-h-[82vh] bg-white rounded-2xl border border-slate-200 shadow-elevated flex flex-col overflow-hidden"
          role="dialog"
          aria-label="JalRakshak Assistant"
        >
          {/* Header */}
          <div className="bg-navy-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-water-500 to-tealx-500 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold truncate">
                  {isHi ? 'JalRakshak सहायक' : 'JalRakshak Assistant'}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      status?.external_ai_configured
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'bg-white/15 text-water-100'
                    }`}
                  >
                    {status?.external_ai_configured
                      ? isHi
                        ? 'लाइव AI'
                        : 'Live AI'
                      : isHi
                      ? 'ऑफलाइन गाइड'
                      : 'Offline Guide'}
                  </span>
                  {demoStatus?.has_demo_data && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-400/25 text-amber-200 text-[10px] font-semibold">
                      {isHi ? 'नमूना डेटा' : 'Demo Data'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleLanguage}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition"
                title="Switch Language (English / Hindi)"
              >
                <Languages className="w-3.5 h-3.5" />
                {isHi ? 'EN' : 'हिंदी'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
                aria-label="Close assistant"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-semibold shrink-0">
            <button
              type="button"
              onClick={() => setTab('chat')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition ${
                tab === 'chat'
                  ? 'border-water-600 text-water-700 bg-white'
                  : 'border-transparent text-slate-500 hover:text-navy-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isHi ? 'सवाल पूछें' : 'Ask Assistant'}
            </button>
            <button
              type="button"
              onClick={() => setTab('insights')}
              className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition ${
                tab === 'insights'
                  ? 'border-tealx-600 text-tealx-700 bg-white'
                  : 'border-transparent text-slate-500 hover:text-navy-900'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {isHi ? 'स्मार्ट सुझाव' : 'Insights'}
            </button>
          </div>

          {/* Chat Tab */}
          {tab === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
                {messages.length === 0 && (
                  <div className="space-y-3">
                    <div className="bg-white rounded-2xl border border-slate-200 p-3.5 text-sm text-slate-700 leading-relaxed">
                      <p className="font-semibold text-navy-900">
                        {isHi ? 'नमस्ते! मैं आपकी कैसे मदद करूं?' : 'Hello! How can I help you today?'}
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        {isHi
                          ? 'आसान भाषा में ऐप चलाने, डेटा समझने या किसी एरर का समाधान जानने के लिए नीचे बटन चुनें या सवाल लिखें।'
                          : 'Pick a quick topic below or ask about features, errors, alerts, or your water data in simple language.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {quickPrompts.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => sendMessage(prompt)}
                          className="text-left px-3 py-1.5 rounded-xl bg-white border border-water-200 text-water-700 text-xs font-medium hover:bg-water-50 transition"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-water-600 text-white'
                          : m.isError
                          ? 'bg-rose-50 border border-rose-200 text-rose-800'
                          : 'bg-white border border-slate-200 text-slate-700'
                      }`}
                    >
                      {m.role === 'user' ? m.content : renderFormattedText(m.content)}
                    </div>
                    {m.role === 'assistant' && !m.isError && (m.notice || m.disclaimer) && (
                      <p className="text-[10px] text-slate-400 mt-1 px-1 max-w-[92%] leading-snug">
                        {m.notice ? `${m.notice} ` : ''}
                        {m.disclaimer || ''}
                      </p>
                    )}
                  </div>
                ))}

                {sending && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-xl px-3 py-2 w-fit">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-water-600" />
                    {isHi ? 'उत्तर तैयार हो रहा है...' : 'Thinking...'}
                  </div>
                )}

                {messages.length > 0 && !sending && (
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {quickPrompts.slice(0, 3).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        className="text-left px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 text-[11px] font-medium hover:bg-slate-50 transition"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                <div ref={endRef} />
              </div>

              <div className="p-3 border-t border-slate-200 bg-white shrink-0">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    maxLength={1000}
                    placeholder={isHi ? 'यहाँ अपना सवाल लिखें...' : 'Ask a question...'}
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-water-500"
                  />
                  <button
                    type="button"
                    onClick={() => sendMessage()}
                    disabled={sending || !input.trim()}
                    className="p-2.5 rounded-xl bg-water-600 text-white hover:bg-water-700 disabled:opacity-40 transition shrink-0"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </>
          )}

          {/* Insights Tab */}
          {tab === 'insights' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
              {insightsLoading ? (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-tealx-600" />
                  <p className="text-xs font-medium">
                    {isHi ? 'डेटा का विश्लेषण हो रहा है...' : 'Analyzing available records...'}
                  </p>
                </div>
              ) : insightsError ? (
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{insightsError}</span>
                </div>
              ) : (
                <>
                  {insights?.disclaimer && (
                    <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-600 leading-snug">
                      {insights.disclaimer}
                    </div>
                  )}

                  {(insights?.insights || []).map((item) => (
                    <div
                      key={item.id}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        severityStyles[item.severity] || 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-sm font-bold text-navy-900 leading-snug">{item.title}</h4>
                        {item.data_source === 'demo' && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-900 text-[10px] font-bold shrink-0">
                            DEMO
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{item.message}</p>
                      <p className="text-[11px] text-slate-600 bg-white/70 rounded-lg px-2.5 py-1.5 border border-slate-200/60">
                        <span className="font-semibold text-navy-900">
                          {isHi ? 'कारण: ' : 'Why: '}
                        </span>
                        {item.reason}
                      </p>
                      {item.action_steps?.length > 0 && (
                        <ul className="space-y-1 pt-0.5">
                          {item.action_steps.map((step, i) => (
                            <li key={i} className="flex items-start gap-1.5 text-[11px] text-slate-700">
                              <CheckCircle2 className="w-3.5 h-3.5 text-tealx-600 shrink-0 mt-0.5" />
                              <span>{step}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
