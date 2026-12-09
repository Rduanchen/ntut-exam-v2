import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { examConfigSchema } from '../../../../src/schemas/config.schema';
import { scoreSubmissionSchema } from '../../../../src/schemas/score-submission.schema';
const rawContract = JSON.parse(readFileSync(resolve(__dirname, '../../../fixtures/actual-question-ids.fixture.json'), 'utf8'));
const contractConfig = examConfigSchema.parse(rawContract.config);
const contract = { config: contractConfig, submission: scoreSubmissionSchema(contractConfig).parse(rawContract.submission) };
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../../src/app';
import { User } from '../../../../src/models/user.model';
import { ScoreBoard } from '../../../../src/models/score-board.model';
import { SystemSettings } from '../../../../src/models/system-settings.model';
import { Submission } from '../../../../src/models/submission.model';
import { CodeStorageService } from '../../../../src/services/code-storage.service';
import { SocketService } from '../../../../src/sockets/socket.service';
import { ExamState } from '../../../../src/services/exam-state.service';
import { buildExamConfig } from '../../../fixtures/exam-config.fixture';
import { seedExamPhase } from '../../../helpers/exam-phase';
import { TestClient } from '../../../helpers/test-client';

const actualIds = ['Q2', 'Q1', 'Q999', '0', 'part.one'];
const studentId = 'actual-id-student';
const questionResult = (status = 'AC') => ({
  subtasks: [{ visible: [{ status }], hidden: [] }],
  specialRuleResults: [],
});

describe('Student submissions preserve actual configured question IDs', () => {
  let client: TestClient;

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(SocketService, 'triggerScoreUpdateEvent').mockImplementation(() => {});
    vi.spyOn(SocketService, 'triggerDataUpdateEvent').mockImplementation(() => {});
    await seedExamPhase(ExamState.IN_PROGRESS);
    const config = buildExamConfig();
    const template = config.sections[0].puzzles[0];
    config.sections[0].puzzles = actualIds.map(id => ({
      ...template, id, subtasks: [template.subtasks[0]],
    }));
    await SystemSettings.upsert({ name: 'exam_config', value: JSON.stringify(config) });
    await User.create({ testId: studentId, name: 'Actual IDs', ipAddress: null });
    client = new TestClient(createApp());
    await client.registerDevice('actual-id-device');
    const login = await client.login(studentId);
    expect(login.response.status).toBe(200);
  });

  it('stores all exact score keys and client aggregates without deriving order or rejudging', async () => {
    const puzzleResults = Object.fromEntries(actualIds.map((id, index) => [
      id, questionResult(index === 0 ? 'AC' : 'WA'),
    ]));
    const aggregates = { score: 73, subtaskAmount: 5, passedSubtaskAmount: 2,
      puzzleAmount: 5, passedPuzzleAmount: 1 };
    const response = await client.post('/user/submissions/score', { ...aggregates, puzzleResults });
    expect(response.status).toBe(200);
    const stored = await ScoreBoard.findOne({ where: { testId: studentId } });
    expect(stored).not.toBeNull();
    expect(stored!.puzzleResults).toEqual(puzzleResults);
    expect(stored!.get({ plain: true })).toMatchObject(aggregates);
  });

  it.each(actualIds)('stores code under the exact configured ID %s', async questionId => {
    const codeContent = `print(${JSON.stringify(questionId)})`;
    const response = await client.post('/user/submissions/code', {
      questionId, language: 'Python', codeContent,
    });
    expect(response.status).toBe(200);
    expect(await CodeStorageService.getLatestCodeAsString(studentId, questionId)).toBe(codeContent);
    expect(await CodeStorageService.getSubmittedQuestionIds(studentId)).toEqual([questionId]);
  });

  it.each(['Q3', 'Q1000', '1', 'PART.ONE'])('rejects unknown code ID %s without changing saved code', async questionId => {
    await CodeStorageService.upsertSubmission(studentId, {
      questionId: 'Q2', language: 'Python', codeContent: 'print("original")',
    });
    const before = (await Submission.findAll()).map(row => row.get({ plain: true }));
    const response = await client.post('/user/submissions/code', {
      questionId, language: 'Python', codeContent: 'print("replacement")',
    });
    expect(response.status).toBe(400);
    expect((await Submission.findAll()).map(row => row.get({ plain: true }))).toEqual(before);
  });

  it('stores the exact shared student submission used by spreadsheet synchronization', async () => {
    await SystemSettings.upsert({ name: 'exam_config', value: JSON.stringify(contract.config) });
    const response = await client.post('/user/submissions/score', contract.submission);
    expect(response.status).toBe(200);
    const stored = (await ScoreBoard.findOne({ where: { testId: studentId } }))!;
    expect(stored.get({ plain: true })).toMatchObject(contract.submission);
    expect(stored.puzzleResults).toEqual(contract.submission.puzzleResults);
  });

  const invalidResults: Array<[string, unknown]> = [
    ['prototype key', JSON.parse(JSON.stringify({ placeholder: questionResult() }).replace('placeholder', '__proto__'))],
    ['unknown question', { Q3: questionResult() }],
    ['numeric position alias', { '1': questionResult() }],
    ['case changed ID', { 'PART.ONE': questionResult() }],
    ['array', [questionResult()]],
    ['stringified object', JSON.stringify({ Q2: questionResult() })],
    ['null', null],
    ['number', 12],
    ['missing testcase status', { Q2: { subtasks: [{ visible: [{}], hidden: [] }] } }],
    ['null question', { Q2: null }],
    ['array question', { Q2: [] }],
    ['missing subtasks', { Q2: {} }],
    ['subtasks object', { Q2: { subtasks: {} } }],
    ['wrong subtask count', { Q2: { subtasks: [] } }],
    ['too many subtasks', { Q2: { subtasks: [questionResult().subtasks[0], questionResult().subtasks[0]] } }],
    ['array subtask', { Q2: { subtasks: [[]] } }],
    ['null subtask', { Q2: { subtasks: [null] } }],
    ['missing visible and hidden', { Q2: { subtasks: [{}] } }],
    ['missing hidden', { Q2: { subtasks: [{ visible: [] }] } }],
    ['missing visible', { Q2: { subtasks: [{ hidden: [] }] } }],
    ['visible object', { Q2: { subtasks: [{ visible: {}, hidden: [] }] } }],
    ['hidden null', { Q2: { subtasks: [{ visible: [], hidden: null }] } }],
    ['rule results object', { Q2: { ...questionResult(), specialRuleResults: {} } }],
    ['rule results null', { Q2: { ...questionResult(), specialRuleResults: null } }],
  ];

  it.each(invalidResults)('rejects %s and preserves the complete existing scoreboard', async (_label, puzzleResults) => {
    await ScoreBoard.create({ testId: studentId, score: 91,
      puzzleResults: { Q2: questionResult('WA') },
      lastSubmitTime: new Date('2026-01-01T00:00:00Z'),
      subtaskAmount: 5, passedSubtaskAmount: 4, puzzleAmount: 5, passedPuzzleAmount: 3 });
    const original = (await ScoreBoard.findOne({ where: { testId: studentId } }))!.get({ plain: true });
    const response = await client.post('/user/submissions/score', {
      score: 1, puzzleResults, subtaskAmount: 1, passedSubtaskAmount: 0,
      puzzleAmount: 1, passedPuzzleAmount: 0,
    });
    expect(response.status).toBe(400);
    expect((await ScoreBoard.findOne({ where: { testId: studentId } }))!.get({ plain: true })).toEqual(original);
  });

  it.each([
    ['empty result object', {}],
    ['partial question results', { Q999: questionResult('WA') }],
    ['unjudged empty test arrays', { Q2: { subtasks: [{ visible: [], hidden: [] }] } }],
    ['statusCode case', { Q2: { subtasks: [{ visible: [{ statusCode: 'AC' }], hidden: [] }] } }],
    ['system error', { Q2: { subtasks: [{ visible: [{ status: 'SE', reason: 'worker offline' }], hidden: [] }], specialRuleResults: [] } }],
    ['rule engine failure', { Q1: { ...questionResult(), specialRuleResults: [{ ruleId: '__engine_error__', passed: false, reason: 'analyzer unavailable' }] } }],
  ])('accepts %s and preserves the supplied payload and score', async (_label, puzzleResults) => {
    const aggregates = { score: 37, subtaskAmount: 5, passedSubtaskAmount: 3,
      puzzleAmount: 5, passedPuzzleAmount: 2 };
    const response = await client.post('/user/submissions/score', { ...aggregates, puzzleResults });
    expect(response.status).toBe(200);
    const stored = (await ScoreBoard.findOne({ where: { testId: studentId } }))!;
    expect(stored.puzzleResults).toEqual(puzzleResults);
    expect(stored.get({ plain: true })).toMatchObject(aggregates);
  });

  it('retains initialized puzzleResults when the score upload omits that field', async () => {
    const initialized = { Q2: questionResult('WA') };
    await ScoreBoard.create({ testId: studentId, score: 90, puzzleResults: initialized });
    const response = await client.post('/user/submissions/score', { score: 20 });
    expect(response.status).toBe(200);
    const stored = (await ScoreBoard.findOne({ where: { testId: studentId } }))!;
    expect(stored.puzzleResults).toEqual(initialized);
    expect(stored.score).toBe(20);
  });
});
