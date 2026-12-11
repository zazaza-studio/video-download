(function(){["icon","shortcut icon","apple-touch-icon"].forEach(r=>{const l=document.createElement("link");l.rel=r;l.href="/favicon.ico?v=2";document.head.appendChild(l);});})();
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

// Render Otomatis Header & Footer ke Semua Halaman (Edit 1x Berlaku Semua!)
(function renderSharedLayout() {
  const currentPath = window.location.pathname;

  const isActive = (href) => {
    if (href === '/' && (currentPath === '/' || currentPath.endsWith('/index.html'))) return true;
    return currentPath.endsWith(href);
  };

  const navLinks = [
    { href: '/', label: 'Beranda' },
    { href: '/about.html', label: 'Tentang' },
    { href: '/contact.html', label: 'Kontak' },
    { href: '/privacy.html', label: 'Kebijakan Privasi' },
    { href: '/terms.html', label: 'Ketentuan Layanan' }
  ];

  // 1. Ganti / Isi Header Otomatis
  const headerEl = document.querySelector('header');
  if (headerEl) {
    headerEl.className =
      'w-full border-b border-gray-200/70 dark:border-blue-500/20 bg-white/90 dark:bg-[#0B0D11]/90 backdrop-blur-md sticky top-0 z-20';
    headerEl.innerHTML = `
      <div class="w-full max-w-[1440px] mx-auto px-3.5 sm:px-8 lg:px-12 h-14 sm:h-16 flex items-center justify-between">
        <a href="/" class="flex items-center gap-2.5 sm:gap-3 group" title="ZK Downloader Beranda">
          <div class="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-extrabold text-xs sm:text-sm tracking-tight shrink-0 neon-logo">
            ZK
          </div>
          <div class="flex flex-col">
            <span class="font-bold text-sm sm:text-lg tracking-tight leading-none">ZK Downloader</span>
            <span class="text-[10px] sm:text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">Download Video Tanpa Watermark Gratis</span>
          </div>
        </a>

        <button onclick="toggleTheme()" aria-label="Ganti Tema Gelap atau Terang" class="p-2 sm:p-2.5 rounded-xl border border-gray-200 dark:border-blue-500/25 bg-white dark:bg-white/[0.05] text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-white/10 transition cursor-pointer" title="Ganti Tema">
          <svg class="w-4 h-4 hidden dark:block text-amber-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>
          <svg class="w-4 h-4 block dark:hidden text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>
        </button>
      </div>
    `;
  }

  // 2. Ganti / Isi Footer Otomatis (Di HP: Menu di Atas, Copyright di Bawah!)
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

    footerEl.innerHTML = `
      <div class="w-full max-w-[1440px] mx-auto px-3.5 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col-reverse sm:flex-row items-center justify-between gap-3.5 sm:gap-4 text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 text-center sm:text-left">
        <div class="flex items-center justify-center sm:justify-start gap-2 pt-2.5 sm:pt-0 border-t border-gray-100 dark:border-white/[0.06] sm:border-0 w-full sm:w-auto">
          <div class="w-5 h-5 sm:w-6 sm:h-6 rounded-md bg-blue-600 text-white flex items-center justify-center font-bold text-[10px] sm:text-[11px] shrink-0 neon-logo">ZK</div>
          <span>&copy; 2026 ZK Downloader &mdash; Dibuat oleh Zazaza Studio.</span>
        </div>
        <nav aria-label="Navigasi Bawah" class="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 sm:gap-5">
          ${linksHtml}
        </nav>
      </div>
    `;
  }
})();
