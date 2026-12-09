import { describe, expect, it } from 'vitest';
import { JudgerService } from '../../../src/services/judger.service';
import { ScoreBoard } from '../../../src/models/score-board.model';
import { Submission } from '../../../src/models/submission.model';
import { User } from '../../../src/models/user.model';
import { buildExamConfig } from '../../fixtures/exam-config.fixture';

describe('rejudged result identity', () => {
  it('counts only exact results and merges a rejudged question into its own key', async () => {
    const config = buildExamConfig();
    const second = structuredClone(config.sections[0].puzzles[0]);
    config.sections[0].puzzles[0].id = 'Q2'; second.id = 'Q1';
    config.sections[0].puzzles.push(second);
    await User.create({ testId: 's1', name: 'Example' });
    const passed = { subtasks: second.subtasks.map(() => ({ visible: [{ status: 'AC' }], hidden: [{ status: 'AC' }] })), specialRuleResults: [] };
    await ScoreBoard.create({ testId: 's1', score: 20, puzzleResults: { Q1: passed } });
    await Submission.create({ testId: 's1', questionId: 'Q1', language: 'Python', codeContent: 'pass', autoScore: 20, status: 'Accepted' });
    await JudgerService.syncScoreBoard('s1', {}, config);
    let row = (await ScoreBoard.findOne({ where: { testId: 's1' } }))!;
    expect(row.passedSubtaskAmount).toBe(2);
    expect(row.score).toBe(20); expect(row.puzzleResults).toEqual({ Q1: passed });
    const failed = { subtasks: second.subtasks.map(() => ({ visible: [{ status: 'WA' }], hidden: [] })), specialRuleResults: [] };
    await JudgerService.syncScoreBoard('s1', { Q2: failed }, config);
    row = (await ScoreBoard.findOne({ where: { testId: 's1' } }))!;
    expect(row.puzzleResults).toEqual({ Q1: passed, Q2: failed });
    expect(row.passedSubtaskAmount).toBe(2);
    config.sections[0].puzzles.reverse();
    await JudgerService.syncScoreBoard('s1', {}, config);
    expect((await ScoreBoard.findOne({ where: { testId: 's1' } }))!.puzzleResults).toEqual({ Q1: passed, Q2: failed });
  });
});
