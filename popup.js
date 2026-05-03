const malEl = document.getElementById('mal');
const statusEl = document.getElementById('status');

// Last inn lagra mal ved oppstart
chrome.storage.local.get('miniMal', (data) => {
  if (data.miniMal) {
    malEl.innerHTML = data.miniMal;
  }
});

// Verktøylinje-knappar
document.querySelectorAll('.fmt-btn').forEach(btn => {
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault(); // Hindrar at editoren mistar fokus
    document.execCommand(btn.dataset.cmd, false, null);
    malEl.focus();
  });
});

// Oppdater aktiv-tilstand på knappane ved markering
document.addEventListener('selectionchange', () => {
  document.querySelectorAll('.fmt-btn').forEach(btn => {
    try {
      const aktiv = document.queryCommandState(btn.dataset.cmd);
      btn.classList.toggle('aktiv', aktiv);
    } catch (e) {}
  });
});

// Lagre-knapp
document.getElementById('lagre').addEventListener('click', () => {
  const html = malEl.innerHTML.trim();
  if (!html || html === '<br>') {
    statusEl.textContent = '⚠ Skriv ein tekst først.';
    statusEl.className = 'feil';
    return;
  }
  chrome.storage.local.set({ miniMal: html }, () => {
    statusEl.textContent = '✓ Lagra!';
    statusEl.className = 'ok';
    setTimeout(() => { statusEl.textContent = ''; }, 2000);
  });
});

// Set inn-knapp
document.getElementById('settInn').addEventListener('click', async () => {
  const html = malEl.innerHTML.trim();
  if (!html || html === '<br>') {
    statusEl.textContent = '⚠ Ingen mal å setje inn.';
    statusEl.className = 'feil';
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab.url.includes('speed_grader')) {
    statusEl.textContent = 'Åpne Speed Grader først.';
    statusEl.className = 'feil';
    return;
  }

  statusEl.textContent = 'Set inn...';
  statusEl.className = '';

  chrome.runtime.sendMessage({ action: 'sett-inn-miniMal' }, (result) => {
    if (result && result.ok) {
      statusEl.textContent = '✓ Mini-mal sett inn!';
      statusEl.className = 'ok';
    } else {
      statusEl.textContent = result?.feil || 'Noko gjekk gale.';
      statusEl.className = 'feil';
    }
  });
});
