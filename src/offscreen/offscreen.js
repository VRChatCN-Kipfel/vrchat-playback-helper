const ext = globalThis.browser || globalThis.chrome;

ext.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || message.type !== 'OFFSCREEN_COPY') {
    return false;
  }
  const textarea = document.getElementById('clipboard-buffer');
  if (!textarea || typeof message.text !== 'string') {
    sendResponse({ ok: false });
    return false;
  }
  try {
    textarea.value = message.text;
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.value = '';
    sendResponse({ ok: copied });
  } catch {
    sendResponse({ ok: false });
  }
  return false;
});
