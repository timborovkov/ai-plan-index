type ThemePreference = "system" | "light" | "dark";
const guideTheme = (() => {
  const key = "ai-subscriptions-theme";
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  let preference: ThemePreference = "system";
  try {
    const stored = localStorage.getItem(key);
    if (stored === "light" || stored === "dark") preference = stored;
  } catch {}

  function apply() {
    const dark =
      preference === "system" ? system.matches : preference === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $("themeColor").content = dark ? "#0a0a0a" : "#fafafa";
  }

  apply();
  system.addEventListener("change", apply);
  return {
    get preference() {
      return preference;
    },
    set(value: ThemePreference) {
      preference = value;
      try {
        if (value === "system") localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {}
      apply();
    },
  };
})();
