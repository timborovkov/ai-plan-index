// The portfolio and this subdomain share a GA4 stream. The hostname distinguishes them.
const measurementId = 'G-PFRXGGQGWT';
if (location.hostname === 'plans.timb.dev') {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('consent', 'default', {
    analytics_storage:'granted',
    ad_storage:'denied', ad_user_data:'denied', ad_personalization:'denied',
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
