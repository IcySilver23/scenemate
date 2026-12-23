import type { AuthUser, Couple, MovieSession, UserProfile } from '../types';
import type { PushSubscriptionInfo } from './backend';
import type { QueuedSwipe } from './offlineQueue';

export interface AccountDataExport {
  app: 'SceneMate';
  formatVersion: 2;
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
  pushSubscriptions: PushSubscriptionInfo[];
  browser: {
    notificationsEnabled: boolean;
    pendingOfflineSwipes: QueuedSwipe[];
  };
}

export function buildAccountDataExport(input: {
  user: AuthUser;
  profile: UserProfile;
  partner?: UserProfile | null;
  couple?: Couple | null;
  sessions?: MovieSession[];
  pushSubscriptions?: PushSubscriptionInfo[];
  notificationsEnabled?: boolean;
  pendingOfflineSwipes?: QueuedSwipe[];
  exportedAt?: string;
}): AccountDataExport {
  return {
    app: 'SceneMate',
    formatVersion: 2,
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
    pushSubscriptions: input.pushSubscriptions ?? [],
    browser: {
      notificationsEnabled: Boolean(input.notificationsEnabled),
      pendingOfflineSwipes: input.pendingOfflineSwipes ?? [],
    },
  };
}
