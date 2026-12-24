import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { configured, supabase } from './supabase';
import { profileById } from './db';
import type { Profile } from './types';

interface AuthState {
  ready: boolean;
  session: Session | null;
  profile: Profile | null;
  needsMfa: boolean;
  recovering: boolean;
  refresh: () => Promise<void>;
  signOut: (scope?: 'local' | 'global') => Promise<void>;
}
const Ctx = createContext<AuthState>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!configured);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [needsMfa, setNeedsMfa] = useState(false);
  const [recovering, setRecovering] = useState(false);

  const load = useCallback(async (s: Session | null) => {
    setSession(s);
    if (!s) { setProfile(null); setNeedsMfa(false); return; }
    const [{ data: aal }, p] = await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      profileById(s.user.id).catch(() => null),
    ]);
    setNeedsMfa(!!aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2');
    setProfile(p);
  }, []);

  useEffect(() => {
    if (!configured) return;
    supabase.auth.getSession().then(({ data }) => load(data.session).finally(() => setReady(true)));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') setRecovering(false);
      // Defer: calling Supabase inside this callback can deadlock the auth lock.
      setTimeout(() => load(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const refresh = useCallback(async () => { const { data } = await supabase.auth.getSession(); await load(data.session); }, [load]);
  const signOut = useCallback(async (scope: 'local' | 'global' = 'local') => { await supabase.auth.signOut({ scope }); }, []);

  return <Ctx.Provider value={{ ready, session, profile, needsMfa, recovering, refresh, signOut }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
