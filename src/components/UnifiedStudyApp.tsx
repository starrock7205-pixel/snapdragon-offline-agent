import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Cpu,
  FileText,
  Layers3,
  Lightbulb,
  LockKeyhole,
  Mic,
  RotateCcw,
  Sparkles,
  Upload,
  WifiOff,
} from 'lucide-react';
import {
  PIPELINE_STAGES,
  PipelineStage,
  runStudyPipeline,
  scoreAnswer,
  StudyAnalysis,
  StudyConcept,
} from '../study/studyParser';

type WorkspaceTab = 'overview' | 'flashcards' | 'recall' | 'mentor';
type StudyLanguage = 'en-IN' | 'hi-IN' | 'te-IN';

interface SavedStudyState {
  title: string;
  text: string;
  language: StudyLanguage;
  hintLevel: number;
  analysis: StudyAnalysis | null;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface LocalSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  processLocally?: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type SpeechRecognitionConstructor = new () => LocalSpeechRecognition;

const STORAGE_KEY = 'snapdragon-local-study-lab-v1';
const PRESETS = [
  {
    id: 'physics',
    category: 'Physics',
    title: 'Laws of Motion',
    text: `Newton's laws of motion describe how forces affect an object's movement. Newton's first law, the law of inertia, states that an object remains at rest or moves at constant velocity unless acted on by a net external force. Inertia is an object's resistance to a change in its motion.

Newton's second law states that the net force on an object equals its mass multiplied by its acceleration: F = ma. Acceleration is the rate at which velocity changes over time. Momentum is the product of an object's mass and velocity.

Newton's third law states that for every action force there is an equal and opposite reaction force. Action-reaction forces act on different objects, so they do not cancel each other. Friction is a contact force that opposes relative motion between surfaces.`,
  },
  {
    id: 'polity',
    category: 'Polity',
    title: 'Fundamental Rights',
    text: `Fundamental Rights are basic freedoms guaranteed by the Constitution of India and protected by the courts. Article 14 guarantees equality before the law and equal protection of the laws. Article 19 protects specified freedoms, including speech and expression, peaceful assembly, and movement.

Article 21 protects life and personal liberty. The right to constitutional remedies allows people to approach the courts when their Fundamental Rights are violated. The Supreme Court can issue writs to enforce these rights.

Fundamental Rights are not absolute: the Constitution permits reasonable restrictions in specified circumstances. Judicial review is the power of courts to examine whether government action follows the Constitution.`,
  },
  {
    id: 'computer-science',
    category: 'Computer science',
    title: 'Operating Systems & Edge NPUs',
    text: `An operating system is system software that manages computer hardware and provides services to applications. A process is a program in execution, while a thread is a smaller unit of execution within a process. Virtual memory gives processes the appearance of a large, continuous memory space by using storage as an extension of RAM.

A neural processing unit (NPU) is a processor designed to accelerate neural-network operations. Edge AI is the execution of artificial-intelligence workloads on or near the device that produces the data. Quantization reduces the numerical precision of model weights and activations, often lowering memory use and improving inference speed.

On-device inference keeps model execution and input data on the local device. A scheduler assigns work to available compute resources such as a CPU, GPU, or NPU. Latency is the time between a request and its response; throughput is the amount of work completed per unit of time.`,
  },
];

const LANGUAGE_LABELS: Record<StudyLanguage, string> = {
  'en-IN': 'English (India)',
  'hi-IN': 'हिन्दी',
  'te-IN': 'తెలుగు',
};

const HINT_COPY: Record<StudyLanguage, [string, string, string]> = {
  'en-IN': [
    'Start with the role this concept plays in the passage. What changes because of it?',
    'Your notes connect this idea with: {clue}. How are those ideas related?',
    'Try explaining the concept as a cause, a rule, or a measurable property—then connect it to one example from your notes.',
  ],
  'hi-IN': [
    'पहले सोचें कि इस अनुच्छेद में यह अवधारणा क्या भूमिका निभाती है। इससे क्या बदलता है?',
    'आपके नोट्स इस विचार को इससे जोड़ते हैं: {clue}। इनके बीच क्या संबंध है?',
    'इसे कारण, नियम या मापी जा सकने वाली विशेषता के रूप में समझाएँ और नोट्स से एक उदाहरण जोड़ें।',
  ],
  'te-IN': [
    'ఈ పేరాలో ఈ భావన ఏ పాత్ర పోషిస్తుందో ఆలోచించండి. దీని వల్ల ఏమి మారుతుంది?',
    'మీ నోట్స్ ఈ ఆలోచనను దీనితో కలుపుతున్నాయి: {clue}. ఈ రెండింటి సంబంధం ఏమిటి?',
    'దీనిని కారణం, నియమం లేదా కొలవగల లక్షణంగా వివరించి, మీ నోట్స్‌లోని ఒక ఉదాహరణతో అనుసంధానించండి.',
  ],
};

const FEEDBACK_COPY: Record<StudyLanguage, { strong: string; developing: string }> = {
  'en-IN': {
    strong: 'That connects the key ideas in your notes. Can you explain what causes that relationship?',
    developing: 'You have a useful starting point. Try linking your idea to the role this concept plays in the passage.',
  },
  'hi-IN': {
    strong: 'आपने अपने नोट्स के मुख्य विचारों को जोड़ दिया है। क्या आप बता सकते हैं कि यह संबंध क्यों बनता है?',
    developing: 'अच्छी शुरुआत है। अपने विचार को अनुच्छेद में इस अवधारणा की भूमिका से जोड़ने की कोशिश करें।',
  },
  'te-IN': {
    strong: 'మీరు నోట్స్‌లోని ముఖ్య ఆలోచనలను అనుసంధానించారు. ఈ సంబంధానికి కారణం ఏమిటో వివరించగలరా?',
    developing: 'మంచి ప్రారంభం. మీ ఆలోచనను పేరాలో ఈ భావన పాత్రతో అనుసంధానించండి.',
  },
};

const MENTOR_PROMPT: Record<StudyLanguage, string> = {
  'en-IN': 'How would you explain the role of {concept} in your notes, and what other idea does it connect to?',
  'hi-IN': 'आपके नोट्स में {concept} की क्या भूमिका है, और यह किस दूसरे विचार से जुड़ता है?',
  'te-IN': 'మీ నోట్స్‌లో {concept} పాత్ర ఏమిటి, ఇది ఏ ఇతర ఆలోచనతో సంబంధం కలిగి ఉంది?',
};

function readSavedState(): SavedStudyState {
  const fallback: SavedStudyState = { title: '', text: '', language: 'en-IN', hintLevel: 1, analysis: null };
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved) as Partial<SavedStudyState>;
    return {
      title: typeof parsed.title === 'string' ? parsed.title : fallback.title,
      text: typeof parsed.text === 'string' ? parsed.text : fallback.text,
      language: parsed.language && parsed.language in LANGUAGE_LABELS ? parsed.language : fallback.language,
      hintLevel: typeof parsed.hintLevel === 'number' ? Math.min(3, Math.max(1, parsed.hintLevel)) : fallback.hintLevel,
      analysis:
        parsed.analysis &&
        typeof parsed.analysis === 'object' &&
        Array.isArray(parsed.analysis.concepts) &&
        Array.isArray(parsed.analysis.flashcards) &&
        Array.isArray(parsed.analysis.questions) &&
        Array.isArray(parsed.analysis.stages)
          ? parsed.analysis
          : null,
    };
  } catch {
    return fallback;
  }
}

function getHint(concept: StudyConcept, level: number, language: StudyLanguage): string {
  const clues = concept.sourceSentence
    .replace(new RegExp(concept.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '')
    .match(/\b[A-Za-z][A-Za-z-]{4,}\b/g) || [];
  const clue = [...new Set(clues)][0] || 'another idea in this passage';
  return HINT_COPY[language][level - 1].replace('{clue}', clue);
}

function getSpeechConstructor(): SpeechRecognitionConstructor | undefined {
  const browser = window as Window & {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return browser.SpeechRecognition || browser.webkitSpeechRecognition;
}

export function UnifiedStudyApp() {
  const saved = useMemo(readSavedState, []);
  const [title, setTitle] = useState(saved.title);
  const [text, setText] = useState(saved.text);
  const [language, setLanguage] = useState<StudyLanguage>(saved.language);
  const [hintLevel, setHintLevel] = useState(saved.hintLevel);
  const [analysis, setAnalysis] = useState<StudyAnalysis | null>(saved.analysis);
  const [stages, setStages] = useState<PipelineStage[]>(
    saved.analysis?.stages || PIPELINE_STAGES.map((stage) => ({ ...stage, status: 'waiting', latencyMs: 0 })),
  );
  const [tab, setTab] = useState<WorkspaceTab>('overview');
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState('');
  const [storageNotice, setStorageNotice] = useState('');
  const [selectedConceptId, setSelectedConceptId] = useState('');
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [isCardRevealed, setIsCardRevealed] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [quizIndex, setQuizIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [answerScore, setAnswerScore] = useState<number | null>(null);
  const [mentorMessage, setMentorMessage] = useState('');
  const [hintCount, setHintCount] = useState(0);
  const [isListening, setIsListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<LocalSpeechRecognition | null>(null);

  const activeConcept = analysis?.concepts.find((concept) => concept.id === selectedConceptId) || analysis?.concepts[0];
  const currentFlashcard = analysis?.flashcards[flashcardIndex];
  const selectedQuestion = analysis?.questions[quizIndex];

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, text, language, hintLevel, analysis }));
        setStorageNotice('Saved on this device');
      } catch {
        setStorageNotice('Browser storage is full or unavailable. Your current session is still active.');
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [title, text, language, hintLevel, analysis]);

  useEffect(
    () => () => {
      recognitionRef.current?.stop();
    },
    [],
  );

  const analyze = async (source = text, sourceTitle = title) => {
    if (!source.trim()) {
      setParseError('Add some study material before running the local parser.');
      return;
    }
    setText(source);
    setTitle(sourceTitle);
    setParseError('');
    setIsParsing(true);
    setTab('overview');
    setQuizAnswers({});
    setQuizIndex(0);
    setAnswer('');
    setAnswerScore(null);
    setMentorMessage('');
    setHintCount(0);
    try {
      const result = await runStudyPipeline(source, (currentStages) => setStages(currentStages));
      setAnalysis(result);
      setStages(result.stages);
      setSelectedConceptId(result.concepts[0]?.id || '');
      setFlashcardIndex(0);
      setIsCardRevealed(false);
      if (result.concepts.length === 0) {
        setParseError('No clear key terms were found. Try adding a definition sentence or bolding important concepts.');
      }
    } catch (error) {
      setParseError(error instanceof Error ? error.message : 'The local parser could not process this material.');
    } finally {
      setIsParsing(false);
    }
  };

  const loadPreset = (preset: (typeof PRESETS)[number]) => {
    void analyze(preset.text, `${preset.category}: ${preset.title}`);
  };

  const loadFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) {
      setParseError('Choose a plain-text .txt or Markdown .md file.');
      return;
    }
    try {
      const contents = await file.text();
      await analyze(contents, file.name.replace(/\.(txt|md)$/i, ''));
    } catch {
      setParseError('This file could not be read. Try saving it as UTF-8 text or Markdown.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };

  const submitAnswer = (event: React.FormEvent) => {
    event.preventDefault();
    if (!answer.trim() || !activeConcept) return;
    const score = scoreAnswer(answer, activeConcept);
    setAnswerScore(score);
    setMentorMessage(score >= 50 ? FEEDBACK_COPY[language].strong : FEEDBACK_COPY[language].developing);
  };

  const askForHint = () => {
    if (!activeConcept) return;
    const nextHint = Math.min(3, hintCount + 1);
    setHintCount(nextHint);
    setMentorMessage(getHint(activeConcept, Math.min(3, hintLevel + nextHint - 1), language));
  };

  const startVoiceInput = () => {
    const Recognition = getSpeechConstructor();
    if (!Recognition) {
      setVoiceNotice('Speech recognition is not available in this browser. You can still type your answer.');
      return;
    }
    const recognition = new Recognition();
    if (typeof recognition.processLocally !== 'boolean') {
      setVoiceNotice('This browser does not expose on-device speech recognition. Voice is disabled to keep audio off network services.');
      return;
    }
    recognition.processLocally = true;
    recognition.lang = language;
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join(' ');
      setAnswer((current) => `${current}${current ? ' ' : ''}${transcript}`.trim());
      setVoiceNotice('Speech was transcribed by the browser on this device.');
    };
    recognition.onerror = () => {
      setVoiceNotice('On-device speech input failed. Type your answer or check the browser language pack.');
      setIsListening(false);
    };
    recognition.onend = () => setIsListening(false);
    recognitionRef.current = recognition;
    setVoiceNotice('Listening locally. Speak your answer when ready.');
    setIsListening(true);
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceNotice('The browser could not start local speech recognition.');
    }
  };

  const resetStudy = () => {
    setTitle('');
    setText('');
    setAnalysis(null);
    setParseError('');
    setStages(PIPELINE_STAGES.map((stage) => ({ ...stage, status: 'waiting', latencyMs: 0 })));
    setQuizAnswers({});
    setSelectedConceptId('');
    setAnswer('');
    setAnswerScore(null);
    setMentorMessage('');
    try {
      localStorage.removeItem(STORAGE_KEY);
      setStorageNotice('Local study data cleared');
    } catch {
      setStorageNotice('Could not clear browser storage.');
    }
  };

  const updateStudyText = (value: string) => {
    setText(value);
    setAnalysis(null);
    setStages(PIPELINE_STAGES.map((stage) => ({ ...stage, status: 'waiting', latencyMs: 0 })));
    setParseError('');
  };

  const tabs: { id: WorkspaceTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Concepts', icon: <Layers3 size={15} /> },
    { id: 'flashcards', label: 'Flashcards', icon: <BookOpen size={15} /> },
    { id: 'recall', label: 'Active recall', icon: <CircleHelp size={15} /> },
    { id: 'mentor', label: 'Socratic mentor', icon: <Sparkles size={15} /> },
  ];

  return (
    <div className="min-h-screen bg-[#080b12] text-slate-100 selection:bg-cyan-300/30">
      <header className="border-b border-white/10 bg-[#0b1019]/90">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-cyan-300 to-blue-500 text-slate-950 shadow-lg shadow-cyan-900/30">
              <Cpu size={21} />
            </div>
            <div>
              <div className="text-sm font-bold tracking-wide">LOCAL STUDY LAB</div>
              <div className="text-[11px] text-slate-400">Snapdragon Offline Copilot · Project Evolve</div>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300">
              <WifiOff size={13} /> Browser-local · no API keys
            </span>
            <span className="hidden text-[11px] text-slate-500 sm:block">{storageNotice || 'Local storage ready'}</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-6 px-5 py-7 lg:px-8">
        <section className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(340px,0.7fr)]">
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#101d2a] via-[#111722] to-[#17121d] p-6 sm:p-8">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-cyan-300/20 bg-cyan-300/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-200">
              <Sparkles size={13} /> Your notes, your learning path
            </div>
            <h1 className="max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              Turn study material into <span className="text-cyan-300">understanding.</span>
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">
              Paste notes or load a text file. The local parser finds concepts and definitions, then builds flashcards,
              recall questions, and a Socratic practice session from your own material.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => loadPreset(preset)}
                  disabled={isParsing}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-left transition hover:border-cyan-300/40 hover:bg-cyan-300/10 disabled:opacity-50"
                >
                  <span className="block text-[10px] uppercase tracking-wider text-slate-500">{preset.category}</span>
                  <span className="mt-0.5 block text-xs font-medium text-slate-200">{preset.title}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#0d131d] p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">Local execution</div>
                <div className="mt-1 text-sm font-medium">Snapdragon NPU-style DAG pipeline</div>
              </div>
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-cyan-300/10 text-cyan-200"><AudioLines size={17} /></div>
            </div>
            <div className="space-y-2.5">
              {stages.map((stage, index) => (
                <div key={stage.id} className="flex items-center gap-3">
                  <div className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[10px] ${
                    stage.status === 'done'
                      ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-300'
                      : stage.status === 'running'
                        ? 'border-cyan-300/60 bg-cyan-300/15 text-cyan-200'
                        : 'border-white/10 bg-white/[0.03] text-slate-600'
                  }`}>
                    {stage.status === 'done' ? <Check size={12} /> : index + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs ${stage.status === 'waiting' ? 'text-slate-500' : 'text-slate-200'}`}>{stage.label}</div>
                    <div className={`mt-1 h-0.5 rounded-full ${stage.status === 'done' ? 'bg-emerald-400/60' : stage.status === 'running' ? 'animate-pulse bg-cyan-300/60' : 'bg-white/5'}`} />
                  </div>
                  <span className="w-12 text-right font-mono text-[10px] text-slate-500">
                    {stage.status === 'done' ? `${stage.latencyMs.toFixed(1)} ms` : stage.status === 'running' ? 'working' : '—'}
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4 text-[11px]">
              <span className="font-mono text-slate-400">{analysis ? `${analysis.tokenCount.toLocaleString()} tokens · ${analysis.totalLatencyMs.toFixed(1)} ms total` : 'Ready · 0 tokens'}</span>
              <span className="inline-flex items-center gap-1 text-emerald-300"><LockKeyhole size={12} /> Zero-cloud mode</span>
            </div>
          </div>
        </section>

        <section className="grid items-start gap-5 xl:grid-cols-[minmax(310px,0.75fr)_minmax(0,1.25fr)]">
          <div className="rounded-3xl border border-white/10 bg-[#0d131d] p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">Study material</h2>
                <p className="mt-1 text-[11px] text-slate-500">Saved only in this browser</p>
              </div>
              <button onClick={resetStudy} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-white">
                <RotateCcw size={12} /> Clear
              </button>
            </div>
            <label className="mb-2 block text-[11px] font-medium text-slate-400" htmlFor="study-title">Material title</label>
            <input
              id="study-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Chapter 4 — Forces"
              className="mb-3 w-full rounded-xl border border-white/10 bg-[#080c13] px-3 py-2.5 text-xs text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/50"
            />
            <label className="mb-2 block text-[11px] font-medium text-slate-400" htmlFor="study-text">Paste notes, an article, or a reading excerpt</label>
            <textarea
              id="study-text"
              value={text}
              onChange={(event) => updateStudyText(event.target.value)}
              placeholder="Paste any study material here… For the best results, include complete sentences. Bolded terms and statements like “X is…” are especially easy to identify."
              className="min-h-[255px] w-full resize-y rounded-xl border border-white/10 bg-[#080c13] px-3 py-3 text-xs leading-5 text-slate-200 outline-none placeholder:text-slate-600 focus:border-cyan-300/50"
            />
            <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
              <span>{text.trim() ? `${text.trim().split(/\s+/).length.toLocaleString()} words` : 'Plain text and Markdown supported'}</span>
              <button onClick={() => fileInput.current?.click()} className="inline-flex items-center gap-1 text-cyan-200 hover:text-cyan-100">
                <Upload size={12} /> Upload .txt / .md
              </button>
              <input ref={fileInput} type="file" accept=".txt,.md,text/plain,text/markdown" className="hidden" onChange={(event) => void loadFile(event.target.files?.[0])} />
            </div>
            {parseError && <p role="alert" className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">{parseError}</p>}
            <button
              onClick={() => void analyze()}
              disabled={isParsing || !text.trim()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-300 px-4 py-3 text-xs font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isParsing ? <><span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-950/30 border-t-slate-950" /> Parsing locally…</> : <><Sparkles size={14} /> Parse & build study set</>}
            </button>
            <p className="mt-3 flex items-start gap-2 text-[10px] leading-4 text-slate-500"><LockKeyhole size={12} className="mt-0.5 shrink-0 text-emerald-300" /> No notes are sent to a server. Parsing and scoring run in this browser; saved material stays in localStorage.</p>
          </div>

          <div className="min-h-[530px] overflow-hidden rounded-3xl border border-white/10 bg-[#0d131d]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  <FileText size={14} className="text-cyan-200" />
                  <span className="truncate">{title || 'Your learning workspace'}</span>
                </div>
                <div className="mt-1 text-[10px] text-slate-500">{analysis ? `${analysis.sentenceCount} sentences · ${analysis.concepts.length} concepts extracted` : 'Parse your notes to start studying'}</div>
              </div>
              <div className="flex items-center gap-2 text-[10px]">
                <span className="text-slate-500">Hints</span>
                <select value={hintLevel} onChange={(event) => setHintLevel(Number(event.target.value))} aria-label="Hint level" className="rounded-lg border border-white/10 bg-[#080c13] px-2 py-1.5 text-slate-200 outline-none">
                  <option value={1}>Gentle</option><option value={2}>Guided</option><option value={3}>Direct</option>
                </select>
                <select value={language} onChange={(event) => setLanguage(event.target.value as StudyLanguage)} aria-label="Tutor and voice language" className="max-w-28 rounded-lg border border-white/10 bg-[#080c13] px-2 py-1.5 text-slate-200 outline-none">
                  {Object.entries(LANGUAGE_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                </select>
              </div>
            </div>
            <nav className="flex gap-1 overflow-x-auto border-b border-white/[0.07] px-4 pt-2" aria-label="Study tools">
              {tabs.map((item) => (
                <button key={item.id} onClick={() => setTab(item.id)} className={`inline-flex shrink-0 items-center gap-2 rounded-t-lg px-3 py-2.5 text-[11px] transition ${tab === item.id ? 'border-b-2 border-cyan-300 bg-cyan-300/[0.06] text-cyan-100' : 'text-slate-500 hover:text-slate-200'}`}>
                  {item.icon}{item.label}
                </button>
              ))}
            </nav>

            {!analysis ? (
              <div className="grid min-h-[420px] place-items-center p-8 text-center">
                <div className="max-w-sm">
                  <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200"><BookOpen size={24} /></div>
                  <h3 className="mt-4 text-sm font-semibold">A study set grounded in your source</h3>
                  <p className="mt-2 text-xs leading-5 text-slate-500">Extracted concepts, cloze questions, and tutor prompts will appear here after parsing. Nothing is generated from a fixed demo answer.</p>
                  <button onClick={() => loadPreset(PRESETS[0])} className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-cyan-200 hover:text-white">Try the physics preset <ChevronRight size={14} /></button>
                </div>
              </div>
            ) : analysis.concepts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No study concepts found. Add definitions or bold terms in your notes and parse again.</div>
            ) : (
              <div className="p-5 sm:p-6">
                {tab === 'overview' && (
                  <div>
                    <div className="mb-4 flex items-center justify-between">
                      <div><h3 className="text-sm font-semibold">Key concepts & source definitions</h3><p className="mt-1 text-[11px] text-slate-500">Ranked from your text · select one to tutor it</p></div>
                      <span className="rounded-full bg-white/[0.05] px-2.5 py-1 font-mono text-[10px] text-slate-400">{analysis.graph.length} graph links</span>
                    </div>
                    <div className="space-y-2">
                      {analysis.concepts.map((concept, index) => (
                        <button key={concept.id} onClick={() => { setSelectedConceptId(concept.id); setTab('mentor'); setMentorMessage(''); setHintCount(0); setAnswerScore(null); }} className="group w-full rounded-xl border border-white/[0.07] bg-[#090e16] p-3.5 text-left transition hover:border-cyan-300/30">
                          <span className="flex items-start gap-3">
                            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-cyan-300/10 font-mono text-[10px] text-cyan-200">{String(index + 1).padStart(2, '0')}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-100">{concept.term}</span><span className="font-mono text-[9px] text-slate-600">score {concept.score}</span></span>
                              <span className="mt-1.5 block text-[11px] leading-5 text-slate-400">{concept.definition}</span>
                            </span>
                            <ChevronRight size={15} className="mt-1 shrink-0 text-slate-600 group-hover:text-cyan-200" />
                          </span>
                        </button>
                      ))}
                    </div>
                    {analysis.graph.length > 0 && <p className="mt-4 text-[10px] leading-4 text-slate-500">Concept graph links are inferred from meaningful terms shared across the original source sentences.</p>}
                  </div>
                )}

                {tab === 'flashcards' && currentFlashcard && (
                  <div className="mx-auto max-w-xl">
                    <div className="mb-4 flex items-center justify-between text-[11px] text-slate-500"><span>FLASHCARD {flashcardIndex + 1} / {analysis.flashcards.length}</span><span>Built from source text</span></div>
                    <button onClick={() => setIsCardRevealed((revealed) => !revealed)} className="flex min-h-[260px] w-full flex-col items-center justify-center rounded-2xl border border-cyan-300/20 bg-gradient-to-br from-cyan-300/[0.08] to-blue-500/[0.03] p-8 text-center">
                      <span className="text-[10px] uppercase tracking-[0.18em] text-cyan-200">{isCardRevealed ? 'Source explanation' : 'Recall before you reveal'}</span>
                      <span className="mt-5 text-base font-medium leading-7 text-white">{isCardRevealed ? currentFlashcard.back : currentFlashcard.front}</span>
                      <span className="mt-6 text-[10px] text-slate-500">{isCardRevealed ? 'Tap to hide' : 'Tap to reveal'}</span>
                    </button>
                    <div className="mt-4 flex items-center justify-between">
                      <button onClick={() => { setFlashcardIndex((index) => Math.max(0, index - 1)); setIsCardRevealed(false); }} disabled={flashcardIndex === 0} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 disabled:opacity-30"><ArrowLeft size={14} /> Previous</button>
                      <button onClick={() => { setFlashcardIndex((index) => (index + 1) % analysis.flashcards.length); setIsCardRevealed(false); }} className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-300 px-3 py-2 text-xs font-semibold text-slate-950">Next card <ArrowRight size={14} /></button>
                    </div>
                  </div>
                )}

                {tab === 'recall' && selectedQuestion && (
                  <div className="mx-auto max-w-2xl">
                    <div className="mb-4 flex items-center justify-between text-[11px] text-slate-500"><span>QUESTION {Object.keys(quizAnswers).length + 1} / {analysis.questions.length}</span><span>Active recall · source-grounded</span></div>
                    <div className="rounded-2xl border border-white/[0.08] bg-[#090e16] p-5">
                      <p className="text-sm leading-6 text-slate-100">{selectedQuestion.prompt}</p>
                      <div className="mt-5 grid gap-2 sm:grid-cols-2">
                        {selectedQuestion.options.map((option) => {
                          const chosen = quizAnswers[selectedQuestion.id];
                          const answered = chosen !== undefined;
                          const correct = option === selectedQuestion.answer;
                          const style = answered && correct ? 'border-emerald-400/50 bg-emerald-400/10 text-emerald-200' : answered && chosen === option ? 'border-rose-400/50 bg-rose-400/10 text-rose-200' : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-cyan-300/30';
                          return <button key={option} disabled={answered} onClick={() => setQuizAnswers((current) => ({ ...current, [selectedQuestion.id]: option }))} className={`rounded-xl border px-3.5 py-3 text-left text-xs ${style}`}>{option}</button>;
                        })}
                      </div>
                      {quizAnswers[selectedQuestion.id] !== undefined && <div className="mt-4 rounded-lg bg-white/[0.04] p-3 text-xs leading-5 text-slate-300"><span className="font-semibold text-cyan-100">{quizAnswers[selectedQuestion.id] === selectedQuestion.answer ? 'Correct — nice recall.' : 'Not quite; compare the source sentence.'}</span><p className="mt-1">{selectedQuestion.explanation}</p></div>}
                      <button onClick={() => { if (quizIndex >= analysis.questions.length - 1) { setQuizIndex(0); setQuizAnswers({}); } else { setQuizIndex((index) => index + 1); } }} className="mt-4 text-[11px] text-cyan-200 hover:text-white">{quizIndex >= analysis.questions.length - 1 ? 'Restart questions' : 'Next question'} <ChevronRight size={12} className="inline" /></button>
                    </div>
                  </div>
                )}

                {tab === 'mentor' && activeConcept && (
                  <div className="mx-auto max-w-2xl">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div><div className="text-[10px] uppercase tracking-[0.18em] text-cyan-200">Socratic practice</div><h3 className="mt-1 text-lg font-semibold">Let’s reason about {activeConcept.term}</h3></div>
                      <select value={activeConcept.id} onChange={(event) => { setSelectedConceptId(event.target.value); setAnswer(''); setMentorMessage(''); setAnswerScore(null); setHintCount(0); }} aria-label="Choose a concept to discuss" className="max-w-48 rounded-lg border border-white/10 bg-[#080c13] px-2.5 py-2 text-xs text-slate-200 outline-none">
                        {analysis.concepts.map((concept) => <option key={concept.id} value={concept.id}>{concept.term}</option>)}
                      </select>
                    </div>
                    <div className="rounded-2xl border border-cyan-300/15 bg-gradient-to-br from-cyan-300/[0.07] to-transparent p-5">
                      <div className="flex items-start gap-3">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-cyan-300/10 text-cyan-200"><Lightbulb size={16} /></div>
                        <div>
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-200">Mentor prompt</div>
                          <p className="mt-1.5 text-sm leading-6 text-slate-100">{MENTOR_PROMPT[language].split('{concept}')[0]}<strong>{activeConcept.term}</strong>{MENTOR_PROMPT[language].split('{concept}')[1]}</p>
                          <p className="mt-2 border-l border-white/10 pl-3 text-[11px] leading-5 text-slate-500">Grounded in your source notes. The tutor withholds the extracted explanation while you reason.</p>
                        </div>
                      </div>
                    </div>
                    <form onSubmit={submitAnswer} className="mt-4">
                      <label htmlFor="mentor-answer" className="mb-2 block text-[11px] font-medium text-slate-400">Your explanation</label>
                      <textarea id="mentor-answer" value={answer} onChange={(event) => { setAnswer(event.target.value); setAnswerScore(null); }} placeholder="Explain it in your own words…" className="min-h-28 w-full rounded-xl border border-white/10 bg-[#080c13] p-3 text-xs leading-5 text-white outline-none placeholder:text-slate-600 focus:border-cyan-300/40" />
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button type="submit" disabled={!answer.trim()} className="rounded-lg bg-cyan-300 px-3.5 py-2 text-xs font-bold text-slate-950 disabled:opacity-40">Check my reasoning</button>
                          <button type="button" onClick={askForHint} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:text-white"><Lightbulb size={13} /> Hint {hintCount ? `(${hintCount}/3)` : ''}</button>
                        </div>
                        <button type="button" onClick={isListening ? () => recognitionRef.current?.stop() : startVoiceInput} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs ${isListening ? 'border-rose-400/40 text-rose-200' : 'border-white/10 text-slate-300 hover:text-white'}`}><Mic size={13} /> {isListening ? 'Stop listening' : `Speak · ${language}`}</button>
                      </div>
                    </form>
                    {voiceNotice && <p role="status" className="mt-3 text-[10px] leading-4 text-slate-500">{voiceNotice}</p>}
                    {mentorMessage && <div aria-live="polite" className="mt-4 rounded-xl border border-cyan-300/15 bg-cyan-300/[0.06] p-4">
                      <div className="flex items-center justify-between gap-3"><span className="text-xs font-semibold text-cyan-100">{answerScore !== null ? `Reasoning overlap · ${answerScore}%` : `Hint ${hintCount} · ${LANGUAGE_LABELS[language]}`}</span>{answerScore !== null && <span className="text-[9px] text-slate-500">keyword + phrase overlap</span>}</div>
                      <p className="mt-2 text-xs leading-5 text-slate-300">{mentorMessage}</p>
                      <p className="mt-2 text-[10px] text-slate-500">The mentor gives guidance, not the source definition. Keep building the explanation in your own words.</p>
                    </div>}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        <footer className="flex flex-col justify-between gap-2 border-t border-white/[0.07] pt-4 text-[10px] text-slate-600 sm:flex-row">
          <span className="inline-flex items-center gap-1.5"><LockKeyhole size={11} className="text-emerald-400" /> Analysis, scoring, and persistence run locally in your browser.</span>
          <span>Voice input is enabled only when the browser exposes on-device speech recognition; language packs are browser-managed.</span>
        </footer>
      </main>
    </div>
  );
}
