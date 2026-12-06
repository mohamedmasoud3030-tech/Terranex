(() => {
  "use strict";
  const lb = document.getElementById("lb");
  if (!lb) return;
  const img = lb.querySelector("img");
  const cap = lb.querySelector(".cap");
  const close = lb.querySelector(".lb-close");

  document.querySelectorAll(".gal-item").forEach(btn => {
    btn.addEventListener("click", () => {
      const small = btn.querySelector("img");
      img.src = btn.dataset.full;
      img.alt = small ? small.alt : "";
      cap.textContent = btn.dataset.cap || "";
      if (typeof lb.showModal === "function") lb.showModal();
      else lb.setAttribute("open", "");
      if (close) close.focus();
    });
  });

  const shut = () => {
    if (typeof lb.close === "function" && lb.open) lb.close();
    else lb.removeAttribute("open");
    img.removeAttribute("src");
  };
  if (close) close.addEventListener("click", shut);
  lb.addEventListener("click", ev => { if (ev.target === lb) shut(); });
})();
