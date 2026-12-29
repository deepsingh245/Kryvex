/** Opened by the worker for each copied password; see clipboard.ts. */
const seconds = Number(new URLSearchParams(location.search).get("seconds"));

function clearClipboard(): void {
  // Offscreen pages never have focus, which rules out navigator.clipboard.
  // An intercepted copy event is the supported way to write from here, and
  // it can also write nothing at all.
  document.addEventListener(
    "copy",
    (event) => {
      event.preventDefault();
      event.clipboardData?.setData("text/plain", "");
    },
    { once: true },
  );
  document.execCommand("copy");
}

setTimeout(() => {
  clearClipboard();
  window.close();
}, seconds * 1000);
