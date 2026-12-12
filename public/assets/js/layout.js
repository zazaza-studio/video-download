// Pengaturan Tema Gelap / Terang
if (localStorage.getItem('vidsave-theme') === 'light') {
  document.documentElement.classList.remove('dark');
}

function toggleTheme() {
  const isDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('vidsave-theme', isDark ? 'dark' : 'light');
}

// Suntikkan Efek Neon & Optimasi Mobile-First Otomatis ke Semua Halaman
(function injectMobileNeonStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .dark .neon-logo {
      box-shadow: 0 0 12px rgba(59, 130, 246, 0.8), 0 0 24px rgba(79, 70, 229, 0.45);
    }
    .dark main h1 {
      text-shadow: 0 0 14px rgba(59, 130, 246, 0.5), 0 0 28px rgba(99, 102, 241, 0.25);
    }
    .dark main input[type="text"]:focus,
    .dark main input[type="url"]:focus,
    .dark main .neon-input:focus-within {
      border-color: #3b82f6 !important;
      box-shadow: 0 0 14px rgba(59, 130, 246, 0.45), inset 0 0 6px rgba(59, 130, 246, 0.15) !important;
    }
    .dark main button.bg-blue-600,
    .dark main a.bg-blue-600 {
      box-shadow: 0 0 16px rgba(37, 99, 235, 0.75), 0 0 30px rgba(79, 70, 229, 0.45);
      transition: transform 0.15s ease, box-shadow 0.25s ease;
    }
    .dark main button.bg-blue-600:active,
    .dark main a.bg-blue-600:active {
      transform: scale(0.97);
      box-shadow: 0 0 22px rgba(59, 130, 246, 0.95), 0 0 38px rgba(99, 102, 241, 0.65);
    }
    .dark main article,
    .dark main section > div.rounded-2xl,
    .dark main > div.rounded-2xl {
      border-color: rgba(59, 130, 246, 0.24) !important;
      box-shadow: 0 0 20px rgba(37, 99, 235, 0.1);
    }
    @media (max-width: 639px) {
      html {
        -webkit-tap-highlight-color: transparent;
        scroll-behavior: smooth;
      }
      main input[type="text"],
      main input[type="url"] {
        font-size: 14px !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

// Render Otomatis Header & Footer (Mendukung ID & EN)
(function renderSharedLayout() {
  const currentPath = window.location.pathname;
  const isEn = currentPath === '/en' || currentPath.startsWith('/en/');

  let cleanPath = currentPath.replace(/\.html$/, '');
  if (cleanPath === '/index') cleanPath = '/';
  let idHref, enHref;
  if (isEn) {
    idHref = cleanPath === '/en' ? '/' : cleanPath.replace(/^\/en/, '');
    enHref = cleanPath;
  } else {
    idHref = cleanPath || '/';
    enHref = cleanPath === '/' ? '/en' : '/en' + cleanPath;
  }
  // Pertahankan query string ?url=... saat pindah bahasa di halaman download
  if (window.location.search) {
    idHref += window.location.search;
    enHref += window.location.search;
  }

  const isActive = (href) => {
    if ((href === '/' || href === '/en') && (cleanPath === href || cleanPath === href + '/index')) return true;
    return cleanPath === href;
  };

  const navLinks = isEn
    ? [
        { href: '/en', label: 'Home' },
        { href: '/en/info/about', label: 'About' },
        { href: '/en/info/contact', label: 'Contact' },
        { href: '/en/info/privacy', label: 'Privacy Policy' },
        { href: '/en/info/terms', label: 'Terms of Service' }
      ]
    : [
        { href: '/', label: 'Beranda' },
        { href: '/info/about', label: 'Tentang' },
        { href: '/info/contact', label: 'Kontak' },
        { href: '/info/privacy', label: 'Kebijakan Privasi' },
        { href: '/info/terms', label: 'Ketentuan Layanan' }
      ];

  const homeHref = isEn ? '/en' : '/';
  const tagline = isEn ? 'Free Video Downloader Without Watermark' : 'Download Video Tanpa Watermark Gratis';
  const themeLabel = isEn ? 'Toggle Dark or Light Theme' : 'Ganti Tema Gelap atau Terang';

  const headerEl = document.querySelector('header');
  if (headerEl) {
    headerEl.className =
      'w-full border-b border-gray-200/70 dark:border-blue-500/20 bg-white/90 dark:bg-[#0B0D11]/90 backdrop-blur-md sticky top-0 z-20';
    headerEl.innerHTML = `
      <div class="w-full max-w-[1440px] mx-auto px-3.5 sm:px-8 lg:px-12 h-14 sm:h-16 flex items-center justify-between gap-2">
        <a href="${homeHref}" class="flex items-center gap-2.5 sm:gap-3 group min-w-0" title="ZK Downloader">
          <img src="/assets/images/favicon-96x96.png?v=6" alt="ZK Downloader Logo" class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover shrink-0 neon-logo" />
          <div class="flex flex-col min-w-0">
            <span class="font-bold text-sm sm:text-lg tracking-tight leading-none">ZK Downloader</span>
            <span class="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate">${tagline}</span>
          </div>
        </a>

        <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button onclick="toggleTheme()" aria-label="${themeLabel}" class="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl border border-gray-200 dark:border-blue-500/25 bg-white dark:bg-white/[0.05] text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition cursor-pointer" title="${themeLabel}">
            <svg class="w-4 h-4 hidden dark:block text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
            <svg class="w-4 h-4 block dark:hidden text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>
          </button>

          <a href="${isEn ? idHref : enHref}" aria-label="${isEn ? 'Switch to Indonesian' : 'Switch to English'}" title="${isEn ? 'Ganti ke Bahasa Indonesia' : 'Switch to English'}" class="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl border border-gray-200 dark:border-blue-500/25 bg-white dark:bg-white/[0.05] text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/10 text-[11px] sm:text-xs font-bold tracking-wide transition">
            ${isEn ? 'ID' : 'EN'}
          </a>
        </div>
      </div>
    `;
  }

  const footerEl = document.querySelector('footer');
  if (footerEl) {
    footerEl.className =
      'mt-10 sm:mt-14 border-t border-gray-200/70 dark:border-blue-500/20 bg-white dark:bg-[#0B0D11]';

    const linksHtml = navLinks
      .map((item) => {
        const activeClass = isActive(item.href)
          ? 'font-semibold text-blue-600 dark:text-blue-400'
          : 'hover:text-blue-600 dark:hover:text-blue-400';
        return `<a href="${item.href}" class="${activeClass} transition">${item.label}</a>`;
      })
      .join('');

    const copyrightText = isEn
      ? '&copy; 2026 ZK Downloader &mdash; Built by Zazaza Studio.'
      : '&copy; 2026 ZK Downloader &mdash; Dibuat oleh Zazaza Studio.';

    footerEl.innerHTML = `
      <div class="w-full max-w-[1440px] mx-auto px-3.5 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col-reverse sm:flex-row items-center justify-between gap-3.5 sm:gap-4 text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 text-center sm:text-left">
        <div class="flex items-center justify-center sm:justify-start gap-2 pt-2.5 sm:pt-0 border-t border-gray-100 dark:border-white/[0.06] sm:border-0 w-full sm:w-auto">
          <img src="/assets/images/favicon-96x96.png?v=6" alt="ZK Downloader" class="w-5 h-5 sm:w-6 sm:h-6 rounded-md object-cover shrink-0 neon-logo" />
          <span>${copyrightText}</span>
        </div>
        <nav aria-label="Footer Navigation" class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:gap-5">
          ${linksHtml}
        </nav>
      </div>
    `;
  }
})();
