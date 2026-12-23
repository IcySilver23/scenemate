import { describe, expect, it } from 'vitest';
import { isUuid, makeSessionId } from './backend';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('session IDs', () => {
  it('creates new session IDs as valid UUIDs for Supabase', () => {
    for (let i = 0; i < 20; i++) {
      const id = makeSessionId();
      expect(id).toMatch(UUID_V4);
      expect(id.startsWith('night-')).toBe(false);
    }
  });

  it('recognizes valid UUIDs and rejects legacy text IDs', () => {
    expect(isUuid('123e4567-e89b-42d3-a456-426614174000')).toBe(true);
    expect(isUuid('123E4567-E89B-42D3-A456-426614174000')).toBe(true);
    expect(isUuid('night-mxzo4u72-tndbr')).toBe(false);
    expect(isUuid('night-123e4567-e89b-42d3-a456-426614174000')).toBe(false);
    expect(isUuid('123e4567-e89b-42d3-a456-42661417400')).toBe(false);
    expect(isUuid('')).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});
