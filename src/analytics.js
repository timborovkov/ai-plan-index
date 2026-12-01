// The portfolio and this subdomain share a GA4 stream. The hostname distinguishes them.
const measurementId = 'G-PFRXGGQGWT';
const settings = document.getElementById('analyticsSettings');
if (location.hostname === 'plans.timb.dev' && settings) {
  const key = 'index-analytics-choice';
  const panel = document.getElementById('analyticsPanel');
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

  settings.hidden = false;
  panel.hidden = choice === 'allow' || choice === 'decline';
  if (choice === 'allow') enable();
  settings.onclick = () => { panel.hidden = false; panel.querySelector('button').focus(); };
  panel.addEventListener('click', event => {
    const decision = event.target.closest('[data-analytics-choice]')?.dataset.analyticsChoice;
    if (!decision) return;
    try { localStorage.setItem(key, decision); } catch {}
    panel.hidden = true;
    settings.focus({preventScroll:true});
    if (decision === 'allow') {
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
