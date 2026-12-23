// Giriş ve kalıcılık. İki mod:
//  1) Supabase: e-posta/şifre girişi, tuval "canvases" tablosunda (RLS ile herkes yalnızca kendi satırını görür)
//  2) Yerel mod: Supabase ayarlı değilse kullanıcı adıyla yerel oturum, tuval localStorage'da
import { sanitizeState, emptyState } from './core/ops.js';

const LS = {
  get(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  },
  del(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      /* yoksay */
    }
  },
};

export async function createStore(config) {
  if (config.supabaseUrl && config.supabaseAnonKey) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    const sb = createClient(config.supabaseUrl, config.supabaseAnonKey);
    return {
      mode: 'supabase',
      async currentUser() {
        const { data } = await sb.auth.getSession();
        const u = data?.session?.user;
        return u ? { id: u.id, name: u.email } : null;
      },
      async signIn(email, password) {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw new Error(trAuthError(error.message));
        return { id: data.user.id, name: data.user.email };
      },
      async signUp(email, password) {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) throw new Error(trAuthError(error.message));
        if (!data.session) throw new Error('Kayıt oluşturuldu. E-postana gelen onay linkine tıkla, sonra giriş yap.');
        return { id: data.user.id, name: data.user.email };
      },
      async signOut() {
        await sb.auth.signOut();
      },
      async load(user) {
        const { data, error } = await sb.from('canvases').select('state').eq('user_id', user.id).maybeSingle();
        if (error) throw new Error('Tuval yüklenemedi: ' + error.message);
        return data ? sanitizeState(data.state) : emptyState();
      },
      async save(user, state) {
        const { error } = await sb.from('canvases').upsert({ user_id: user.id, state, updated_at: new Date().toISOString() });
        if (error) throw new Error('Kaydedilemedi: ' + error.message);
      },
    };
  }

  // Yerel mod
  const key = (u) => `damla:canvas:${u.id}`;
  return {
    mode: 'local',
    async currentUser() {
      const n = LS.get('damla:user');
      return n ? { id: n, name: n } : null;
    },
    async signIn(name) {
      const n = String(name || '').trim().toLocaleLowerCase('tr-TR');
      if (!/^[a-z0-9çğıöşü_.-]{2,30}$/.test(n)) throw new Error('Kullanıcı adı 2-30 karakter olmalı (harf, rakam, _ . -)');
      LS.set('damla:user', n);
      return { id: n, name: n };
    },
    async signUp(name) {
      return this.signIn(name);
    },
    async signOut() {
      LS.del('damla:user');
    },
    async load(user) {
      const raw = LS.get(key(user));
      if (!raw) return emptyState();
      try {
        return sanitizeState(JSON.parse(raw));
      } catch {
        return emptyState();
      }
    },
    async save(user, state) {
      if (!LS.set(key(user), JSON.stringify(state))) throw new Error('Tarayıcı depolamasına yazılamadı');
    },
  };
}

function trAuthError(m) {
  if (/Invalid login/i.test(m)) return 'E-posta ya da şifre hatalı';
  if (/already registered/i.test(m)) return 'Bu e-posta zaten kayıtlı, giriş yap';
  if (/at least 6/i.test(m)) return 'Şifre en az 6 karakter olmalı';
  if (/Email not confirmed/i.test(m)) return 'E-posta henüz onaylanmadı';
  return m;
}
