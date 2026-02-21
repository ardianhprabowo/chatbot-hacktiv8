/**
 * Hacktiv8 TS AI - Script Frontend
 * Isinya logic chat, image gen, ama perintilan UI.
 */

// Wadah buat nampung log obrolan (format array object buat Gemini)
let chatMessages = [
    { role: 'model', content: 'Halo! Saya adalah Technical Support Specialist internal. Ada yang bisa saya bantu terkait kendala teknis atau troubleshooting sistem hari ini?' }
];

const form = document.getElementById('chat-form');
const input = document.getElementById('user-input');
const chatBox = document.getElementById('chat-box');
const sendBtn = document.getElementById('send-btn');

// Ambil perintilan DOM buat Image Generation
const imgGenToggle = document.getElementById('img-gen-toggle');
const imgGenContainer = document.getElementById('image-gen-container');
const closeImgGen = document.getElementById('close-img-gen');
const imgPrompt = document.getElementById('img-prompt');
const generateImgBtn = document.getElementById('generate-img-btn');
const imgResult = document.getElementById('img-result');

// Logic utama pas user klik "Kirim"
form.addEventListener('submit', async function (e) {
    e.preventDefault();

    const userMessage = input.value.trim();
    if (!userMessage) return;

    // 1. Render pesan user ke box chat
    appendMessage('user', userMessage);

    // 2. Masukkan ke history obrolan lokal
    chatMessages.push({ role: 'user', content: userMessage });

    input.value = '';

    // Matiin tombol biar kaga bisa spam klik pas nunggu respon
    sendBtn.disabled = true;

    // Kasih tanda kalo bot lagi "mikir"
    const loadingId = appendLoadingMessage();

    try {
        // Tembak API backend (pake fetch) bawa history lengkap biar bot kaga amnesia
        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ messages: chatMessages })
        });

        const data = await response.json();

        // Hapus loading bar-nya
        removeMessageById(loadingId);

        if (data.success) {
            const botResponse = data.response.text;
            // Render jawaban AI hasil olahan Gemini
            appendMessage('bot', botResponse);

            // Masukin respon bot ke history biar obrolan nyambung terus
            chatMessages.push({ role: 'model', content: botResponse });
        } else {
            // Kalo ada technical error (quota abis dll), kasih tau bener-bener errornya apa
            const errorMsg = data.error || 'Maaf, saya sedang mengalami kendala teknis.';
            appendMessage('bot', `⚠️ **Technical Error:** ${errorMsg}\n\n*Jika ini adalah error 'Quota Exceeded', harap tunggu beberapa menit atau gunakan API Key lain.*`);
        }
    } catch (error) {
        removeMessageById(loadingId);
        appendMessage('bot', 'Terjadi kesalahan koneksi. Pastikan server sudah berjalan.');
        console.error('Fetch error:', error);
    } finally {
        // Nyalain lagi tombolnya
        sendBtn.disabled = false;
        input.focus();
    }
});

// --- LOGIC IMAGE GENERATION ---
imgGenToggle.addEventListener('click', () => {
    imgGenContainer.classList.toggle('hidden');
});

closeImgGen.addEventListener('click', () => {
    imgGenContainer.classList.add('hidden');
});

generateImgBtn.addEventListener('click', async () => {
    const prompt = imgPrompt.value.trim();
    if (!prompt) return;

    generateImgBtn.disabled = true;
    generateImgBtn.textContent = 'Generating...';
    imgResult.innerHTML = '<span style="font-size: 0.8rem; color: #94a3b8;">Processing image...</span>';

    try {
        const response = await fetch('/api/generate-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: prompt })
        });

        const data = await response.json();

        if (data.success) {
            imgResult.innerHTML = `<img src="${data.imageUrl}" alt="Generated Image" />`;
        } else {
            imgResult.innerHTML = `<span style="font-size: 0.8rem; color: #ef4444;">${data.error}</span>`;
        }
    } catch (error) {
        imgResult.innerHTML = '<span style="font-size: 0.8rem; color: #ef4444;">Gagal generate gambar.</span>';
    } finally {
        generateImgBtn.disabled = false;
        generateImgBtn.textContent = 'Generate';
    }
});

// --- LOGIC EFEK PARALLAX (Gambar gerak pas mouse lewat) ---
document.addEventListener('mousemove', (e) => {
    const x = (e.clientX / window.innerWidth) - 0.5;
    const y = (e.clientY / window.innerHeight) - 0.5;

    document.querySelector('.layer-1').style.transform = `translate(${x * 20}px, ${y * 20}px)`;
    document.querySelector('.layer-2').style.transform = `translate(${x * 40}px, ${y * 40}px)`;
});

// --- HELPER FUNCTIONS (Kuli panggul render UI) ---
function appendMessage(sender, text) {
    const msg = document.createElement('div');
    msg.classList.add('message', sender);
    msg.innerHTML = text.replace(/\n/g, '<br>');
    chatBox.appendChild(msg);
    chatBox.scrollTop = chatBox.scrollHeight;
}

function appendLoadingMessage() {
    const id = 'loading-' + Date.now();
    const msg = document.createElement('div');
    msg.classList.add('message', 'bot');
    msg.id = id;
    msg.textContent = 'Support sedang menganalisa...';
    chatBox.appendChild(msg);
    chatBox.scrollTop = chatBox.scrollHeight;
    return id;
}

function removeMessageById(id) {
    const el = document.getElementById(id);
    if (el) el.remove();
}
