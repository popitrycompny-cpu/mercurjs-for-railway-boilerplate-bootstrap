type ResetEnv = {
  SUPABASE_URL?: string
  SUPABASE_ANON_KEY?: string
}

const html = `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>MercurJS Admin · Şifre Yenileme</title>
  <style>
    *{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#f5f6f8;color:#171717;font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    main{width:min(100%,440px);padding:32px;border:1px solid #e5e7eb;border-radius:18px;background:#fff;box-shadow:0 16px 48px #1111110c}
    .brand{font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#6b7280}
    h1{margin:18px 0 8px;font-size:26px;letter-spacing:-.04em}
    p{line-height:1.55;color:#52525b}
    label{display:block;margin:18px 0 7px;font-size:13px;font-weight:650}
    input{width:100%;height:46px;border:1px solid #d4d4d8;border-radius:10px;padding:0 12px;font:inherit;outline:none}
    input:focus{border-color:#18181b;box-shadow:0 0 0 3px #18181b12}
    button{width:100%;height:46px;margin-top:22px;border:0;border-radius:10px;background:#171717;color:#fff;font:inherit;font-weight:700;cursor:pointer}
    button:disabled{opacity:.55;cursor:wait}
    #message{min-height:24px;margin:12px 0;color:#52525b;font-size:14px}
    a{display:inline-block;margin-top:20px;color:#18181b;font-size:14px;font-weight:650;text-decoration:underline}
    [hidden]{display:none!important}
  </style>
</head>
<body>
  <main>
    <div class="brand">Popitry · MercurJS Admin</div>
    <h1>Yeni şifre belirle</h1>
    <p>Yönetici hesabının şifresini yenile. Güvenlik için yeni şifren en az 12 karakter olmalı.</p>
    <p id="message" role="status" aria-live="polite">Sıfırlama bağlantısı kontrol ediliyor…</p>
    <form id="reset-form" hidden>
      <label for="password">Yeni şifre</label>
      <input id="password" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="256" required>
      <label for="confirm">Yeni şifreyi tekrar gir</label>
      <input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="256" required>
      <button id="submit" type="submit">Şifreyi yenile</button>
    </form>
    <a href="/">MercurJS Admin girişine dön</a>
  </main>
  <script>
    (() => {
      const message = document.getElementById("message");
      const form = document.getElementById("reset-form");
      const password = document.getElementById("password");
      const confirm = document.getElementById("confirm");
      const button = document.getElementById("submit");
      const token = new URLSearchParams(location.hash.slice(1)).get("token") || "";
      history.replaceState(null, "", location.pathname);
      if (token.length < 20 || token.length > 256) {
        message.textContent = "Bağlantı geçersiz veya süresi dolmuş. Yeni bir şifre sıfırlama e-postası iste.";
        return;
      }
      form.hidden = false;
      message.textContent = "Bağlantı doğrulandı. Yeni şifreni belirleyebilirsin.";
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (password.value.length < 12 || password.value.length > 256) {
          message.textContent = "Şifre 12–256 karakter arasında olmalıdır.";
          return;
        }
        if (password.value !== confirm.value) {
          message.textContent = "Şifreler eşleşmiyor.";
          return;
        }
        button.disabled = true;
        message.textContent = "Şifre güvenli şekilde güncelleniyor…";
        try {
          const response = await fetch("/reset", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token, newPassword: password.value })
          });
          const result = await response.json();
          if (!response.ok || result.success !== true) throw new Error(result.message || "Şifre yenilenemedi.");
          form.hidden = true;
          message.textContent = "Şifren başarıyla yenilendi. Şimdi MercurJS Admin'e giriş yapabilirsin.";
        } catch (error) {
          message.textContent = error instanceof Error ? error.message : "Şifre yenilenemedi. Yeni bir bağlantı iste.";
        } finally {
          button.disabled = false;
          password.value = "";
          confirm.value = "";
        }
      });
    })();
  </script>
</body>
</html>`

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  })
}

export async function onRequestGet(): Promise<Response> {
  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    },
  })
}

export async function onRequestPost(context: {
  request: Request
  env: ResetEnv
}): Promise<Response> {
  let body: { token?: unknown; newPassword?: unknown }
  try {
    body = await context.request.json() as { token?: unknown; newPassword?: unknown }
  } catch {
    return jsonResponse({ success: false, message: "Geçersiz istek." }, 400)
  }

  const token = String(body.token || "")
  const newPassword = String(body.newPassword || "")
  if (token.length < 20 || token.length > 256 || newPassword.length < 12 || newPassword.length > 256) {
    return jsonResponse({ success: false, message: "Sıfırlama bağlantısı geçersiz veya şifre 12–256 karakter arasında değil." }, 400)
  }

  const supabaseUrl = String(context.env.SUPABASE_URL || "https://xakkmdhjsfajsgqbeqdt.supabase.co").replace(/\/+$/, "")
  const anonKey = String(context.env.SUPABASE_ANON_KEY || "")
  if (!anonKey) return jsonResponse({ success: false, message: "Şifre yenileme servisi yapılandırılmamış." }, 503)

  try {
    const upstream = await fetch(supabaseUrl + "/functions/v1/adminium-api/api/auth/reset-password", {
      method: "POST",
      headers: {
        "apikey": anonKey,
        "authorization": "Bearer " + anonKey,
        "content-type": "application/json",
      },
      body: JSON.stringify({ token, newPassword }),
    })
    const result = await upstream.json().catch(() => ({ success: false, message: "Şifre yenileme servisi yanıt vermedi." }))
    return jsonResponse(result, upstream.status)
  } catch {
    return jsonResponse({ success: false, message: "Şifre yenileme servisine ulaşılamadı." }, 502)
  }
}
