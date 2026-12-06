interface AnalyticsWindow extends Window {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
}

// The portfolio and this subdomain share a GA4 stream. The hostname distinguishes them.
const measurementId = "G-PFRXGGQGWT";
if (location.hostname === "plans.timb.dev") {
  const analytics = window as AnalyticsWindow;
  analytics.dataLayer ??= [];
  const layer = analytics.dataLayer;
  analytics.gtag = function () {
    // biome-ignore lint/complexity/noArguments: GA4 expects its documented arguments object in the data layer.
    layer.push(arguments);
  };
  analytics.gtag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  analytics.gtag("js", new Date());
  const canonical = document.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  analytics.gtag("config", measurementId, {
    page_location: canonical?.href ?? location.href,
    page_referrer: document.referrer ? new URL(document.referrer).origin : "",
    cookie_domain: location.hostname,
    cookie_prefix: "plan_index",
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.googletagmanager.com/gtag/js?id=" + measurementId;
  document.head.append(script);
}
