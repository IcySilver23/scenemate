import { describe, expect, it } from 'vitest';
import { matchesMoodTopic, movieMatchesMood, moodFeatures, parseExcludedGenres, parseMoodText, parseNonEnglish, parseRuntimeLimit } from './moodParser';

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

  it('reads explicit topic and hidden-gem requests from a mood note', () => {
    const xmas = parseMoodText("christmas movies that arent popular but just as good");
    expect(xmas.requiredTopics).toEqual(['christmas']);
    expect(xmas.unpopular).toBe(true);

    const isekai = parseMoodText('an isekai');
    expect(isekai.requiredTopics).toEqual(['isekai']);
    expect(isekai.requiredGenres).toBeUndefined();

    expect(parseMoodText('a heist movie').requiredTopics).toEqual(['heist']);
    expect(parseMoodText('time loop movies').requiredTopics).toEqual(['timeloop']);
    expect(parseMoodText('a horror movie').requiredGenres).toEqual(['Horror']);
    expect(parseMoodText('only comedies').requiredGenres).toEqual(['Comedy']);
    expect(parseMoodText('no horror, something funny').requiredGenres).toBeUndefined();
    expect(parseMoodText('hidden gem underrated sci-fi').unpopular).toBe(true);
  });

  it('parses common compound mood wording', () => {
    expect(parseMoodText('a rom-com').requiredTopics).toEqual(['romcom']);
    expect(parseMoodText('romantic comedy').requiredTopics).toEqual(['romcom']);
    const cozy = parseMoodText('cozy mystery');
    expect(cozy.requiredTopics).toEqual(['cozymystery']);
    expect(cozy.tags).toEqual(expect.arrayContaining(['comfort', 'mystery']));
    expect(parseMoodText('cosy mystery').requiredTopics).toEqual(['cozymystery']);
    const teen = parseMoodText('teen horror');
    expect(teen.requiredTopics).toEqual(['teenhorror']);
    expect(teen.tags).toEqual(expect.arrayContaining(['scary']));
    expect(parseMoodText('animated family').requiredTopics).toEqual(['animated-family']);
    expect(parseMoodText('family animated').requiredTopics).toEqual(['animated-family']);
    expect(parseMoodText('documentary crime').requiredTopics).toEqual(['documentary-crime']);
    expect(parseMoodText('true crime documentary').requiredTopics).toEqual(['documentary-crime']);
    expect(parseMoodText('crime documentaries').requiredTopics).toEqual(['documentary-crime']);
  });

  it('parses requests for non-English titles', () => {
    expect(parseNonEnglish('non-English picks')).toBe(true);
    expect(parseNonEnglish('foreign films')).toBe(true);
    expect(parseNonEnglish('something with subtitles')).toBe(true);
    expect(parseNonEnglish('not in English')).toBe(true);
    expect(parseNonEnglish('no subtitles please')).toBe(false);
    expect(parseNonEnglish('funny movie')).toBe(false);
    const mood = parseMoodText('non-English picks');
    expect(mood.nonEnglish).toBe(true);
    expect(mood.requiredTopics).toBeUndefined();
    expect(parseMoodText('foreign films with subtitles').nonEnglish).toBe(true);
  });

  it('matches compound topics and non-English requests', () => {
    const romcom = parseMoodText('a rom-com');
    expect(movieMatchesMood(romcom, { genres: ['Romance', 'Comedy'] })).toBe(true);
    expect(movieMatchesMood(romcom, { genres: ['Romance'] })).toBe(false);

    const cozy = parseMoodText('cozy mystery');
    expect(movieMatchesMood(cozy, { genres: ['Mystery'] })).toBe(true);
    expect(movieMatchesMood(cozy, { genres: ['Comedy'] })).toBe(false);

    const teen = parseMoodText('teen horror');
    expect(movieMatchesMood(teen, { genres: ['Horror'], title: 'Scream', overview: 'Teens face a killer.' })).toBe(true);
    expect(movieMatchesMood(teen, { genres: ['Horror'], title: 'The Old House', overview: 'A quiet haunted house.' })).toBe(false);
    expect(movieMatchesMood(teen, { genres: ['Comedy'], title: 'Teen Party', overview: 'High school fun.' })).toBe(false);

    const family = parseMoodText('animated family');
    expect(movieMatchesMood(family, { genres: ['Animation', 'Family'] })).toBe(true);
    expect(movieMatchesMood(family, { genres: ['Animation'] })).toBe(false);

    const doc = parseMoodText('documentary crime');
    expect(movieMatchesMood(doc, { genres: ['Documentary', 'Crime'] })).toBe(true);
    expect(movieMatchesMood(doc, { genres: ['Documentary'] })).toBe(false);
    expect(movieMatchesMood(doc, { genres: ['Crime'] })).toBe(false);

    const foreign = parseMoodText('non-English picks');
    expect(movieMatchesMood(foreign, { genres: ['Drama'], originalLanguage: 'ja' })).toBe(true);
    expect(movieMatchesMood(foreign, { genres: ['Drama'], originalLanguage: 'en' })).toBe(false);
    expect(movieMatchesMood(foreign, { genres: ['Drama'] })).toBe(false);
  });

  it('matches topics against titles and requires anime for isekai', () => {
    expect(matchesMoodTopic('christmas', { title: 'The Holdovers', keywords: ['christmas', 'holiday'] })).toBe(true);
    expect(matchesMoodTopic('christmas', { title: 'The Godfather', keywords: ['mafia'] })).toBe(false);
    expect(matchesMoodTopic('isekai', { title: 'Re:ZERO -Starting Life in Another World-', genres: ['Animation'], originalLanguage: 'ja' })).toBe(true);
    expect(matchesMoodTopic('isekai', { title: 'Another World', genres: ['Drama'], originalLanguage: 'en' })).toBe(false);
    expect(matchesMoodTopic('anime', { title: 'Akira', genres: ['Animation'], originalLanguage: 'ja' })).toBe(true);
    const mood = parseMoodText('an isekai');
    expect(movieMatchesMood(mood, { title: 'Isekai Quartet', genres: ['Animation'], originalLanguage: 'ja' })).toBe(true);
    expect(movieMatchesMood(mood, { title: 'Christmas in July', genres: ['Comedy'], originalLanguage: 'en' })).toBe(false);
  });
});
