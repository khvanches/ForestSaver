export async function notifyTelegram(source: "contact" | "order", text: string) {
  const { TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId, TELEGRAM_API_BASE } = process.env
  const base = TELEGRAM_API_BASE?.trim().replace(/\/+$/, "")
  if (!base || !token || !chatId) {
    console.warn(`[${source}] Telegram не настроен, уведомление пропущено`)
    return
  }

  try {
    const response = await fetch(`${base}/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(4000),
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.ok !== true) {
      console.error(`[${source}] Telegram отклонил сообщение, HTTP ${response.status}`)
      return
    }
    console.info(`[${source}] Telegram принял сообщение через прокси`)
  } catch {
    // Адрес запроса содержит токен бота.
    console.error(`[${source}] Ошибка подключения к прокси Telegram`)
  }
}
