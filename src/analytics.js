// The portfolio and this subdomain share a GA4 stream. The hostname distinguishes them.
const measurementId = 'G-PFRXGGQGWT';
const preference = document.getElementById('allowAnalytics');
if (location.hostname === 'plans.timb.dev' && preference) {
  const key = 'index-analytics-choice';
  const disableFlag = 'ga-disable-' + measurementId;
  let started = false;

  function applyChoice(choice) {
    preference.checked = choice !== 'decline';
    window[disableFlag] = !preference.checked;
    if (!preference.checked) {
      for (const cookie of document.cookie.split(';')) {
        const name = cookie.split('=')[0].trim();
        if (name.startsWith('plan_index')) document.cookie = name + '=; Max-Age=0; Path=/; Domain=' + location.hostname;
      }
      return;
    }

    // A first visit sends cookieless measurements. Only an explicit opt-in grants storage.
    const consent = {
      analytics_storage:choice === 'allow' ? 'granted' : 'denied',
      ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied',
    };
    if (started) {
      window.gtag('consent', 'update', consent);
      return;
    }
    started = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('consent', 'default', consent);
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

  let savedChoice;
  try { savedChoice = localStorage.getItem(key); } catch { savedChoice = 'decline'; }
  applyChoice(savedChoice);
  preference.closest('label').hidden = false;
  preference.addEventListener('change', () => {
    const choice = preference.checked ? 'allow' : 'decline';
    try { localStorage.setItem(key, choice); } catch {}
    applyChoice(choice);
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) applyChoice(event.newValue);
  });
}
