const themeButtons = Array.from(
  $("themeControl").querySelectorAll<HTMLButtonElement>("[data-theme-option]"),
);
function updateThemeButtons() {
  for (const button of themeButtons)
    button.setAttribute(
      "aria-pressed",
      String(button.dataset.themeOption === guideTheme.preference),
    );
}
$("themeControl").addEventListener("click", (event) => {
  const option = eventElement(event)?.closest<HTMLButtonElement>(
    "[data-theme-option]",
  )?.dataset.themeOption;
  if (option !== "system" && option !== "light" && option !== "dark") return;
  guideTheme.set(option);
  updateThemeButtons();
});
updateThemeButtons();
