import type { Session, User } from '../model';

async function responseBody<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (response.ok && body) return body as T;

  if (response.status === 429) throw new Error('Previše pokušaja prijave. Sačekaj minut.');
  if (response.status === 401) throw new Error('Pogrešno korisničko ime ili lozinka.');
  if (response.status >= 500 || !body) throw new Error('Backend nije dostupan. Za probu izaberi demo nalog.');
  const message = Array.isArray(body.message) ? body.message.join(' ') : body.message;
  throw new Error(message || 'Prijava nije uspela.');
}

export async function login(login: string, password: string): Promise<Session> {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login, password }),
  });
  const session = await responseBody<Session>(response);
  const me = await fetch('/api/auth/me', {
    headers: { Authorization: `Bearer ${session.accessToken}` },
  });
  return { ...session, user: await responseBody<User>(me) };
}
