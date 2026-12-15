"use strict";

import("https://cdn.jsdelivr.net/npm/chess.js@1.4.0/dist/esm/chess.js")
  .then(({ Chess }) => {
    window.Chess = Chess;

    const script = document.createElement("script");
    script.src = "/js/ai.js";
    script.defer = true;
    document.head.appendChild(script);
  })
  .catch((error) => {
    console.error("Could not load chess.js:", error);
    const button = document.getElementById("ai-player-button");
    if (button) {
      button.disabled = true;
      button.title = "بارگذاری کتابخانه شطرنج ناموفق بود.";
    }
    if (typeof window.showToast === "function") {
      window.showToast("کتابخانه شطرنج بارگذاری نشد؛ صفحه را دوباره بارگذاری کنید.", "error");
    }
  });
