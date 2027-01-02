(() => {
  const AUTH_API_URL = 'https://hqdreaming-proxy.eagleclash123.workers.dev';
  const AUTH_TOKEN_KEY = 'hqdreaming_auth_token';

  const openAuthBtn = document.getElementById('openAuthBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const authModal = document.getElementById('authModal');
  const closeAuthModal = document.getElementById('closeAuthModal');
  const authForm = document.getElementById('authForm');
  const authDisplayName = document.getElementById('authDisplayName');
  const authEmail = document.getElementById('authEmail');
  const authPassword = document.getElementById('authPassword');
  const authSubmitBtn = document.getElementById('authSubmitBtn');
  const toggleRegisterBtn = document.getElementById('toggleRegisterBtn');
  const authFeedback = document.getElementById('authFeedback');

  const profileModal = document.getElementById('profileModal');
  const closeProfileModal = document.getElementById('closeProfileModal');
  const profileBannerPreview = document.getElementById('profileBannerPreview');
  const bannerFileInput = document.getElementById('bannerFileInput');
  const profileAvatarPreview = document.getElementById('profileAvatarPreview');
  const profileAvatarFallback = document.getElementById('profileAvatarFallback');
  const avatarFileInput = document.getElementById('avatarFileInput');
  const profileNameHeading = document.getElementById('profileNameHeading');
  const profileEmailHeading = document.getElementById('profileEmailHeading');
  const profileForm = document.getElementById('profileForm');
  const profileDisplayName = document.getElementById('profileDisplayName');
  const profileBio = document.getElementById('profileBio');
  const profileAvatarUrl = document.getElementById('profileAvatarUrl');
  const profileBannerUrl = document.getElementById('profileBannerUrl');
  const accentSwatches = document.getElementById('accentSwatches');
  const saveProfileBtn = document.getElementById('saveProfileBtn');
  const profileLogoutBtn = document.getElementById('profileLogoutBtn');
  const profileFeedback = document.getElementById('profileFeedback');

  const adminOnlyEls = document.querySelectorAll('.admin-only');

  let isRegisterMode = false;
  let currentUser = null;
  let draftAvatar = '';
  let draftBanner = '';
  let draftAccent = '#fbbf24';

  function getAuthToken() {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  }

  function isAdminUser(user) {
    return Boolean(user && user.role === 'admin');
  }

  function applyAdminUi(user) {
    const show = isAdminUser(user);
    adminOnlyEls.forEach((el) => {
      el.classList.toggle('hidden', !show);
    });
  }

  function applyAccentColor(color) {
    document.documentElement.style.setProperty('--accent-amber', color || '#fbbf24');
  }

  function isSafeImageSrc(src) {
    const s = String(src || '').trim();
    return (
      s.startsWith('https://') ||
      s.startsWith('http://') ||
      s.startsWith('data:image/')
    );
  }

  function renderNavState(user) {
    currentUser = user;
    applyAdminUi(user);
    if (!openAuthBtn || !logoutBtn) return;

    if (user) {
      const p = user.profile || {};
      const label = p.displayName || user.email.split('@')[0];
      openAuthBtn.classList.add('profile-btn');
      openAuthBtn.replaceChildren();

      if (isSafeImageSrc(p.avatarUrl)) {
        const img = document.createElement('img');
        img.className = 'nav-avatar';
        img.src = p.avatarUrl;
        img.alt = '';
        openAuthBtn.appendChild(img);
      }

      const span = document.createElement('span');
      span.textContent = isAdminUser(user) ? `${label} (Admin)` : label;
      openAuthBtn.appendChild(span);

      logoutBtn.classList.remove('hidden');
      applyAccentColor(p.accentColor);
    } else {
      openAuthBtn.classList.remove('profile-btn');
      openAuthBtn.textContent = 'Entrar';
      logoutBtn.classList.add('hidden');
      applyAccentColor('#fbbf24');
    }
  }

  function updateProfilePreviews() {
    const name =
      profileDisplayName?.value.trim() ||
      currentUser?.email?.split('@')[0] ||
      'Leitor';

    if (profileNameHeading) profileNameHeading.textContent = name;
    if (profileEmailHeading) profileEmailHeading.textContent = currentUser?.email || '';

    if (profileAvatarPreview && profileAvatarFallback) {
      if (isSafeImageSrc(draftAvatar)) {
        profileAvatarPreview.src = draftAvatar;
        profileAvatarPreview.classList.remove('hidden');
        profileAvatarFallback.classList.add('hidden');
      } else {
        profileAvatarPreview.removeAttribute('src');
        profileAvatarPreview.classList.add('hidden');
        profileAvatarFallback.classList.remove('hidden');
        profileAvatarFallback.textContent = name.slice(0, 2).toUpperCase();
      }
    }

    if (profileBannerPreview) {
      if (isSafeImageSrc(draftBanner)) {
        const escaped = draftBanner.replace(/"/g, '%22');
        profileBannerPreview.style.backgroundImage = `url("${escaped}")`;
      } else {
        profileBannerPreview.style.backgroundImage = '';
      }
    }

    accentSwatches?.querySelectorAll('.swatch').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.color === draftAccent);
    });
  }

  function openProfileModal() {
    if (!currentUser || !profileModal) return;
    const p = currentUser.profile || {};
    draftAvatar = p.avatarUrl || '';
    draftBanner = p.bannerUrl || '';
    draftAccent = p.accentColor || '#fbbf24';

    if (profileDisplayName) profileDisplayName.value = p.displayName || '';
    if (profileBio) profileBio.value = p.bio || '';
    if (profileAvatarUrl) {
      profileAvatarUrl.value = draftAvatar.startsWith('http') ? draftAvatar : '';
    }
    if (profileBannerUrl) {
      profileBannerUrl.value = draftBanner.startsWith('http') ? draftBanner : '';
    }
    if (profileFeedback) profileFeedback.textContent = '';

    updateProfilePreviews();
    profileModal.classList.remove('hidden');
  }

  function compressImageFile(file, maxWidth, maxHeight, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
          const width = Math.max(1, Math.round(img.width * ratio));
          const height = Math.max(1, Math.round(img.height * ratio));

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('Canvas indisponível'));
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = String(reader.result || '');
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function resetAuthMode() {
    isRegisterMode = false;
    if (authSubmitBtn) authSubmitBtn.textContent = 'Entrar';
    if (toggleRegisterBtn) toggleRegisterBtn.textContent = 'Criar conta';
    authDisplayName?.classList.add('hidden');
  }

  async function checkSession() {
    const token = getAuthToken();
    if (!token) return renderNavState(null);
    try {
      const res = await fetch(`${AUTH_API_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      renderNavState(data.user);
    } catch {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      renderNavState(null);
    }
  }

  function doLogout() {
    localStorage.removeItem(AUTH_TOKEN_KEY);
    profileModal?.classList.add('hidden');
    renderNavState(null);
  }

  openAuthBtn?.addEventListener('click', () => {
    if (currentUser) {
      openProfileModal();
      return;
    }
    if (authFeedback) authFeedback.textContent = '';
    authModal?.classList.remove('hidden');
  });

  closeAuthModal?.addEventListener('click', () => authModal?.classList.add('hidden'));
  closeProfileModal?.addEventListener('click', () => profileModal?.classList.add('hidden'));
  logoutBtn?.addEventListener('click', doLogout);
  profileLogoutBtn?.addEventListener('click', doLogout);

  toggleRegisterBtn?.addEventListener('click', () => {
    isRegisterMode = !isRegisterMode;
    if (authSubmitBtn) authSubmitBtn.textContent = isRegisterMode ? 'Criar perfil' : 'Entrar';
    if (toggleRegisterBtn) {
      toggleRegisterBtn.textContent = isRegisterMode ? 'Já tenho conta' : 'Criar conta';
    }
    authDisplayName?.classList.toggle('hidden', !isRegisterMode);
    if (authFeedback) authFeedback.textContent = '';
  });

  authForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const route = isRegisterMode ? '/auth/register' : '/auth/login';
    if (authFeedback) authFeedback.textContent = 'Processando...';

    try {
      const payload = {
        email: authEmail?.value || '',
        password: authPassword?.value || ''
      };
      if (isRegisterMode) payload.displayName = authDisplayName?.value || '';

      const res = await fetch(`${AUTH_API_URL}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha na autenticação.');

      if (isRegisterMode) {
        resetAuthMode();
        if (authFeedback) authFeedback.textContent = 'Perfil criado! Agora faça login.';
        return;
      }

      localStorage.setItem(AUTH_TOKEN_KEY, data.token);
      renderNavState(data.user);
      authModal?.classList.add('hidden');
      authForm.reset();
      resetAuthMode();
    } catch (err) {
      if (authFeedback) authFeedback.textContent = err.message;
    }
  });

  avatarFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      draftAvatar = await compressImageFile(file, 320, 320, 0.82);
      if (profileAvatarUrl) profileAvatarUrl.value = '';
      updateProfilePreviews();
    } catch {
      if (profileFeedback) profileFeedback.textContent = 'Não foi possível ler essa imagem.';
    }
  });

  bannerFileInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      draftBanner = await compressImageFile(file, 1100, 420, 0.78);
      if (profileBannerUrl) profileBannerUrl.value = '';
      updateProfilePreviews();
    } catch {
      if (profileFeedback) profileFeedback.textContent = 'Não foi possível ler esse banner.';
    }
  });

  profileDisplayName?.addEventListener('input', updateProfilePreviews);
  profileAvatarUrl?.addEventListener('input', () => {
    draftAvatar = profileAvatarUrl.value.trim();
    updateProfilePreviews();
  });
  profileBannerUrl?.addEventListener('input', () => {
    draftBanner = profileBannerUrl.value.trim();
    updateProfilePreviews();
  });

  accentSwatches?.addEventListener('click', (e) => {
    const btn = e.target.closest('.swatch');
    if (!btn) return;
    draftAccent = btn.dataset.color || '#fbbf24';
    updateProfilePreviews();
  });

  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const token = getAuthToken();
    if (!token) return;

    if (saveProfileBtn) saveProfileBtn.disabled = true;
    if (profileFeedback) profileFeedback.textContent = 'Salvando perfil...';

    try {
      const res = await fetch(`${AUTH_API_URL}/auth/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          displayName: profileDisplayName?.value || '',
          bio: profileBio?.value || '',
          avatarUrl: draftAvatar,
          bannerUrl: draftBanner,
          accentColor: draftAccent
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Falha ao salvar perfil.');

      renderNavState(data.user);
      if (profileFeedback) profileFeedback.textContent = 'Perfil atualizado!';
      setTimeout(() => profileModal?.classList.add('hidden'), 650);
    } catch (err) {
      if (profileFeedback) profileFeedback.textContent = err.message;
    } finally {
      if (saveProfileBtn) saveProfileBtn.disabled = false;
    }
  });

  window.HqAuth = {
    getAuthToken,
    getCurrentUser: () => currentUser,
    isAdmin: () => isAdminUser(currentUser)
  };

  // Garante que os botões administrativos comecem ocultos antes da validação da sessão
  applyAdminUi(null);
  checkSession();
})();
