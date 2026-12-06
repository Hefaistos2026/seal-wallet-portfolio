// Isolated-world bridge between the page (inpage.ts) and the background. It passes requests through and adds nothing:
// the background takes the site's origin from Chrome (sender.origin), never from the page.
window.addEventListener("message", e => {
  if (e.source !== window || e.data?.src !== "seal-army-page") return;
  const { id, method, params } = e.data;
  chrome.runtime.sendMessage({ t: "dapp", method, params }, r => {
    const error = chrome.runtime.lastError ? "Seal Wallet is not available" : r?.error;
    window.postMessage({ src: "seal-army-content", id, result: r?.result, error }, location.origin);
  });
});
