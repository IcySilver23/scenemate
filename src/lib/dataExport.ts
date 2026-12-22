import type { AuthUser, Couple, MovieSession, UserProfile } from '../types';

export interface AccountDataExport {
  app: 'SceneMate';
  formatVersion: 1;
  exportedAt: string;
  account: {
    id: string;
    email: string;
    displayName: string;
  };
  profile: UserProfile;
  partner: { id: string; displayName: string } | null;
  couple: Couple | null;
  sessions: MovieSession[];
}

export function buildAccountDataExport(input: {
  user: AuthUser;
  profile: UserProfile;
  partner?: UserProfile | null;
  couple?: Couple | null;
  sessions?: MovieSession[];
  exportedAt?: string;
}): AccountDataExport {
  return {
    app: 'SceneMate',
    formatVersion: 1,
    exportedAt: input.exportedAt || new Date().toISOString(),
    account: {
      id: input.user.id,
      email: input.profile.email || input.user.email,
      displayName: input.profile.displayName,
    },
    profile: input.profile,
    partner: input.partner ? { id: input.partner.id, displayName: input.partner.displayName } : null,
    couple: input.couple ?? null,
    sessions: input.sessions ?? [],
  };
}
