let innsettingAktiv = false;

chrome.commands.onCommand.addListener(async (command) => {
  console.log('[Mini-mal] Kommando mottatt:', command);
  if (command === 'sett-inn-miniMal') await settInnMiniMal();
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'sett-inn-miniMal') {
    settInnMiniMal().then(sendResponse);
    return true;
  }
});

async function settInnMiniMal() {
  console.log('[Mini-mal] settInnMiniMal() starta');

  if (innsettingAktiv) {
    console.log('[Mini-mal] Innsetting allereie aktiv, avbryt');
    return { feil: 'Innsetting pågår allereie' };
  }
  innsettingAktiv = true;

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    console.log('[Mini-mal] Aktiv fane:', tab?.url);

    if (!tab || !tab.url.includes('speed_grader')) {
      console.log('[Mini-mal] Ikkje Speed Grader, avbryt');
      return { feil: 'Ikke Speed Grader' };
    }

    const storage = await chrome.storage.local.get('miniMal');
    console.log('[Mini-mal] Henta frå storage:', storage.miniMal ? 'OK' : 'TOMT');

    if (!storage.miniMal) return { feil: 'Ingen mini-mal lagra. Skriv og lagre ein tekst i utvidelsen først.' };

    const infoResultat = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: () => {
        try {
          const navnEl = document.querySelector('[data-testid="selected-student"] span span');
          const fornavn = navnEl ? navnEl.innerText.trim().split(' ')[0] : null;
          return { fornavn };
        } catch (e) { return null; }
      }
    });

    const info = infoResultat?.[0]?.result;
    console.log('[Mini-mal] Elevinfo:', info);

    if (!info?.fornavn) return { feil: 'Fant ikke elevnavn' };

    console.log('[Mini-mal] Startar innsetting i editor...');

    const innSettingResultat = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: (mal, fornavn) => {
        return new Promise((resolve) => {
          const TIMEOUT = 15000;
          let avsluttet = false;
          let domObserver = null;

          const tidsbegrensning = setTimeout(() => {
            if (!avsluttet) {
              avsluttet = true;
              if (domObserver) domObserver.disconnect();
              resolve({ ok: false, feil: 'Tidsavbrudd: editor ikke klar innen 15 sekunder' });
            }
          }, TIMEOUT);

          function finnSendKnapp() {
            return document.querySelector('button[data-testid="submit-comment-button"]');
          }

          function finnKlarEditor() {
            if (typeof tinymce === 'undefined') return null;
            const editor = tinymce.editors.find(e =>
              e.id?.startsWith('rce-') &&
              e.initialized &&
              e.getContainer()?.offsetParent !== null
            );
            if (!editor) return null;
            const throbber = editor.getContainer()?.querySelector('.tox-throbber');
            if (throbber && throbber.style.display !== 'none') return null;
            return editor;
          }

          function fokuserOgSettInn(editor) {
            if (avsluttet) return;
            avsluttet = true;
            clearTimeout(tidsbegrensning);
            if (domObserver) domObserver.disconnect();

            editor.getBody()?.click();
            editor.focus();

            const medNavn = mal.replace(/@fornavn/gi, fornavn);
            // Støttar både HTML (frå rik-tekst-editor) og vanleg tekst (bakoverkompatibel)
            const html = medNavn.trimStart().startsWith('<')
              ? medNavn
              : '<p>' + medNavn.split('\n').map(l => l || '&nbsp;').join('<br>') + '</p>';
            editor.setContent(html);
            editor.fire('input');
            editor.fire('change');
            editor.selection.select(editor.getBody(), true);
            editor.selection.collapse(false);
            editor.focus();
            editor.execCommand('mceInsertContent', false, '\u200B');
            editor.fire('input');
            editor.fire('change');
            editor.setContent(editor.getContent().replace(/\u200B/g, ''));
            editor.fire('input');
            editor.fire('change');
            const textarea = document.getElementById(editor.id);
            if (textarea) {
              textarea.dispatchEvent(new Event('input', { bubbles: true }));
              textarea.dispatchEvent(new Event('change', { bubbles: true }));
            }
            resolve({ ok: true });
          }

          const editor = finnKlarEditor();
          if (editor && finnSendKnapp()) { fokuserOgSettInn(editor); return; }

          let editorKlar = false;
          let sendKnappKlar = false;
          let klarEditor = null;

          function sjekkOgSettInn() {
            if (avsluttet) return;
            if (editorKlar && sendKnappKlar) fokuserOgSettInn(klarEditor);
          }

          function registrerTinyMCELytter() {
            tinymce.on('AddEditor', ({ editor }) => {
              if (!editor.id?.startsWith('rce-')) return;
              editor.on('init', () => {
                if (avsluttet) return;
                klarEditor = editor;
                editorKlar = true;
                sjekkOgSettInn();
              });
            });
            const e = finnKlarEditor();
            if (e) { klarEditor = e; editorKlar = true; sjekkOgSettInn(); }
          }

          domObserver = new MutationObserver(() => {
            if (avsluttet) { domObserver.disconnect(); return; }
            if (!sendKnappKlar && finnSendKnapp()) { sendKnappKlar = true; sjekkOgSettInn(); }
            if (typeof tinymce !== 'undefined') {
              const e = finnKlarEditor();
              if (e && !editorKlar) { klarEditor = e; editorKlar = true; sjekkOgSettInn(); }
            }
            if (!editorKlar && typeof tinymce !== 'undefined') registrerTinyMCELytter();
          });

          domObserver.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
          if (typeof tinymce !== 'undefined') registrerTinyMCELytter();
          if (finnSendKnapp()) { sendKnappKlar = true; sjekkOgSettInn(); }
        });
      },
      args: [storage.miniMal, info.fornavn]
    });

    const innSettingRes = innSettingResultat?.[0]?.result;
    console.log('[Mini-mal] Innsettingsresultat:', innSettingRes);

    if (!innSettingRes?.ok) return { feil: innSettingRes?.feil || 'Innsetting mislyktes' };
    return { ok: true };

  } finally {
    innsettingAktiv = false;
  }
}
