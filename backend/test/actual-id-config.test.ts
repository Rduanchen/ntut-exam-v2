import { describe, expect, it } from 'vitest';
import { examConfigSchema } from '../src/schemas/config.schema';
import { buildExamConfig } from './fixtures/exam-config.fixture';

describe('Actual question IDs in exam configuration', () => {
  it.each(['Q2', 'Q999', '0', 'part.one', '題目_一-2', 'x'.repeat(80), '題'.repeat(26)])('accepts opaque ID %s', id => {
    const config = buildExamConfig();
    config.sections[0].puzzles[0].id = id;
    expect(examConfigSchema.safeParse(config).success).toBe(true);
  });

  it.each(['', ' ', '\t\n', ' Q1', 'Q1 ', 'part one', 'a/b', 'a\\b', '.', '..',
    '__proto__', 'constructor', 'prototype', 'x'.repeat(81), '題'.repeat(27), 1, null])('rejects invalid question ID %j', id => {
    const config = buildExamConfig();
    const puzzle = { ...config.sections[0].puzzles[0], id };
    const input = { ...config, sections: [{ ...config.sections[0], puzzles: [puzzle] }] };
    expect(examConfigSchema.safeParse(input).success).toBe(false);
  });

  it('rejects duplicate actual IDs across sections', () => {
    const config = buildExamConfig();
    config.sections.push({ ...config.sections[0], id: 'S2' });
    expect(examConfigSchema.safeParse(config).success).toBe(false);
  });

  it('rejects duplicate actual IDs within one section', () => {
    const config = buildExamConfig();
    config.sections[0].puzzles.push({ ...config.sections[0].puzzles[0] });
    expect(examConfigSchema.safeParse(config).success).toBe(false);
  });
});
