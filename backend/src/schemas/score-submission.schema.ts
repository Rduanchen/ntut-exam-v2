import { z } from 'zod';
import type { ExamConfig } from './config.schema';

const testCase = z.object({
  status: z.string().optional(),
  statusCode: z.string().optional(),
}).passthrough().refine(value => value.status !== undefined || value.statusCode !== undefined, 'Test case status required');
const puzzleResult = z.object({
  subtasks: z.array(z.object({ visible: z.array(testCase), hidden: z.array(testCase) }).passthrough()),
  specialRuleResults: z.array(z.object({ ruleId: z.string(), passed: z.boolean() }).passthrough()).optional(),
}).passthrough();

/** Validate identities and structure while preserving the student's judged scores. */
export function scoreSubmissionSchema(config: ExamConfig) {
  const questions = new Map(config.sections.flatMap(section => section.puzzles).map(puzzle => [puzzle.id, puzzle]));
  return z.object({
    score: z.number().finite().nonnegative(),
    puzzleResults: z.unknown().superRefine((raw, context) => {
      // Check own keys before Zod's record parser can discard prototype keys.
      if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const id of Object.keys(raw)) {
          if (!questions.has(id)) context.addIssue({ code: 'custom', path: [id], message: `Unknown question ID: ${id}` });
        }
      }
    }).pipe(z.record(puzzleResult).superRefine((results, context) => {
      for (const [id, result] of Object.entries(results)) {
        const puzzle = questions.get(id)!; // Raw keys have passed the configured-ID check.
        if (result.subtasks.length !== puzzle.subtasks.length) {
          context.addIssue({ code: 'custom', path: [id, 'subtasks'], message: `Subtask count mismatch: ${id}` });
        }
      }
    })).optional(),
    subtaskAmount: z.number().int().nonnegative().optional(),
    passedSubtaskAmount: z.number().int().nonnegative().optional(),
    puzzleAmount: z.number().int().nonnegative().optional(),
    passedPuzzleAmount: z.number().int().nonnegative().optional(),
  });
}
