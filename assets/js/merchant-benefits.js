// Merchant Benefits — partner offer vouchers from /merchants
(function () {
   const PORTAL_HOST = 'https://portal-alumni.uol.edu.pk';
   const fmtDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

   function escapeHtml(text) {
      if (!text) return '';
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
   }

   // banner_url points at the dev host (localhost:3000) — keep the path, swap the host
   function bannerUrl(raw) {
      if (!raw) return '';
      try {
         const url = new URL(raw, PORTAL_HOST);
         return PORTAL_HOST + url.pathname;
      } catch (e) {
         return '';
      }
   }

   function isEnded(merchant) {
      if (merchant.status && merchant.status.toLowerCase() !== 'active') return true;
      if (!merchant.end_date) return false;
      const end = new Date(merchant.end_date);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return end < today;
   }

   function merchantCategories(merchant) {
      if (!Array.isArray(merchant.categories)) return [];
      return merchant.categories.filter(c => c && (c.name || c.slug));
   }

   function categoryKey(c) {
      return c.slug || c.name;
   }

   // only allow hex colors from the API into inline styles
   function safeColor(raw) {
      const c = String(raw || '').trim();
      return /^#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?$/.test(c) ? c : '';
   }

   function createVoucher(merchant) {
      const name = escapeHtml(merchant.business_name || 'Partner merchant');
      const scope = escapeHtml(merchant.discount_type || '');
      const location = escapeHtml(merchant.location || '');
      const ended = isEnded(merchant);
      const banner = bannerUrl(merchant.banner_url);
      const pct = merchant.discount_pct != null ? String(merchant.discount_pct) : '';

      const validLine = ended
         ? '<p class="tp-voucher-valid">This offer has ended</p>'
         : '<p class="tp-voucher-valid">Valid until ' +
           (merchant.end_date ? fmtDate.format(new Date(merchant.end_date)) : 'further notice') + '</p>';

      const stub = pct
         ? '<div class="tp-voucher-figure">' + escapeHtml(pct) + '<sup>%</sup></div>' +
           (scope ? '<div class="tp-voucher-scope">off ' + scope + '</div>' : '<div class="tp-voucher-scope">off</div>')
         : (scope ? '<div class="tp-voucher-scope">' + scope + '</div>' : '');

      const bannerCell = banner
         ? '<a class="tp-voucher-banner popup-image" href="' + escapeHtml(banner) + '" aria-label="View ' + name + ' offer banner">' +
           '<img src="' + escapeHtml(banner) + '" alt="' + name + ' offer banner" loading="lazy"></a>'
         : '<span class="tp-voucher-banner" aria-hidden="true"></span>';

      const cats = merchantCategories(merchant);
      const catBadges = cats.length
         ? '<div class="tp-voucher-cats">' + cats.map(c => {
            const color = safeColor(c.color);
            return '<span class="tp-voucher-cat"' + (color ? ' style="--cat-color:' + color + '"' : '') + '>' +
               escapeHtml(c.name || c.slug) + '</span>';
         }).join('') + '</div>'
         : '';

      return '<div class="tp-voucher' + (ended ? ' tp-voucher--ended' : '') + (banner ? '' : ' tp-voucher--no-banner') + '">' +
         bannerCell +
         '<div class="tp-voucher-body">' +
         catBadges +
         '<h3 class="tp-voucher-name">' + name + '</h3>' +
         (location ? '<p class="tp-voucher-meta">' + location + '</p>' : '') +
         validLine +
         '</div>' +
         '<div class="tp-voucher-stub">' + stub + '</div>' +
         '</div>';
   }

   let allMerchants = [];
   let activeCategory = 'all';

   function bindPopups() {
      if (typeof $ !== 'undefined' && $.fn.magnificPopup) {
         $('.popup-image').magnificPopup({ type: 'image', gallery: { enabled: true } });
      }
   }

   function renderGrid() {
      const grid = document.getElementById('merchantOffersGrid');
      if (!grid) return;

      const filtered = activeCategory === 'all'
         ? allMerchants
         : allMerchants.filter(m => merchantCategories(m).some(c => categoryKey(c) === activeCategory));

      const live = filtered.filter(m => !isEnded(m));
      const ended = filtered.filter(isEnded);
      const vouchers = live.concat(ended).map(createVoucher).join('');
      grid.innerHTML = vouchers || '<p class="tp-voucher-empty">No offers in this category.</p>';

      bindPopups();
   }

   function renderCategoryNav(merchants) {
      const nav = document.getElementById('merchantCategoryNav');
      if (!nav) return;

      const cats = new Map();
      merchants.forEach(m => merchantCategories(m).forEach(c => {
         const key = categoryKey(c);
         if (!cats.has(key)) cats.set(key, c);
      }));

      if (!cats.size) {
         nav.hidden = true;
         return;
      }

      const chip = (key, label, color) => {
         const pressed = activeCategory === key;
         return '<button type="button" class="tp-category-chip" data-cat="' + escapeHtml(key) + '" aria-pressed="' + pressed + '"' +
            (color ? ' style="--cat-color:' + color + '"' : '') + '>' +
            '<span class="tp-category-dot" aria-hidden="true"></span>' + escapeHtml(label) + '</button>';
      };

      nav.innerHTML = chip('all', 'All offers', '#AB0C2F')
         + [...cats.entries()].map(([key, c]) => chip(key, c.name || c.slug, safeColor(c.color))).join('');
      nav.hidden = false;

      nav.querySelectorAll('.tp-category-chip').forEach(btn => {
         btn.addEventListener('click', () => {
            activeCategory = btn.dataset.cat;
            nav.querySelectorAll('.tp-category-chip').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
            renderGrid();
         });
      });
   }

   async function loadMerchants() {
      const grid = document.getElementById('merchantOffersGrid');
      if (!grid) return;
      grid.innerHTML = '<p class="tp-voucher-empty">Loading offers…</p>';

      try {
         if (!window.apiClient) throw new Error('API client not initialized');
         const response = await window.apiClient.getMerchants();
         const items = (response.data && (response.data.items || response.data)) || response;
         if (response.error) throw response.error;

         const list = Array.isArray(items) ? items : [];
         if (!list.length) {
            grid.innerHTML = '<p class="tp-voucher-empty">No partner offers right now. Check back soon.</p>';
            return;
         }

         allMerchants = list;
         renderCategoryNav(list);
         renderGrid();
      } catch (error) {
         console.error('Error loading merchants:', error);
         grid.innerHTML = '<p class="tp-voucher-empty">Could not load partner offers. Refresh the page to try again.</p>';
      }
   }

   document.addEventListener('DOMContentLoaded', loadMerchants);
})();
