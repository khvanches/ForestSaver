import { appendFile, mkdir } from "node:fs/promises"
import { after, NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { sendEmail } from "@/lib/email"
import { generateCertificate } from "@/lib/certificate"
import { gifts } from "@/lib/gifts"

const orderSchema = z.object({
  giftId: z.enum(["one", "grove", "vip"]),
  name: z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/),
  email: z.string().trim().max(254).email(),
  phone: z.string().trim().regex(/^[+0-9 ()-]{7,32}$/)
    .refine(value => /^\d{7,15}$/.test(value.replace(/\D/g, ""))),
  recipient: z.string().trim().min(1).max(80).regex(/^[^\r\n]+$/),
  agreed: z.literal(true),
})

export async function POST(req: NextRequest) {
  const invalid = () => NextResponse.json({ ok: false }, { status: 400 })
  if (!req.headers.get("content-type")?.startsWith("application/json") ||
      Number(req.headers.get("content-length")) > 16384) return invalid()
  const result = orderSchema.safeParse(await req.json().catch(() => null))
  if (!result.success) return invalid()

  const { giftId, name, email, phone, recipient } = result.data
  const { title, price } = gifts[giftId]
  const now = new Date()
  const certNumber = now.toISOString().slice(0, 10).replaceAll("-", "") + "-" + crypto.randomUUID().slice(0, 8)
  const entry = { ...result.data, title, price, createdAt: now.toISOString(), certNumber }
  try {
    await mkdir("data", { recursive: true, mode: 0o700 })
    await appendFile("data/orders.jsonl", JSON.stringify(entry) + "\n", { mode: 0o600 })
  } catch {
    console.error("[order] Не удалось сохранить заказ")
    return NextResponse.json({ ok: false }, { status: 503 })
  }

  after(async () => {
    const token = process.env.TELEGRAM_BOT_TOKEN
    const chatId = process.env.TELEGRAM_CHAT_ID
    if (token && chatId) {
      const base = process.env.TELEGRAM_API_BASE || "https://api.telegram.org"
      const response = await fetch(`${base}/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: `🌲 Новая заявка на посадку: ${title} · ${price}` }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null)
      if (!response?.ok) console.error("[order] Ошибка отправки в Telegram")
    }
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) return
    const pdf = await generateCertificate({ recipient, certNumber, date: now.toLocaleDateString("ru-RU") })
      .catch(() => {
        console.error("[order] Ошибка генерации сертификата")
        return null
      })
    const text = `${title} · ${price}\nКому: ${recipient}\nИмя: ${name}\nПочта: ${email}\nТелефон: ${phone}`
      .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    await sendEmail(
      `Новая заявка: ${title} · Сертификат №${certNumber}`,
      `<pre>${text}</pre>`,
      pdf ? [{ filename: `certificate-${certNumber}.pdf`, content: pdf, contentType: "application/pdf" }] : undefined
    ).catch(() => console.error("[order] Ошибка отправки письма"))
  })
  return NextResponse.json({ ok: true })
}
