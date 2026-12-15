(async function renderLetterTabs() {
  const nav = document.getElementById('letter-tabs');
  const [weekly, sales, admin] = await Promise.allSettled([
    window.sb.from('weekly_letters').select('id').limit(1),
    window.sb.from('sales_letters').select('id').limit(1),
    window.sb.rpc('is_letter_admin'),
  ]);
  const tabs = [
    ['weekly', '주간 레터', '/miu-hub/letter/', weekly.value?.data?.length],
    ['sales', '판매 레터', '/miu-hub/sales-letter/', sales.value?.data?.length],
    ['status', '열람 현황', '/miu-hub/letter/status.html', admin.value?.data === true],
  ].filter((tab) => tab[3]);
  if (tabs.length < 2) return;

  for (const [key, label, href] of tabs) {
    const link = document.createElement('a');
    link.className = 'miu-tab';
    link.href = href;
    link.textContent = label;
    if (nav.dataset.current === key) {
      link.classList.add('on');
      link.setAttribute('aria-current', 'page');
    }
    nav.append(link);
  }
  nav.className = 'miu-tabs';
  nav.hidden = false;
})();
