import assert from 'node:assert/strict';
import test from 'node:test';
const { ChatRunFeedback, RunFeedbackObservations } = await import(new URL('../browser/chat-run-feedback.js', import.meta.url).href);
interface ChatRunTarget { identity: string; work: string; session: string; run: string }
interface RunFeedbackFacts { id: string; sessionId: string; status: string; cursor: number; error?: string; executionError?: string }
const target: ChatRunTarget = { identity: 'one', work: 'work', session: 'session', run: 'run-original' };
const run = (extra: Partial<RunFeedbackFacts> = {}) => ({ id: target.run, sessionId: target.session, status: 'running', cursor: 2, ...extra });
function fixture() {
  const tracker = new ChatRunFeedback(), observations = new RunFeedbackObservations();
  tracker.setIdentity('one');
  const retired: ChatRunTarget[] = [];
  const observe = () => tracker.observe(
    (item: ChatRunTarget) => observations.get(item.work, item.session, item.run),
    (item: ChatRunTarget) => {
      retired.push(item);
      observations.forget(item.work, item.session, item.run);
    },
  );
  const problems = () => tracker.problems(target.work, target.session) as Readonly<RunFeedbackFacts>[];
  return { tracker, observations, observe, problems, retired };
}

test('Chat feedback ignores arbitrary historical Runs and requires exact acceptance', () => {
  const { tracker, observations, observe, problems } = fixture();
  observations.record('work', run({ status: 'failed', error: 'Old history' }), true);
  observe();
  assert.deepEqual(problems(), []);
  assert.equal(tracker.accept({ ...target, identity: 'obsolete' }), false);
  tracker.accept(target);
  observe();
  assert.equal(problems()[0]?.error, 'Old history');
});

test('a reconnect only retires the unknown observation after a fresh confirmed read', () => {
  const { tracker, observations, observe, problems } = fixture();
  tracker.accept(target);
  observations.record('work', run(), true);
  observations.record('work', run({ error: 'Stream lost' }), false);
  observe();
  observations.record('work', run(), false);
  observe();
  assert.equal(problems()[0]?.error, 'Stream lost');
  observations.record('work', run({ cursor: 3 }), true);
  observe();
  assert.deepEqual(problems(), []);
});

test('terminal failure is retained only for its original Conversation', () => {
  const { tracker, observations, observe, problems } = fixture();
  tracker.accept(target);
  observations.record('work', run({ status: 'failed', error: 'Model rejected' }), true);
  observe();
  tracker.accept({ ...target, run: 'later-run', session: 'other' });
  observations.record('work', run({ id: 'later-run', sessionId: 'other', status: 'succeeded' }), true);
  observe();
  assert.deepEqual(tracker.problems('work', 'other'), []);
  assert.deepEqual(tracker.problems('other-work', 'session'), []);
  assert.equal(problems()[0]?.error, 'Model rejected');
});

test('a successful or cancelled Run retires only its exact observation', () => {
  for (const status of ['succeeded', 'cancelled'] as const) {
    const { tracker, observations, observe, problems, retired } = fixture();
    tracker.accept(target);
    observations.record('work', run({ error: 'Stream lost' }), false);
    observe();
    observations.record('work', run({ status }), true);
    observe();
    assert.deepEqual(retired, [target]);
    assert.deepEqual(problems(), []);
    assert.equal(observations.get('work', 'session', target.run), undefined);
  }
});

test('identity change rejects old acceptance and clears original Conversation evidence', () => {
  const { tracker, observations, observe, problems } = fixture();
  tracker.accept(target);
  observations.record('work', run({ error: 'Original error' }), false);
  observe();
  tracker.setIdentity('two');
  assert.equal(tracker.accept(target), false);
  observe();
  assert.deepEqual(problems(), []);
});

test('execution error is retained even if the Run has completed output', () => {
  for (const status of ['accepted', 'succeeded'] as const) {
    const { tracker, observations, observe, problems, retired } = fixture();
    tracker.accept(target);
    observations.record('work', run({ status, executionError: 'Known execution failure' }), true);
    observe();
    observations.record('work', run(), true);
    observe();
    assert.equal(problems()[0]?.executionError, 'Known execution failure');
    assert.deepEqual(retired, []);
  }
});
