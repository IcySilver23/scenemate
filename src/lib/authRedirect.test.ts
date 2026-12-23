import { describe, expect, it } from 'vitest';
import { inviteDestinationLabel, safeRedirectPath } from './authRedirect';

describe('auth redirect helpers', () => {
  it('accepts only in-app paths', () => {
    expect(safeRedirectPath('/night/abc/lobby')).toBe('/night/abc/lobby');
    expect(safeRedirectPath('/couple?code=ABC123')).toBe('/couple?code=ABC123');
    expect(safeRedirectPath(' /night/abc/lobby?x=1#top ')).toBe('/night/abc/lobby?x=1#top');
    expect(safeRedirectPath('')).toBeNull();
    expect(safeRedirectPath(null)).toBeNull();
    expect(safeRedirectPath('https://example.com/night/abc')).toBeNull();
    expect(safeRedirectPath('//example.com')).toBeNull();
    expect(safeRedirectPath('/night\\evil')).toBeNull();
    expect(safeRedirectPath('/night/abc\nnext')).toBeNull();
  });

  it('labels room and partner invite destinations', () => {
    expect(inviteDestinationLabel('/night/abc/lobby')).toBe('Continue to your movie night room');
    expect(inviteDestinationLabel('/night/abc/swipe')).toBe('Continue to your movie night room');
    expect(inviteDestinationLabel('/couple?code=ABC123')).toBe('Continue to your partner invite');
    expect(inviteDestinationLabel('/watchlist')).toBe('Continue where you left off');
    expect(inviteDestinationLabel('//example.com')).toBeNull();
    expect(inviteDestinationLabel(null)).toBeNull();
  });
});
