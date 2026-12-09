import { describe, expect, it } from 'vitest';
import { shallowMount } from '@vue/test-utils';
import ScoreTable from '../src/views/score/components/ScoreTable.vue';
import SubmissionDetails from '../src/components/SubmissionDetails.vue';
const config = { sections: [{ id: 's', title: 'Section', puzzles: [{ id: 'Q2', title: 'First', subtasks: [] }, { id: 'Q1', title: 'Second', subtasks: [] }] }] };
const passed = { subtasks: [{ visible: [{ status: 'AC' }], hidden: [] }] };
describe('score view exact identity', () => {
  it.each([false, true])('looks up only configured IDs when reversed=%s', reversed => {
    const exam = structuredClone(config); if (reversed) exam.sections[0].puzzles.reverse();
    const record = { puzzleResults: { Q1: passed } };
    const table = shallowMount(ScoreTable, { props: { config: exam, items: [], loading: false, search: '' } });
    const details = shallowMount(SubmissionDetails, { props: { examConfig: exam, scoreRecord: record } });
    expect((table.vm as any).getPuzzleResult(record, 'Q2')).toBeUndefined();
    expect((details.vm as any).getPuzzleResult('Q2')).toBeUndefined();
    expect((table.vm as any).getPuzzleResult(record, 'Q1')).toEqual(passed);
    expect((details.vm as any).getPuzzleResult('Q1')).toEqual(passed);
    table.unmount(); details.unmount();
  });
});
