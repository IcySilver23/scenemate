import { describe, expect, it } from 'vitest';
import { priorityFirst, sortPriorityFirst } from './watchlist';

describe('priority watchlist order', () => {
  it('puts priority titles first and keeps their priority order', () => {
    expect(priorityFirst(['a', 'b', 'c', 'd'], ['c', 'a'])).toEqual(['c', 'a', 'b', 'd']);
    expect(priorityFirst(['a', 'b'], ['missing', 'b'])).toEqual(['b', 'a']);
  });

  it('keeps priority titles first after any other sort', () => {
    const rows = [
      { id: 'normal-1', value: 10 },
      { id: 'priority-2', value: 1 },
      { id: 'normal-2', value: 30 },
      { id: 'priority-1', value: 20 },
    ];
    const sorted = sortPriorityFirst(rows, ['priority-1', 'priority-2'], (row) => row.id);
    expect(sorted.map((row) => row.id)).toEqual(['priority-1', 'priority-2', 'normal-1', 'normal-2']);
  });
});
