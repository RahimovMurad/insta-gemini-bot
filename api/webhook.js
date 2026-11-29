export default async function handler(req, res) {
    const VERIFY_TOKEN = "murad_secret_2026"; // Meta-ya yazacağımız təsdiq şifrəsi
    const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
    const IG_ACCESS_TOKEN = process.env.IG_ACCESS_TOKEN;

    // 1. Meta Webhook təsdiqləməsi (GET sorğusu)
    if (req.method === "GET") {
        const mode = req.query["hub.mode"];
        const token = req.query["hub.verify_token"];
        const challenge = req.query["hub.challenge"];

        if (mode === "subscribe" && token === VERIFY_TOKEN) {
            return res.status(200).send(challenge);
        }
        return res.status(403).send("Verification failed");
    }

    // 2. Gələn Instagram mesajlarını emal etmək (POST sorğusu)
    if (req.method === "POST") {
        const body = req.body;

        if (body.object === "instagram") {
            for (const entry of body.entry) {
                const messaging = entry.messaging || [];
                for (const event of messaging) {
                    // Öz göndərdiyimiz mesajlara (is_echo) və boş mesajlara cavab verməmək üçün:
                    if (event.message && event.message.text && !event.message.is_echo) {
                        const senderId = event.sender.id;
                        const userText = event.message.text;

                        try {
                            // Gemini 2.5 Flash-dan cavab alırıq
                            const geminiRes = await fetch(
                                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`,
                                {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                        system_instruction: {
                                            parts: [
                                                {
                                                    text: "Sən müasir veb-saytlar, korporativ portallar və IT həllər hazırlayan studiyanın satış menecerisən. Səlis, səmimi və qısa Azərbaycan dilində cavab ver. Müştəri sayt istədikdə biznes sahəsini və məqsədini soruş, sonda WhatsApp nömrəsini al ki, texniki rəhbər nümunələr və qiymət göndərsin."
                                                }
                                            ]
                                        },
                                        contents: [{ parts: [{ text: userText }] }]
                                    })
                                }
                            );

                            const geminiData = await geminiRes.json();
                            const replyText =
                                geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ||
                                "Salam! Hazırda sorğunuzu qeydə aldım, qısa zamanda sizə geri dönüş ediləcək.";

                            // Cavabı Instagram API ilə müştəriyə göndəririk
                            await fetch(
                                `https://graph.instagram.com/v21.0/me/messages?access_token=${IG_ACCESS_TOKEN}`,
                                {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                        recipient: { id: senderId },
                                        message: { text: replyText }
                                    })
                                }
                            );
                        } catch (error) {
                            console.error("Xəta:", error);
                        }
                    }
                }
            }
            return res.status(200).send("EVENT_RECEIVED");
        }
        return res.status(404).send("Not Found");
    }
}