(() => {
  function update() {
    const badge = document.querySelector("#compare-count");
    if (!badge) return;
    const count = window.KYCompare ? window.KYCompare.list().length : 0;
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  document.addEventListener("ky-compare-change", update);
  document.addEventListener("DOMContentLoaded", update);
  update();
})();
