export function saveSession({ token, user }) {
  if (typeof token !== 'string' || !token || !user?.id) throw new Error('Incomplete login response.');
  localStorage.setItem('user', JSON.stringify(user));
  localStorage.setItem('token', token);
}

export function expireSession(token) {
  // A delayed request from a previous session must not sign out the new one.
  if (!token || localStorage.getItem('token') !== token) return;
  for (const key of ['token', 'user', 'cachedChats']) localStorage.removeItem(key);
  window.location.replace('/login');
}
