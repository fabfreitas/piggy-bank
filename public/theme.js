// Sets the light or dark look before the page is first drawn, so that it does
// not flash. src/lib/theme.ts keeps it up to date afterwards.
(() => {
  let choice = null;
  try {
    choice = localStorage.getItem('piggy.theme');
  } catch {
    // Without storage the system decides.
  }
  const dark = choice === 'dark' || (choice !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#0f566b' : '#2f9db9';
})();
