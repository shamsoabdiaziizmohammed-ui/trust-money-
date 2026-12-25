const BASE = "https://raw.githubusercontent.com/shamsoabdiaziizmohammed-ui/trust-money-/main";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const isApp = url.pathname === "/app.js";
    const file = isApp ? "app.js" : "index.html";

    const response = await fetch(`${BASE}/${file}`);

    return new Response(response.body, {
      status: response.status,
      headers: {
        "content-type": isApp
          ? "application/javascript; charset=UTF-8"
          : "text/html; charset=UTF-8",
        "cache-control": "no-store"
      }
    });
  }
};
