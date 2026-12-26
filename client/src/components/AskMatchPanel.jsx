import React, { useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, ShieldCheck, Volume2, VolumeX } from 'lucide-react';

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'Leading wicket-taker?',
  'What is the current score?',
  'How many sixes so far?',
  'Over 1 summary?',
  'What is the weather?',
];

export function AskMatchPanel({ onAskMatch }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceLanguage, setVoiceLanguage] = useState('en-IN');
  const [speakingIndex, setSpeakingIndex] = useState(null);
  const [history, setHistory] = useState([
    {
      role: 'assistant',
      answer:
        'Ask me anything from the live stored match data — top scorer, wickets, over summaries, extras, boundaries, or chase equation. I never invent numbers.',
      grounded: true,
    },
  ]);
  const recognitionRef = useRef(null);

  const voiceSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);

  async function submitQuestion(rawText) {
    const q = String(rawText || '').trim();
    if (!q || loading) return;

    setLoading(true);
    setQuestion('');
    setHistory((prev) => [...prev, { role: 'user', text: q }]);

    try {
      const res = await onAskMatch(q);
      setHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          answer: res.answer,
          grounded: res.grounded,
          refused: res.refused,
          provider: res.provider,
          normalizedQuestion: res.normalizedQuestion,
          grounding: res.grounding,
        },
      ]);
    } catch (err) {
      setHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          answer: err.message || 'Unable to query match data right now.',
          error: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleVoice() {
    if (!voiceSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SpeechRec();
    rec.lang = voiceLanguage;
    rec.interimResults = false;
    rec.maxAlternatives = 1;

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript) {
        setQuestion(transcript);
        void submitQuestion(transcript);
      }
    };

    recognitionRef.current = rec;
    rec.start();
  }

  function speakAnswer(answer, index) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    if (speakingIndex === index) {
      window.speechSynthesis.cancel();
      setSpeakingIndex(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(answer || ''));
    utterance.lang = voiceLanguage;
    utterance.rate = 1;
    utterance.onstart = () => setSpeakingIndex(index);
    utterance.onend = () => setSpeakingIndex(null);
    utterance.onerror = () => setSpeakingIndex(null);
    window.speechSynthesis.speak(utterance);
  }

  React.useEffect(() => () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }, []);

  return (
    <div className="flex flex-col rounded-2xl border border-slate-800 bg-pitch-900 overflow-hidden h-[430px]">
      <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/60 px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Bot className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <span>Ask the Match</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          Data-grounded
        </span>
      </div>

      {/* Conversation */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-3" aria-live="polite">
        {history.map((item, idx) => (
          <div
            key={idx}
            className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
              item.role === 'user'
                ? 'ml-6 bg-sky-500/20 border border-sky-500/30 text-white'
                : item.error
                  ? 'mr-4 bg-rose-500/15 border border-rose-500/30 text-rose-200'
                  : item.refused
                    ? 'mr-4 bg-amber-500/10 border border-amber-500/30 text-amber-100'
                    : 'mr-4 bg-pitch-950/80 border border-slate-800 text-slate-200'
            }`}
          >
            {item.role === 'user' ? item.text : item.answer}
            {item.role === 'assistant' && !item.error && (
              <button
                type="button"
                onClick={() => speakAnswer(item.answer, idx)}
                aria-label={speakingIndex === idx ? 'Stop spoken answer' : 'Read answer aloud'}
                className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-[10px] text-sky-300 hover:border-sky-400"
              >
                {speakingIndex === idx ? <VolumeX className="h-3 w-3" /> : <Volume2 className="h-3 w-3" />}
                {speakingIndex === idx ? 'Stop' : 'Read aloud'}
              </button>
            )}
            {item.role === 'assistant' && item.refused && (
              <div className="mt-1 text-[10px] text-amber-300 font-semibold">
                Refused — outside stored match data
              </div>
            )}
            {item.role === 'assistant' && item.normalizedQuestion && (
              <div className="mt-2 border-t border-slate-700 pt-1.5 text-[10px] text-sky-300">
                Understood as: {item.normalizedQuestion}
              </div>
            )}
            {item.role === 'assistant' && item.grounding && (
              <div className="mt-1 text-[10px] text-slate-500">{item.grounding}</div>
            )}
          </div>
        ))}
        {loading && (
          <div className="mr-10 rounded-xl border border-slate-800 bg-pitch-950/60 px-3 py-2 text-xs text-slate-400 animate-pulse">
            Checking stored ball-by-ball records…
          </div>
        )}
      </div>

      {/* Quick chips */}
      <div className="flex gap-1.5 overflow-x-auto border-t border-slate-800/70 px-3 py-2 bg-pitch-950/30">
        {QUICK_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(chip)}
            className="shrink-0 rounded-full border border-slate-700 bg-pitch-900 px-2.5 py-1 text-[10px] font-medium text-slate-300 hover:border-sky-400/50 hover:text-white transition"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Input + Voice */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitQuestion(question);
        }}
        className="flex items-center gap-2 border-t border-slate-800 p-2.5 bg-pitch-950/50"
      >
        {voiceSupported && (
          <select
            value={voiceLanguage}
            onChange={(event) => setVoiceLanguage(event.target.value)}
            aria-label="Voice input language"
            className="max-w-[76px] rounded-lg border border-slate-700 bg-pitch-900 px-1 py-2 text-[10px] text-slate-300"
          >
            <option value="en-IN">EN</option>
            <option value="hi-IN">HI</option>
          </select>
        )}
        {voiceSupported && (
          <button
            type="button"
            onClick={handleVoice}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title="Voice Ask the Match"
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition ${
              listening
                ? 'border-rose-400 bg-rose-500/20 text-rose-300 animate-pulse'
                : 'border-slate-700 bg-pitch-900 text-slate-300 hover:text-sky-300'
            }`}
          >
            {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
          </button>
        )}
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening…' : 'Ask about score, stats, overs…'}
          aria-label="Ask the match question"
          className="flex-1 rounded-xl border border-slate-700 bg-pitch-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Submit question"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-500 text-pitch-950 hover:bg-sky-400 disabled:opacity-50 transition"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
