import { describe, expect, it } from 'vitest';
import { moodFeatures, parseExcludedGenres, parseMoodText, parseRuntimeLimit } from './moodParser';

describe('natural-language mood parsing', () => {
  it('parses the example request into tags and a two-hour runtime cap', () => {
    const mood = parseMoodText('We want something emotional and confusing with a good plot twist, but nothing longer than two hours.');
    expect(mood.tags).toEqual(expect.arrayContaining(['emotional', 'confusing', 'twist']));
    expect(mood.maxRuntime).toBe(120);
    expect(mood.text).toContain('emotional');
  });

  it('reads runtime limits in minutes, words and numeric hours', () => {
    expect(parseRuntimeLimit('nothing over 100 minutes')).toBe(100);
    expect(parseRuntimeLimit('under ninety minutes')).toBe(90);
    expect(parseRuntimeLimit('only have time for 1.5 hours')).toBe(90);
    expect(parseRuntimeLimit('less than 2 hrs')).toBe(120);
    expect(parseRuntimeLimit('a fun action movie')).toBeUndefined();
  });

  it('ignores absurd runtime values', () => {
    expect(parseRuntimeLimit('under 5 minutes')).toBeUndefined();
    expect(parseRuntimeLimit('shorter than 10 hours')).toBeUndefined();
  });

  it('extracts excluded genres from negative mood statements', () => {
    expect(parseExcludedGenres('no horror and nothing romantic')).toContain('Horror');
    expect(parseExcludedGenres('nothing too scary')).toContain('Horror');
    expect(parseExcludedGenres('avoid sci-fi tonight')).toContain('Science Fiction');
    expect(parseExcludedGenres('skip the documentary')).toContain('Documentary');
    expect(parseExcludedGenres('we love horror')).toEqual([]);
  });

  it('stores mood exclusions on the parsed mood for session-only filtering', () => {
    const mood = parseMoodText('Something funny but no horror, under 95 minutes');
    expect(mood.excludedGenres).toEqual(['Horror']);
    expect(mood.maxRuntime).toBe(95);
    expect(mood.tags).toEqual(expect.arrayContaining(['funny']));
  });

  it('maps mood tags to explainable features', () => {
    const features = moodFeatures(['twist', 'confusing', 'slowburn']);
    expect(features).toEqual(expect.arrayContaining(['theme:twist', 'theme:psychological', 'theme:nonlinear', 'theme:slowburn']));
    expect(moodFeatures([])).toEqual([]);
  });

  it('returns an empty mood for blank input', () => {
    expect(parseMoodText('   ')).toEqual({ text: '', tags: [] });
  });
});
