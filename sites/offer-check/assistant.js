// Starts the assistant inside the page. The page works without it: if it can't load, the
// status line says so and everything else keeps working.
const mount = document.querySelector('#assistant');
const status = document.querySelector('#assistant-status');

/** Names the consent card for screen readers, and moves focus to it from the chat only. */
function focusCard() {
  const card = [...document.querySelectorAll('#ns-msgs .ns-consent')].at(-1);
  const title = card?.querySelector('.ns-consent-title');
  if (!title) return;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', title.textContent);
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('#agent-app')) return;
  title.tabIndex = -1;
  title.focus();
}

async function start() {
  const base = new URL('./', import.meta.url).href;
  try {
    const { boot } = await import('./runtime/index.js');
    const { engine } = await boot('#agent-app', { originUrl: base, sandboxWorkerUrl: new URL('runtime/sandbox-worker.js', base).href });
    const ask = engine.onConsent;
    engine.onConsent = async (info) => {
      const answer = ask(info);
      focusCard();
      const decision = await answer;
      if (!document.activeElement || document.activeElement === document.body) document.querySelector('#ns-input')?.focus();
      return decision;
    };
    const needsKey = !engine.mockLLM && !engine.publisherFundedLLM && (!engine.byokKey || engine.byokKey === 'demo');
    status.textContent = needsKey ? 'To chat, add an AI key in “AI model settings” below. Everything else on this page works without one.' : 'The assistant is ready.';
    // The settings open by themselves without a key and push the page down. Keep them one click away.
    if (needsKey) document.querySelector('[data-ns-slot="settings"] details')?.removeAttribute('open');
    const first = document.querySelector('#ns-msgs .ns-msg.bot');
    if (!needsKey && first) first.textContent = mount.dataset.greeting;
  } catch (error) {
    status.textContent = 'The assistant could not load. You can still use everything else on this page.';
    console.error('Assistant startup failed', error);
  }
}
await start();
