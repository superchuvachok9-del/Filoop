interface Env {
  BOT_TOKEN?: string;
}

function bytes(value: string): Uint8Array {
  return new TextEncoder().encode(value);
}

async function hmac(key: Uint8Array, message: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, message));
}

function toHex(data: Uint8Array): string {
  return Array.from(data, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function validateTelegramInitData(
  initData: string,
  botToken: string,
): Promise<{ chatId: number | null; reason: string }> {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const userRaw = params.get("user");

  if (!receivedHash || !/^[a-f0-9]{64}$/i.test(receivedHash)) {
    return { chatId: null, reason: "missing_or_invalid_hash" };
  }
  if (!userRaw || !Number.isFinite(authDate)) {
    return { chatId: null, reason: "missing_user_or_auth_date" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (authDate > now + 300) return { chatId: null, reason: "auth_date_in_future" };
  if (now - authDate > 86400) return { chatId: null, reason: "auth_data_expired" };

  // Bot-token validation includes every field except "hash".
  // "signature" is excluded only for Telegram's separate Ed25519 third-party validation.
  params.delete("hash");
  const dataCheckString = Array.from(params.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const secretKey = await hmac(bytes("WebAppData"), bytes(botToken));
  const calculatedHash = toHex(await hmac(secretKey, bytes(dataCheckString)));
  if (!safeEqual(calculatedHash, receivedHash.toLowerCase())) {
    return { chatId: null, reason: "hash_mismatch" };
  }

  try {
    const user = JSON.parse(userRaw) as { id?: unknown };
    if (typeof user.id !== "number" || !Number.isSafeInteger(user.id)) {
      return { chatId: null, reason: "invalid_user_id" };
    }
    return { chatId: user.id, reason: "ok" };
  } catch {
    return { chatId: null, reason: "invalid_user_json" };
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const token = context.env.BOT_TOKEN;
  if (!token) return json({ error: "На Cloudflare ещё не настроен секрет BOT_TOKEN." }, 500);

  let form: FormData;
  try {
    form = await context.request.formData();
  } catch {
    return json({ error: "Не удалось прочитать загруженный файл." }, 400);
  }

  const initData = form.get("initData");
  const file = form.get("file");
  if (typeof initData !== "string" || !(file instanceof File)) {
    return json({ error: "Не хватает данных Telegram или файла." }, 400);
  }
  if (file.size === 0) return json({ error: "Получен пустой файл." }, 400);
  if (file.size > 45 * 1024 * 1024) {
    return json({ error: "Размер файла превышает лимит отправки 45 МБ." }, 413);
  }

  const validation = await validateTelegramInitData(initData, token);
  if (!validation.chatId) {
    console.error("Filoop Telegram initData validation failed:", validation.reason);
    const message = validation.reason === "auth_data_expired"
      ? "Данные Telegram устарели. Полностью закройте Mini App и откройте его заново через бота."
      : validation.reason === "hash_mismatch"
        ? "Подпись Telegram не совпала. Проверьте, что в Cloudflare задан токен именно бота @Filoop_bot."
        : "В данных запуска Telegram не хватает обязательных полей. Откройте Mini App заново через @Filoop_bot.";
    return json({ error: message }, 401);
  }
  const chatId = validation.chatId;

  const telegramForm = new FormData();
  telegramForm.set("chat_id", String(chatId));
  telegramForm.set("document", file, file.name || "filoop-result");

  let telegramResponse: Response;
  try {
    telegramResponse = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
      method: "POST",
      body: telegramForm,
    });
  } catch {
    return json({ error: "Не удалось связаться с Telegram. Попробуйте ещё раз." }, 502);
  }

  const telegramResult = await telegramResponse.json().catch(() => null) as
    | { ok?: boolean; description?: string }
    | null;
  if (!telegramResponse.ok || !telegramResult?.ok) {
    return json({
      error: telegramResult?.description || "Telegram не принял файл. Убедитесь, что вы нажали Start в чате с ботом.",
    }, 502);
  }

  return json({ ok: true });
}
