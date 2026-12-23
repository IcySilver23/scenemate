// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { hasCloudSessionHint } from './cloudConfig';

beforeEach(() => {
  window.localStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('hasCloudSessionHint', () => {
  it('returns false for a clean guest visit', () => {
    expect(hasCloudSessionHint()).toBe(false);
  });

  it('detects a stored Supabase auth token', () => {
    window.localStorage.setItem('sb-project-auth-token', '{}');
    expect(hasCloudSessionHint()).toBe(true);
  });

  it('detects auth callback parameters in the URL', () => {
    window.history.replaceState(null, '', '/?code=abc');
    expect(hasCloudSessionHint()).toBe(true);
    window.history.replaceState(null, '', '/#access_token=abc');
    expect(hasCloudSessionHint()).toBe(true);
  });
});
