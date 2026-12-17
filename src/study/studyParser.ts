export interface StudyConcept {
  id: string;
  term: string;
  definition: string;
  sourceSentence: string;
  score: number;
}

export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
  conceptId: string;
}

export interface StudyQuestion {
  id: string;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
}

export interface ConceptLink {
  from: string;
  to: string;
  sharedTerms: string[];
}

export interface PipelineStage {
  id: 'ingest' | 'score' | 'schedule' | 'extract' | 'synthesize';
  label: string;
  status: 'waiting' | 'running' | 'done';
  latencyMs: number;
}

export interface StudyAnalysis {
  tokenCount: number;
  sentenceCount: number;
  concepts: StudyConcept[];
  flashcards: StudyFlashcard[];
  questions: StudyQuestion[];
  graph: ConceptLink[];
  stages: PipelineStage[];
  totalLatencyMs: number;
}

export const PIPELINE_STAGES: Pick<PipelineStage, 'id' | 'label'>[] = [
  { id: 'ingest', label: 'Ingest & tokenize' },
  { id: 'score', label: 'Semantic sentence scoring' },
  { id: 'schedule', label: 'NPU graph scheduling' },
  { id: 'extract', label: 'Concept & definition extraction' },
  { id: 'synthesize', label: 'Socratic graph synthesis' },
];

const STOP_WORDS = new Set(
  `a an the and or but if then than of to in on at for from by with about as into through during before after above below
  is are was were be been being have has had do does did can could should would may might must will this that these those
  it its they them their we our you your he she his her which who what when where why how not no all any some most more
  less very also just only such each both other another same different one two first second third`.split(/\s+/),
);

const DEFINITION_VERBS = String.raw`is|are|means|mean|refers to|refer to|is defined as|are defined as|is called|are called|consists of|consist of|states that|state that`;
const MIN_TERM_LENGTH = 2;
const SEMANTIC_GROUPS = [
  new Set(['cause', 'causes', 'reason', 'because', 'result', 'results', 'leads', 'produces']),
  new Set(['change', 'changes', 'alter', 'affect', 'affects', 'modify', 'influence']),
  new Set(['increase', 'increases', 'rise', 'grow', 'growth', 'higher', 'greater']),
  new Set(['decrease', 'decreases', 'reduce', 'reduction', 'lower', 'less']),
  new Set(['resist', 'resistance', 'oppose', 'opposition', 'prevent', 'prevents']),
  new Set(['process', 'method', 'technique', 'procedure', 'system']),
  new Set(['speed', 'rate', 'velocity', 'fast', 'rapid']),
  new Set(['energy', 'power', 'work', 'capacity']),
  new Set(['law', 'rule', 'principle', 'standard']),
];

function normalize(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9\u0900-\u097f\u0c00-\u0c7f]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function contentWords(value: string): string[] {
  return normalize(value)
    .split(' ')
    .filter((word) => word.length >= MIN_TERM_LENGTH && !STOP_WORDS.has(word));
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/[*_`>#]/g, '').trim())
    .filter((sentence) => sentence.length > 12);
}

function cleanTerm(value: string): string {
  return value
    .replace(/^[\s*#"'`([{]+|[\s*"'`),;:.!?}\]]+$/g, '')
    .replace(/^(the|a|an)\s+/i, '')
    .trim();
}

function makeId(value: string): string {
  return normalize(value).replace(/\s+/g, '-').slice(0, 48) || 'concept';
}

interface Candidate {
  term: string;
  normalized: string;
  score: number;
  sourceSentence: string;
}

interface ScoredSentence {
  text: string;
  score: number;
}

function scoreSentences(sentences: string[]): ScoredSentence[] {
  return sentences.map((text) => {
    const words = contentWords(text);
    const uniqueWords = new Set(words);
    const definitional = new RegExp(String.raw`\b${DEFINITION_VERBS}\b`, 'i').test(text);
    const hasEmphasis = /\*\*[^*]+\*\*|__[^_]+__/.test(text);
    return {
      text,
      score: uniqueWords.size / Math.sqrt(Math.max(words.length, 1)) + (definitional ? 1.5 : 0) + (hasEmphasis ? 1 : 0),
    };
  });
}

function extractCandidates(text: string, sentences: ScoredSentence[]): Candidate[] {
  const candidates = new Map<string, Candidate>();
  const add = (rawTerm: string, sentence: ScoredSentence, weight: number) => {
    const term = cleanTerm(rawTerm);
    const normalized = normalize(term);
    const words = contentWords(term);
    if (!term || words.length === 0 || normalized.length < MIN_TERM_LENGTH) return;
    const existing = candidates.get(normalized);
    if (existing) {
      existing.score += weight + sentence.score * 0.1;
      if (sentence.text.length > existing.sourceSentence.length) existing.sourceSentence = sentence.text;
      return;
    }
    candidates.set(normalized, { term, normalized, score: weight + sentence.score * 0.1, sourceSentence: sentence.text });
  };

  for (const sentence of sentences) {
    const definition = sentence.text.match(
      new RegExp(
        String.raw`(?:^|[,;])\s*([A-Za-z][A-Za-z0-9’'-]*(?:\s+(?:[a-z][A-Za-z0-9’'-]*|[A-Z][A-Za-z0-9’'-]*)){0,4})\s+(?:${DEFINITION_VERBS})\s+`,
      ),
    );
    if (definition) add(definition[1], sentence, 8);

    for (const match of sentence.text.matchAll(/\*\*([^*]{2,60})\*\*|__([^_]{2,60})__/g)) {
      add(match[1] || match[2], sentence, 7);
    }

    for (const match of sentence.text.matchAll(
      /\b[A-Z][A-Za-z0-9’'-]*(?:\s+(?:[A-Z][A-Za-z0-9’'-]*|of|the|and|for|in|to)){0,3}\b/g,
    )) {
      const candidate = match[0];
      if (/^(The|This|These|Those|When|Where|What|How|However|For|In|A|An)\b/.test(candidate)) continue;
      if (
        candidate.split(/\s+/).length === 1 &&
        sentence.text.slice(0, match.index).trim().length === 0 &&
        candidate !== candidate.toUpperCase()
      ) continue;
      add(candidate, sentence, 1.5);
    }
  }

  const wordCounts = new Map<string, number>();
  for (const word of contentWords(text)) wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  for (const candidate of candidates.values()) {
    const hits = contentWords(candidate.term).reduce((sum, word) => sum + (wordCounts.get(word) || 0), 0);
    candidate.score += Math.min(hits, 8) * 0.3;
    const definitionMatch = candidate.sourceSentence.match(
      new RegExp(String.raw`\b${DEFINITION_VERBS}\b`, 'i'),
    );
    if (definitionMatch) candidate.score += 2;
  }

  return [...candidates.values()].sort(
    (left, right) => right.score - left.score || left.term.localeCompare(right.term),
  );
}

function getDefinition(candidate: Candidate, sentences: string[]): string {
  const escapedTerm = candidate.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const directDefinition = sentences.find((sentence) =>
    new RegExp(
      String.raw`(?:^|[,;])\s*${escapedTerm}\s+(?:${DEFINITION_VERBS})\b`,
      'i',
    ).test(sentence),
  );
  if (directDefinition) return directDefinition.replace(/\s+/g, ' ').trim();

  const definitionSentence = sentences.find((sentence) => {
    const normalSentence = normalize(sentence);
    return (
      normalSentence.includes(candidate.normalized) &&
      new RegExp(String.raw`\b${DEFINITION_VERBS}\b`, 'i').test(sentence)
    );
  });
  const source = definitionSentence || candidate.sourceSentence;
  return source.replace(/\s+/g, ' ').trim();
}

function createQuestions(concepts: StudyConcept[]): StudyQuestion[] {
  const eligible = concepts.filter((concept) => contentWords(concept.term).length > 0).slice(0, 8);
  return eligible.map((concept, index) => {
    const escapedTerm = concept.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cloze = new RegExp(escapedTerm, 'i');
    const hasCloze = cloze.test(concept.sourceSentence);
    const prompt = hasCloze
      ? concept.sourceSentence.replace(cloze, '________')
      : `Which concept is described by this note? "${concept.definition}"`;
    const distractors = concepts
      .filter((item) => item.id !== concept.id && normalize(item.term) !== normalize(concept.term))
      .slice((index * 2) % Math.max(1, concepts.length - 1))
      .map((item) => item.term)
      .filter((term) => normalize(term) !== normalize(concept.term))
      .slice(0, 3);
    const options = [concept.term, ...distractors];
    const seed = [...concept.term].reduce((sum, char) => sum + char.charCodeAt(0), index);
    const shift = seed % options.length;
    const shuffled = options.map((_, optionIndex) => options[(optionIndex + shift) % options.length]);
    return {
      id: `${concept.id}-question`,
      prompt,
      options: shuffled,
      answer: concept.term,
      explanation: concept.definition,
    };
  });
}

function synthesizeGraph(concepts: StudyConcept[]): ConceptLink[] {
  const links: ConceptLink[] = [];
  for (let left = 0; left < concepts.length; left += 1) {
    for (let right = left + 1; right < concepts.length; right += 1) {
      const leftWords = new Set(contentWords(concepts[left].sourceSentence));
      const sharedTerms = contentWords(concepts[right].sourceSentence)
        .filter((word) => leftWords.has(word) && word.length > 3)
        .filter((word, index, words) => words.indexOf(word) === index)
        .slice(0, 3);
      if (sharedTerms.length > 0) {
        links.push({
          from: concepts[left].id,
          to: concepts[right].id,
          sharedTerms,
        });
      }
    }
  }
  return links.slice(0, Math.min(24, concepts.length * 2));
}

export async function runStudyPipeline(
  text: string,
  onStage?: (stages: PipelineStage[], tokenCount: number) => void,
): Promise<StudyAnalysis> {
  const stages: PipelineStage[] = PIPELINE_STAGES.map((stage) => ({
    ...stage,
    status: 'waiting',
    latencyMs: 0,
  }));
  let tokenCount = 0;
  let sentences: string[] = [];
  let scoredSentences: ScoredSentence[] = [];
  let candidates: Candidate[] = [];
  let concepts: StudyConcept[] = [];
  let flashcards: StudyFlashcard[] = [];
  let questions: StudyQuestion[] = [];
  let graph: ConceptLink[] = [];

  const updateStage = (index: number, status: PipelineStage['status'], latencyMs = 0) => {
    stages[index] = { ...stages[index], status, latencyMs };
    onStage?.(stages.map((stage) => ({ ...stage })), tokenCount);
  };
  const runStage = async (index: number, task: () => void) => {
    updateStage(index, 'running');
    const stageStartedAt = performance.now();
    task();
    const latencyMs = performance.now() - stageStartedAt;
    updateStage(index, 'done', latencyMs);
    await new Promise<void>((resolve) => setTimeout(resolve, 90));
  };

  await runStage(0, () => {
    tokenCount = text.trim().split(/\s+/).filter(Boolean).length;
    sentences = splitSentences(text);
  });
  await runStage(1, () => {
    scoredSentences = scoreSentences(sentences);
    candidates = extractCandidates(text, scoredSentences);
  });
  await runStage(2, () => {
    candidates = candidates.slice(0, 12).sort((left, right) => right.score - left.score);
  });
  await runStage(3, () => {
    concepts = candidates.map((candidate) => ({
      id: makeId(candidate.term),
      term: candidate.term,
      definition: getDefinition(candidate, sentences),
      sourceSentence: candidate.sourceSentence,
      score: Math.round(candidate.score * 10) / 10,
    }));
    flashcards = concepts.map((concept) => ({
      id: `${concept.id}-card`,
      front: `In your notes, what does ${concept.term} mean?`,
      back: concept.definition,
      conceptId: concept.id,
    }));
    questions = createQuestions(concepts);
  });
  await runStage(4, () => {
    graph = synthesizeGraph(concepts);
  });

  return {
    tokenCount,
    sentenceCount: sentences.length,
    concepts,
    flashcards,
    questions,
    graph,
    stages,
    totalLatencyMs: stages.reduce((total, stage) => total + stage.latencyMs, 0),
  };
}

export function scoreAnswer(answer: string, concept: StudyConcept): number {
  const expected = new Set(contentWords(`${concept.term} ${concept.definition}`));
  const actual = new Set(contentWords(answer));
  if (actual.size === 0 || expected.size === 0) return 0;

  const semanticMatch = (word: string, candidate: string) => {
    if (candidate === word || (word.length > 5 && candidate.startsWith(word.slice(0, -2)))) return true;
    return SEMANTIC_GROUPS.some((group) => group.has(word) && group.has(candidate));
  };
  let matchedWeight = 0;
  let expectedWeight = 0;
  for (const word of expected) {
    const weight = word.length > 7 ? 1.5 : 1;
    expectedWeight += weight;
    if ([...actual].some((candidate) => semanticMatch(word, candidate))) {
      matchedWeight += weight;
    }
  }
  const overlap = matchedWeight / expectedWeight;
  const phraseMatch = normalize(answer).includes(normalize(concept.term)) ? 0.2 : 0;
  return Math.min(100, Math.round((overlap + phraseMatch) * 100));
}
