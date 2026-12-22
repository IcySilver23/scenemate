import { describe, expect, it } from 'vitest';
import { makeSessionId } from './backend';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('session IDs', () => {
  it('creates new session IDs as valid UUIDs for Supabase', () => {
    for (let i = 0; i < 20; i++) {
      const id = makeSessionId();
      expect(id).toMatch(UUID_V4);
      expect(id.startsWith('night-')).toBe(false);
    }
  });
});
