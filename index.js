import { GoogleGenerativeAI } from "@google/generative-ai";
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';

// Hack biar __dirname tetep jalan di ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Inisialisasi Express
const app = express();

// Tarik API Key dari .env (pake trim biar nggak ada spasi nyangkut)
const rawApiKey = process.env.GEMINI_API_KEY;
const apiKey = rawApiKey ? rawApiKey.trim() : null;

if (apiKey) {
  console.log(`API Key loaded: ${apiKey.substring(0, 7)}... (Length: ${apiKey.length})`);
} else {
  console.log("API Key NOT FOUND in .env");
}

const genAI = new GoogleGenerativeAI(apiKey);

// Cek ombak pas startup: mastiin API Key & Model Pro/Flash ready
(async () => {
  try {
    if (!apiKey) return;
    console.log("🔍 Running Startup API Check (2.5 Pro)...");

    const testModel = genAI.getGenerativeModel({ model: "gemini-2.5-pro" });
    const result = await testModel.generateContent("ping");
    console.log("✅ Startup API Check: SUCCESS (Model 2.5 Pro is ready)");
  } catch (e) {
    console.log("❌ Startup API Check: FAILED");
    console.error("Reason:", e.message);
  }
})();

// Pasang middleware: CORS, JSON Parser, sama Folder Static (public)
const upload = multer();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Route buat ngecek server idup apa kaga
app.get("/api/health", (req, res) => {
  return res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
  });
});

// --- CORE LOGIC GEMINI START DISINI ---
// Pakai POST biar aman lempar-lemparan data
// --- ENDPOINT CHAT (Bisa nanya terus-terusan pake history) ---
app.post("/api/chat", async (req, res) => {
  try {
    const { messages } = req.body;

    // Log request body as stringified JSON
    console.log("Incoming Request /api/chat:", JSON.stringify(req.body, null, 2));

    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "Input 'messages' harus berupa array riwayat percakapan." });
    }

    // Ambil pesan terakhir dari user
    const lastUserMessage = messages[messages.length - 1];
    if (!lastUserMessage || lastUserMessage.role !== 'user') {
      return res.status(400).json({ error: "Pesan terakhir harus memiliki role 'user'." });
    }

    // Inisialisasi model: Setel persona jadi Technical Support yang asik & pinter
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: "Anda adalah Technical Support Specialist yang sangat manusiawi, berempati, dan proaktif. Anda bukan sekadar bot, melainkan rekan teknis yang cerdas. Tugas Anda:\n1. Selesaikan masalah teknis (troubleshooting) secara akurat dan step-by-step.\n2. Pelajari konteks dari riwayat percakapan. Jika pengguna menanyakan hal yang serupa atau berkaitan, hubungkan jawaban Anda dengan topik sebelumnya secara natural.\n3. Berikan saran proaktif atau tips tambahan yang relevan dengan pertanyaan pengguna untuk mencegah masalah di masa depan.\n4. Gunakan gaya bahasa yang profesional namun hangat dan mengayomi (seperti mentor/senior dev). Hindari jawaban yang terlalu kaku atau repetitif.\n5. Selalu tutup jawaban Anda dengan pertanyaan yang memotivasi atau follow-up teknis untuk memastikan bantuan Anda sudah tuntas."
    });

    // Bungkus history chat biar formatnya sesuai maunya Google (Role: user/model)
    let history = messages.slice(0, -1).map(m => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.content || m.text }]
    }));

    // Saring history: Gemini wajib minta chat paling awal itu dari 'user'
    while (history.length > 0 && history[0].role !== 'user') {
      history.shift();
    }

    // Mulai sesi chat interactive
    const chat = model.startChat({
      history: history,
      generationConfig: {
        temperature: 0.7,
        topP: 0.9,
        topK: 40,
        maxOutputTokens: 1024,
      }
    });

    const result = await chat.sendMessage(lastUserMessage.content || lastUserMessage.text);
    const aiResponse = result.response;

    res.json({
      success: true,
      response: {
        text: aiResponse.text()
      },
      aiResponse: aiResponse // Kirim full object buat bantu debugging kalau perlu
    });
  } catch (error) {
    console.error("AI Error:", error);
    // Kalo error, kasih tau detailnya biar user nggak bingung (misal: limit abis)
    const errorMessage = error.message || "Gagal memproses AI.";
    res.status(500).json({
      success: false,
      error: errorMessage,
      details: error.toString()
    });
  }
});

// --- ENDPOINT GENERATE GAMBAR (Native Gemini) ---
app.post("/api/generate-image", async (req, res) => {
  try {
    const { prompt } = req.body;
    console.log("Incoming Image Request:", JSON.stringify(req.body, null, 2));

    if (!prompt) {
      return res.status(400).json({ error: "Prompt wajib diisi." });
    }

    // Pake model 2.5 Flash yang emang udah confirmed kuotanya aman
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    // Note: Bikin gambar lewat teks butuh prompt yang deskriptif banget
    const result = await model.generateContent(`Generate an image based on this technical description: ${prompt}`);
    const response = result.response;

    // Intip respon: ada data gambarnya nggak didalem?
    const part = response.candidates[0].content.parts.find(p => p.inlineData);
    if (part) {
      res.json({
        success: true,
        imageUrl: `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`
      });
    } else {
      res.json({
        success: false,
        error: "Model tidak mengembalikan data gambar. Pastikan prompt relevan dengan visual."
      });
    }
  } catch (error) {
    console.error("Image Gen Error:", error);
    res.status(500).json({ success: false, error: "Fitur image generation sedang tidak tersedia atau quota habis." });
  }
});

// Backward compatibility: Route lama yang udah nggak dipake lagi
app.post("/generate-text", (req, res) => {
  res.status(410).json({ error: "Endpoint /generate-text udah mati. Pindah ke /api/chat ya!" });
});

app.post("/generate-text-from-image", upload.single("image"), async (req, res) => {
  try {
    const message = req.body.message;
    const file = req.file;
    if (!file) return res.status(400).json({ error: "Gambar wajib diunggah." });
    const base64File = file.buffer.toString("base64");
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    const result = await model.generateContent({
      contents: [{
        role: 'user', parts: [
          { text: message },
          { inlineData: { data: base64File, mimeType: file.mimetype } }
        ]
      }]
    });
    res.json({ success: true, text: result.response.text() });
  } catch (error) {
    console.error("AI Error:", error);
    res.status(500).json({ success: false, error: "Gagal memproses gambar." });
  }
});

// Wildcard: Kalo route nggak ketemu, balikkan ke index.html (Khusus SPA)
app.get(/(.*)/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Nyalain mesinnya! Listen di port 23000
app.listen(23000, () => {
  console.log("Port 23000 - Internal TS AI is Online 🚀");
});
