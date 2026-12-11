document.addEventListener("DOMContentLoaded", () => {
  const headerHTML = `
  <header class="sticky top-0 z-50 backdrop-blur-md bg-[#0b0f19]/85 border-b border-slate-800/80">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
      <a href="/" class="flex items-center gap-2.5 group">
        <img src="/assets/images/favicon-96x96.png" alt="ZK Downloader" class="w-9 h-9 rounded-xl shadow-lg shadow-cyan-500/20 group-hover:scale-105 transition-transform" />
        <div class="flex flex-col">
          <span class="font-bold text-lg tracking-tight text-white leading-none">ZK <span class="text-cyan-400">Downloader</span></span>
          <span class="text-[10px] text-slate-400 font-medium tracking-wider uppercase mt-0.5">Gratis Tanpa Watermark</span>
        </div>
      </a>
      <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
        <a href="/" class="hover:text-cyan-400 transition-colors">Beranda</a>
        <a href="/info/about.html" class="hover:text-cyan-400 transition-colors">Tentang</a>
        <a href="/info/contact.html" class="hover:text-cyan-400 transition-colors">Kontak</a>
        <a href="/info/privacy.html" class="hover:text-cyan-400 transition-colors">Privasi</a>
      </nav>
    </div>
  </header>`;

  const footerHTML = `
  <footer class="border-t border-slate-800/80 bg-[#080b12] mt-20">
    <div class="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <div class="flex flex-col md:flex-row items-center justify-between gap-6">
        <div class="flex items-center gap-3">
          <img src="/assets/images/favicon-96x96.png" alt="ZK" class="w-8 h-8 rounded-lg" />
          <span class="text-sm text-slate-400">&copy; 2026 <strong class="text-slate-200">ZK Downloader</strong> &mdash; Dibuat oleh Zazaza Studio.</span>
        </div>
        <div class="flex flex-wrap justify-center gap-5 text-sm text-slate-400">
          <a href="/" class="hover:text-cyan-400 transition-colors">Beranda</a>
          <a href="/info/about.html" class="hover:text-cyan-400 transition-colors">Tentang</a>
          <a href="/info/contact.html" class="hover:text-cyan-400 transition-colors">Kontak</a>
          <a href="/info/privacy.html" class="hover:text-cyan-400 transition-colors">Kebijakan Privasi</a>
          <a href="/info/terms.html" class="hover:text-cyan-400 transition-colors">Ketentuan Layanan</a>
        </div>
      </div>
    </div>
  </footer>`;

  const headerPlaceholder = document.getElementById("global-header");
  const footerPlaceholder = document.getElementById("global-footer");
  if (headerPlaceholder) headerPlaceholder.innerHTML = headerHTML;
  if (footerPlaceholder) footerPlaceholder.innerHTML = footerHTML;
});