import { describe, expect, it } from 'vitest';
import type { Movie } from '../types';
import {
  FREE_SERVICES_OPTION,
  addDemoFreeProvider,
  buildServiceOptions,
  demoFreeProvider,
  isFreeProvider,
  isStreamingServiceName,
  movieMatchesServices,
  providerMatchesService,
} from './services';

describe('streaming service options', () => {
  it('puts major services first and bundles all free providers into one Free option', () => {
    const options = buildServiceOptions([
      'Mubi', 'Tubi', 'Canal+', 'Netflix', 'Amazon Prime Video', 'Pluto TV',
      'Hulu', 'Disney+', 'The Roku Channel', 'Peacock', 'Freevee',
    ]);

    expect(options.slice(0, 6)).toEqual([
      'Netflix', 'Amazon Prime Video', 'Disney+', 'Hulu', 'Peacock', 'Canal+',
    ]);
    expect(options).toContain(FREE_SERVICES_OPTION);
    expect(options.filter((name) => name === FREE_SERVICES_OPTION)).toHaveLength(1);
    for (const freeName of ['Tubi', 'Pluto TV', 'The Roku Channel', 'Freevee']) {
      expect(options).not.toContain(freeName);
    }
    expect(options.indexOf('Mubi')).toBeGreaterThan(options.indexOf(FREE_SERVICES_OPTION));
  });

  it('keeps only streaming services and removes TV channels and channel add-ons', () => {
    const options = buildServiceOptions([
      'Netflix', 'CBS', 'NBC', 'ABC', 'Fox', 'BBC', 'Bravo', 'Comedy Central', 'TLC',
      'Paramount Plus Amazon Channel', 'Starz Apple TV Channel', 'Roku Premium Channel',
      'Spectrum On Demand', 'Discovery Network', 'YouTube TV', 'Hulu + Live TV',
      'Starz', 'AMC+', 'Discovery+', 'BET+', 'MUBI', 'Shudder',
    ]);
    expect(options).toContain('Netflix');
    expect(options).toContain('Starz');
    expect(options).toContain('AMC+');
    expect(options).toContain('Discovery+');
    expect(options).toContain('BET+');
    expect(options).toContain('MUBI');
    expect(options).toContain('Shudder');
    for (const channel of [
      'CBS', 'NBC', 'ABC', 'Fox', 'BBC', 'Bravo', 'Comedy Central', 'TLC',
      'Paramount Plus Amazon Channel', 'Starz Apple TV Channel', 'Roku Premium Channel',
      'Spectrum On Demand', 'Discovery Network', 'YouTube TV', 'Hulu + Live TV',
    ]) {
      expect(options).not.toContain(channel);
    }
    expect(isStreamingServiceName('The Roku Channel')).toBe(true);
    expect(isStreamingServiceName('Channel 4')).toBe(true);
    expect(isStreamingServiceName('HBO Max Amazon Channel')).toBe(false);
    expect(isStreamingServiceName('NBC')).toBe(false);

    // More channels and live-TV services seen in the live TMDB region lists.
    for (const channel of [
      'ESPN', 'ESPN2', 'Fox Sports', 'Fox Sports 1', 'Sky Sports', 'Bravo TV', 'DisneyNOW',
      'FXNow', 'Global TV', 'KQED', 'Thirteen', 'tru TV', 'Vice TV', 'WETA+', 'Ovation TV',
      'Sling TV Orange', 'Sky Go', '5', '10', '3sat', 'KiKA', 'MagentaTV', 'TELE 5',
      'Molotov TV', 'Tata Play', 'Claro tv+', 'Fetch TV', 'Wedo TV', 'JustWatch TV Free',
    ]) {
      expect(isStreamingServiceName(channel)).toBe(false);
    }
    expect(isStreamingServiceName('ESPN Plus')).toBe(true);
    expect(isStreamingServiceName('FOX One')).toBe(true);
    expect(isStreamingServiceName('DAZN')).toBe(true);
    expect(isStreamingServiceName('ARD Mediathek')).toBe(true);
    expect(isStreamingServiceName('S4C Clic')).toBe(true);
  });

  it('does not list duplicate services that differ only by alias or case', () => {
    const options = buildServiceOptions(['Prime Video', 'Amazon Prime Video', 'Netflix', 'netflix']);
    expect(options.filter((name) => name === 'Netflix')).toHaveLength(1);
    expect(options).toHaveLength(3);
  });
});

describe('streaming service matching', () => {
  it('matches paid services through common TMDB name variants', () => {
    expect(providerMatchesService({ name: 'Amazon Prime Video' }, 'Prime Video')).toBe(true);
    expect(providerMatchesService({ name: 'HBO Max' }, 'Max')).toBe(true);
    expect(providerMatchesService({ name: 'Disney+ Hotstar' }, 'JioHotstar')).toBe(true);
    expect(providerMatchesService({ name: 'Netflix' }, 'Hulu')).toBe(false);
  });

  it('matches the Free option for known free names and free or ads monetization', () => {
    expect(isFreeProvider({ name: 'Tubi' })).toBe(true);
    expect(isFreeProvider({ name: 'Kanopy' })).toBe(true);
    expect(isFreeProvider({ name: 'Some Local Provider', monetization: ['ads'] })).toBe(true);
    expect(isFreeProvider({ name: 'Netflix', monetization: ['flatrate'] })).toBe(false);
    expect(providerMatchesService({ name: 'Pluto TV' }, FREE_SERVICES_OPTION)).toBe(true);
    expect(providerMatchesService({ name: 'Netflix' }, FREE_SERVICES_OPTION)).toBe(false);
  });

  it('matches movies by selected services in the chosen region, with US fallback', () => {
    const movie: Movie = {
      id: 'tmdb-1', title: 'Test', year: 2024, releaseDate: '2024-01-01', runtime: 100,
      genres: ['Drama'], keywords: [], overview: 'Test overview', voteAverage: 7, voteCount: 100,
      popularity: 10, posterPath: '/poster.jpg', backdropPath: '/backdrop.jpg', originalLanguage: 'en',
      providers: {
        US: [{ name: 'Netflix', monetization: ['flatrate'] }],
        GB: [{ name: 'Tubi', monetization: ['free', 'ads'] }],
      },
    };
    expect(movieMatchesServices(movie, 'US', ['Netflix'])).toBe(true);
    expect(movieMatchesServices(movie, 'US', ['Free'])).toBe(false);
    expect(movieMatchesServices(movie, 'GB', ['Free'])).toBe(true);
    expect(movieMatchesServices(movie, 'FR', ['Free'])).toBe(false);
    expect(movieMatchesServices(movie, 'US', [])).toBe(true);
  });

  it('adds deterministic sample free providers for demo titles', () => {
    let key = 'demo';
    for (let i = 0; i < 20 && !demoFreeProvider('US', key); i += 1) key = `${key}-${i}`;
    expect(demoFreeProvider('US', key)).toEqual({ name: 'Tubi', monetization: ['free', 'ads'] });
    expect(demoFreeProvider('US', key)).toEqual(demoFreeProvider('US', key));

    const movie: Movie = {
      id: 'tmdb-2', title: 'Demo', year: 2020, releaseDate: '2020-01-01', runtime: 90,
      genres: ['Comedy'], keywords: [], overview: 'Demo overview', voteAverage: 7, voteCount: 100,
      popularity: 10, posterPath: '', backdropPath: '', originalLanguage: 'en',
      providers: { US: [{ name: 'Netflix' }] },
    };
    const augmented = addDemoFreeProvider(movie, key);
    expect(augmented.providers?.US?.some((provider) => providerMatchesService(provider, 'Free'))).toBe(true);
    expect(movie.providers?.US).toHaveLength(1);
  });
});
