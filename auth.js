const AUTH_API_URL = 'https://hqdreaming-proxy.eagleclash123.workers.dev';
const AUTH_TOKEN_KEY = 'hqdreaming_auth_token';

const openAuthBtn = document.getElementById('openAuthBtn');
const logoutBtn = document.getElementById('logoutBtn');
const authModal = document.getElementById('authModal');
const closeAuthModal = document.getElementById('closeAuthModal');
const authForm = document.getElementById('authForm');
const authEmail = document.getElementById('authEmail');
const authPassword = document.getElementById('authPassword');
const authSubmitBtn = document.getElementById('authSubmitBtn');
const toggleRegisterBtn = document.getElementById('toggleRegisterBtn');
const authFeedback = document.getElementById('authFeedback');

let isRegisterMode = false;

function getAuthToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY) || '';
}

function setAuthState(userEmail = '') {
  if (userEmail) {
    openAuthBtn.textContent = userEmail;
    logoutBtn.classList.remove('hidden');
  } else {
    openAuthBtn.textContent = 'Entrar';
    logoutBtn.classList.add('hidden');
  }
}

async function checkSession() {
  const token = getAuthToken();
  if (!token) return setAuthState('');
  try {
    const res = await fetch(`${AUTH_API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    setAuthState(data.user.email);
  } catch {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    setAuthState('');
  }
}

openAuthBtn?.addEventListener('click', () => {
  authFeedback.textContent = '';
  authModal.classList.remove('hidden');
});

closeAuthModal?.addEventListener('click', () => authModal.classList.add('hidden'));

logoutBtn?.addEventListener('click', () => {
  localStorage.removeItem(AUTH_TOKEN_KEY);
  setAuthState('');
});

toggleRegisterBtn?.addEventListener('click', () => {
  isRegisterMode = !isRegisterMode;
  authSubmitBtn.textContent = isRegisterMode ? 'Registar' : 'Entrar';
  toggleRegisterBtn.textContent = isRegisterMode ? 'Já tenho conta' : 'Criar conta';
  authFeedback.textContent = '';
});

authForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const route = isRegisterMode ? '/auth/register' : '/auth/login';
  authFeedback.textContent = 'A processar...';

  try {
    const res = await fetch(`${AUTH_API_URL}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: authEmail.value,
        password: authPassword.value
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Falha na autenticação.');

    if (isRegisterMode) {
      isRegisterMode = false;
      authSubmitBtn.textContent = 'Entrar';
      toggleRegisterBtn.textContent = 'Criar conta';
      authFeedback.textContent = 'Conta criada! Agora faz login.';
      return;
    }

    localStorage.setItem(AUTH_TOKEN_KEY, data.token);
    setAuthState(data.user.email);
    authModal.classList.add('hidden');
    authForm.reset();
  } catch (err) {
    authFeedback.textContent = err.message;
  }
});

checkSession();