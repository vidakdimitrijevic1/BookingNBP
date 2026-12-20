import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { login } from '../api/auth';
import { demoUsers } from '../api/demo';
import { useBooking } from '../booking-context';
import { errorText, ErrorMessage } from '../components';
import type { Session } from '../model';

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setSession } = useBooking();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  function loggedIn(session: Session) {
    const from = location.state?.from;
    const home = { GUEST: '/', HOST: '/host', ADMIN: '/admin' }[session.user.role];
    setSession(session);
    navigate(typeof from === 'string' && /^\/(?![\/\\])/.test(from) ? from : home, { replace: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError('');
    const form = new FormData(event.currentTarget);
    try {
      loggedIn(await login(String(form.get('login')), String(form.get('password'))));
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }

  return <>
    <h1>Prijava</h1>
    <div className="login-layout">
      <form className="panel" onSubmit={submit}>
        <label>Korisničko ime<input name="login" autoComplete="username" required /></label>
        <label>Lozinka<input name="password" type="password" autoComplete="current-password" required /></label>
        <ErrorMessage message={error} />
        <button className="primary-button" disabled={pending}>{pending ? 'Prijava je u toku…' : 'Prijavi se'}</button>
      </form>
      <section className="panel demo-panel">
        <h2>Demo nalozi</h2>
        <p>Za probu ekrana bez pokrenutog backenda izaberi ulogu.</p>
        <div className="actions">
          {demoUsers.map((user) => <button key={user.id} type="button" disabled={pending} onClick={() => loggedIn({ user })}>
            {user.displayName}
          </button>)}
        </div>
      </section>
    </div>
  </>;
}
