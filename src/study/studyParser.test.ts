import assert from 'node:assert/strict';
import test from 'node:test';
import { runStudyPipeline, scoreAnswer } from './studyParser';

test('extracts definitions and questions from the actual source text', async () => {
  const source = `photosynthesis is the process by which plants convert light energy into chemical energy. chlorophyll is a green pigment that absorbs light. Photosynthesis depends on chlorophyll to capture energy.`;
  const result = await runStudyPipeline(source);

  assert.ok(result.concepts.some((concept) => concept.term.toLowerCase() === 'photosynthesis'));
  assert.ok(result.concepts.some((concept) => concept.term.toLowerCase() === 'chlorophyll'));
  assert.ok(result.flashcards.every((card) => source.includes(card.back)));
  assert.ok(result.questions.length > 0);
  assert.ok(result.questions.every((question) => source.includes(question.explanation)));
  assert.equal(result.stages.every((stage) => stage.status === 'done'), true);
});

test('generates cloze prompts from the matching source sentence', async () => {
  const source = `Virtual memory is a memory management technique that gives processes a larger address space.`;
  const result = await runStudyPipeline(source);
  const question = result.questions.find((item) => item.answer.toLowerCase() === 'virtual memory');

  assert.ok(question);
  assert.match(question.prompt, /________/);
  assert.doesNotMatch(question.prompt, /virtual memory/i);
});

test('extracts the law name instead of a whole sentence as the concept', async () => {
  const result = await runStudyPipeline(
    `Newton's third law states that for every action force there is an equal and opposite reaction force.`,
  );
  const law = result.concepts.find((concept) => concept.term.toLowerCase() === "newton's third law");

  assert.ok(law);
  assert.ok(law.definition.includes("Newton's third law states that"));
  assert.ok(!result.concepts.some((concept) => concept.term.toLowerCase().includes('there is')));
});

test('prefers a concept own definition over another definition that mentions it', async () => {
  const result = await runStudyPipeline(
    `Newton's second law states that net force equals mass multiplied by acceleration. Acceleration is the rate at which velocity changes over time.`,
  );
  const acceleration = result.concepts.find((concept) => concept.term.toLowerCase() === 'acceleration');

  assert.ok(acceleration);
  assert.match(acceleration.definition, /^Acceleration is the rate/);
  assert.ok(scoreAnswer('Acceleration is the rate of velocity change over time', acceleration) >= 50);
});

test('scores explanations by overlap without exposing the source definition', async () => {
  const result = await runStudyPipeline(
    `Inertia is an object's resistance to a change in its motion. Newton's first law explains inertia.`,
  );
  const inertia = result.concepts.find((concept) => concept.term.toLowerCase() === 'inertia');

  assert.ok(inertia);
  assert.ok(scoreAnswer('resistance to a change in motion', inertia) > scoreAnswer('a type of energy', inertia));
});
