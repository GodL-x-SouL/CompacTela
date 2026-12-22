(() => {
  const form = document.getElementById("auth-form");
  const input = document.getElementById("password");
  const reveal = document.getElementById("reveal");
  const errorBox = document.getElementById("auth-error");
  const submit = document.getElementById("unlock");
  const wrap = input.closest(".auth-input-wrap");
  let lockedUntil = 0;
  let timer = null;
  reveal.addEventListener("click", () => {
    const showing = input.type === "text";
    input.type = showing ? "password" : "text";
    reveal.textContent = showing ? "SHOW" : "HIDE";
    reveal.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    input.focus({ preventScroll: true });
  });
  input.addEventListener("input", () => { wrap.classList.remove("invalid"); errorBox.textContent = ""; });
  function updateLock() {
    const remaining = Math.ceil((lockedUntil - Date.now()) / 1000);
    if (remaining > 0) {
      submit.disabled = true;
      submit.querySelector("span").textContent = `Try again in ${remaining}s`;
    } else {
      lockedUntil = 0; submit.disabled = false; submit.querySelector("span").textContent = "Unlock studio";
      if (timer) { clearInterval(timer); timer = null; }
    }
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (lockedUntil > Date.now()) return;
    const password = input.value;
    if (!password) { wrap.classList.add("invalid"); errorBox.textContent = "Enter the WebUI password."; input.focus(); return; }
    submit.disabled = true; submit.querySelector("span").textContent = "Verifying…"; errorBox.textContent = ""; wrap.classList.remove("invalid");
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin", cache: "no-store", body: JSON.stringify({ password }) });
      let data = {};
      try { data = await response.json(); } catch { /* generic error below */ }
      if (response.ok) { submit.querySelector("span").textContent = "Unlocked"; window.location.replace("/"); return; }
      input.value = ""; wrap.classList.add("invalid");
      if (response.status === 429) {
        const retry = Number(data.retryAfter || response.headers.get("Retry-After") || 60);
        lockedUntil = Date.now() + retry * 1000;
        errorBox.textContent = data.error || "Too many attempts. Try again later.";
        if (timer) clearInterval(timer); updateLock(); timer = setInterval(updateLock, 500);
      } else {
        errorBox.textContent = data.error || "Sign-in failed. Try again.";
        submit.disabled = false; submit.querySelector("span").textContent = "Unlock studio";
      }
    } catch {
      wrap.classList.add("invalid"); errorBox.textContent = "Could not reach the studio. Check that the Colab launch cell is still running.";
      submit.disabled = false; submit.querySelector("span").textContent = "Unlock studio";
    }
    input.focus({ preventScroll: true });
  });
})();
