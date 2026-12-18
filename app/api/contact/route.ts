import { appendFile, mkdir } from "node:fs/promises"
import { NextRequest, NextResponse } from "next/server"
import { sendEmail } from "@/lib/email"

export async function POST(req: NextRequest) {
  const invalid = () => NextResponse.json({ ok: false }, { status: 400 })
  if (!req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 16384) return invalid()

  const data = await req.json().catch(() => null)
  if (data?.agreed !== true) return invalid()
  const field = (value: unknown) => typeof value === "string" ? value.trim() : ""
  const name = field(data.name)
  const email = field(data.email)
  const phone = field(data.phone)
  const message = field(data.message)
  if (!name || name.length > 100 || /[\r\n]/.test(name) ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[+0-9 ()-]{7,32}$/.test(phone) || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")) ||
      !message || message.length > 2000) return invalid()

  const entry = { createdAt: new Date().toISOString(), name, email, phone, message, agreed: true }
  try {
    await mkdir("data", { recursive: true, mode: 0o700 })
    await appendFile("data/contacts.jsonl", JSON.stringify(entry) + "\n", { mode: 0o600 })
  } catch {
    console.error("[contact] Не удалось сохранить заявку")
    return NextResponse.json({ ok: false }, { status: 503 })
  }

  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (token && chatId) {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: "🌿 Новая заявка на помощь лесу" }),
      signal: AbortSignal.timeout(4000),
    }).then(res => {
      if (!res.ok) console.error("[contact] Telegram", res.status)
    }).catch(() => console.error("[contact] Telegram недоступен"))
  }
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    const text = [name, email, phone, message].join("\n").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    await sendEmail("Новая заявка на помощь лесу", `<pre>${text}</pre>`)
      .catch(() => console.error("[contact] Ошибка отправки письма"))
  }
  return NextResponse.json({ ok: true })
}
