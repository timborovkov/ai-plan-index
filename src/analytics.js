// The portfolio and this subdomain share a GA4 stream. The hostname distinguishes them.
const measurementId = 'G-PFRXGGQGWT';
const preference = document.getElementById('allowAnalytics');
if (location.hostname === 'plans.timb.dev' && preference) {
  const key = 'index-analytics-choice';
  let choice;
  try { choice = localStorage.getItem(key); } catch {}
  let started = false;

  function enable() {
    if (started) return;
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', {
      analytics_storage:'granted', ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied',
    });
    window.gtag('js', new Date());
    const canonical = document.querySelector('link[rel="canonical"]');
    window.gtag('config', measurementId, {
      page_location:canonical.href,
      page_referrer:document.referrer ? new URL(document.referrer).origin : '',
      cookie_domain:location.hostname, cookie_prefix:'plan_index',
      allow_google_signals:false, allow_ad_personalization_signals:false,
    });
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
    document.head.append(script);
  }

  preference.checked = choice === 'allow';
  preference.closest('label').hidden = false;
  if (preference.checked) enable();
  preference.addEventListener('change', () => {
    try { localStorage.setItem(key, preference.checked ? 'allow' : 'decline'); } catch {}
    if (preference.checked) {
      enable();
    } else if (started) {
      window['ga-disable-' + measurementId] = true;
      for (const cookie of document.cookie.split(';')) {
        const name = cookie.split('=')[0].trim();
        if (name.startsWith('plan_index')) document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + location.hostname;
      }
      location.reload();
    }
  });
}
