// Asks a partner site one of the look-ups it shares with everyone, without any AI.
// The look-up runs in a hidden frame on the partner's own origin. Nothing is loaded from
// the partner, and nothing is sent, until the visitor agrees in the dialog below.
import { ActionBridgeClient } from './runtime/action-transport.js';

/** One visit to a partner. `ask` returns the partner's answer, or {ok: false, reason}. */
export class PartnerVisit {
  #client; #partner;
  constructor(partner) { this.#partner = partner; this.#client = new ActionBridgeClient(partner.bridge, partner.name); }
  async ask(name, args) {
    try {
      // connect() does nothing when the frame is already open.
      await this.#client.connect();
      return await this.#client.request('execute', { name, args, requestId: crypto.randomUUID() });
    } catch (error) {
      console.warn(`${this.#partner.name}: ${error.message}`);
      return { ok: false, reason: `${this.#partner.name} did not answer, so this was not checked.` };
    }
  }
  close() { this.#client.dispose(); }
}

/**
 * Shows exactly what will be sent and to whom. Resolves true only on the send button.
 * `requests` is a list of {partner, sends: [text], why}.
 */
export function askConsent(requests) {
  return new Promise((resolve) => {
    const make = (tag, text, className) => { const node = document.createElement(tag); if (text) node.textContent = text; if (className) node.className = className; return node; };
    const dialog = make('dialog', '', 'consent');
    dialog.setAttribute('aria-labelledby', 'consent-title');
    const title = make('h2', requests.length > 1 ? 'Ask these sites?' : `Ask ${requests[0].partner.name}?`);
    title.id = 'consent-title'; title.tabIndex = -1; title.autofocus = true;
    dialog.append(title, make('p', 'Nothing has been sent yet. This is everything we would send:'));
    for (const { partner, sends, why } of requests) {
      const box = make('div', '', 'consent-site');
      const list = make('ul');
      list.append(...sends.map((text) => make('li', text)));
      box.append(make('h3', partner.name), make('p', new URL(partner.bridge).host, 'consent-host'), make('p', why), list);
      dialog.append(box);
    }
    const yes = make('button', requests.length > 1 ? 'Send and check' : `Ask ${requests[0].partner.name}`, 'btn-green');
    const no = make('button', "Don't send", 'btn-quiet');
    yes.addEventListener('click', () => dialog.close('send'));
    no.addEventListener('click', () => dialog.close('no'));
    const row = make('div', '', 'consent-actions'); row.append(yes, no);
    dialog.append(row);
    dialog.addEventListener('close', () => { dialog.remove(); resolve(dialog.returnValue === 'send'); });
    document.body.append(dialog);
    dialog.showModal();
  });
}
