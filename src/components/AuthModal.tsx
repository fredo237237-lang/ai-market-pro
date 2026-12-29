import { useState, type FormEvent } from 'react';
import { X, Mail, Lock, User } from 'lucide-react';
import { loginWithEmail, resetPassword, signInWithGoogle, signUpWithEmail } from '../lib/firebase.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (isNewAccount?: boolean) => void;
}

type AuthMode = 'login' | 'register' | 'reset';

export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  if (!open) return null;

  async function handleGoogle() {
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const cred = await signInWithGoogle();
      const isNew = cred.user.metadata.creationTime === cred.user.metadata.lastSignInTime;
      onSuccess(isNew);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de finaliser la connexion Google. Autorisez la fenêtre pop-up.',
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'reset') {
        await resetPassword(email.trim());
        setNotice('Un email de réinitialisation de mot de passe vous a été envoyé.');
      } else if (mode === 'register') {
        await signUpWithEmail(email.trim(), password, fullName.trim());
        onSuccess(true);
        onClose();
      } else {
        await loginWithEmail(email.trim(), password);
        onSuccess(false);
        onClose();
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'La connexion par email/mot de passe doit être activée dans la console Firebase Authentication. Utilisez le bouton « Continuer avec Google » dès maintenant.',
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setError('Adresse email ou mot de passe incorrect.');
      } else if (code === 'auth/email-already-in-use') {
        setError('Un compte existe déjà avec cette adresse email.');
      } else if (code === 'auth/weak-password') {
        setError('Le mot de passe doit contenir au moins 6 caractères.');
      } else {
        setError('Authentification impossible pour le moment. Essayez avec Google.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1120]/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Connexion à DIGITAL MARKET PRO"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-white p-6 sm:p-8 border border-slate-200">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer"
          className="absolute right-4 top-4 inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="font-display text-2xl font-bold text-[#0B1120]">
          {mode === 'login' && 'Connexion sécurisée'}
          {mode === 'register' && 'Créer un compte'}
          {mode === 'reset' && 'Mot de passe oublié'}
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          Accédez à vos commandes, téléchargements sécurisés, abonnements et parrainages.
        </p>

        <button
          type="button"
          onClick={handleGoogle}
          disabled={loading}
          className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B1120] hover:bg-slate-50 transition-colors min-h-[44px] cursor-pointer disabled:opacity-50"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          <span>Continuer avec Google</span>
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          <span>ou par email</span>
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nom complet</label>
              <div className="relative">
                <User className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex. Jean-Paul Kamga"
                  className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Adresse email</label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@exemple.com"
                className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mot de passe</label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2.5 text-sm focus:border-[#6D28D9] focus:outline-none"
                />
              </div>
            </div>
          )}

          {error && (
            <p className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 leading-relaxed">
              {error}
            </p>
          )}
          {notice && (
            <p className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-800 leading-relaxed">
              {notice}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5B21B6] transition-colors min-h-[44px] cursor-pointer disabled:opacity-50"
          >
            {loading
              ? 'Traitement...'
              : mode === 'login'
                ? 'Se connecter'
                : mode === 'register'
                  ? 'Créer mon compte'
                  : 'Envoyer le lien de réinitialisation'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          {mode === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setNotice('');
                }}
                className="font-medium text-[#6D28D9] hover:underline cursor-pointer"
              >
                Pas encore de compte ? S'inscrire
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setError('');
                  setNotice('');
                }}
                className="hover:text-[#0B1120] cursor-pointer"
              >
                Mot de passe oublié ?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setNotice('');
              }}
              className="font-medium text-[#6D28D9] hover:underline cursor-pointer"
            >
              Retour à la connexion
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
