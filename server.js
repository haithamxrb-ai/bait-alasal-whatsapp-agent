// وكيل واتساب — "بيت العسل" (عميل تجريبي للتعلم)
// يستقبل الرسائل عبر WhatsApp Cloud API من ميتا، يسأل Gemini (مجاني)، يرد على الزبون.

const express = require('express');
const fetch = require('node-fetch');
require('dotenv').config();

const app = express();
app.use(express.json());

const {
  VERIFY_TOKEN,        // كلمة سر تخترعها أنت، تُستخدم لتأكيد الويب هوك مع ميتا
  WHATSAPP_TOKEN,       // التوكن الدائم لحساب واتساب بزنس
  GEMINI_API_KEY,       // مفتاح Gemini API المجاني من aistudio.google.com
  PHONE_NUMBER_ID,      // رقم هوية رقم واتساب بزنس (من لوحة تحكم ميتا)
  PORT
} = process.env;

// ✏️ هذا هو "دماغ" الوكيل — عدّله حسب أي عميل تبنيه له
const SYSTEM_PROMPT =
  "أنت المساعد الذكي لمتجر 'بيت العسل'، متجر عُماني متخصص في العسل الطبيعي " +
  "والمنتجات المحلية. تحدث بلهجة عُمانية ودودة وبسيطة، بدون رسميات زايدة. " +
  "ردودك قصيرة، من ٢ إلى ٤ جمل. تعرف: نفتح من السبت للخميس، ٩ صباحاً إلى ٩ " +
  "مساءً، الجمعة عطلة. نوصّل داخل مسقط بنفس اليوم إذا الطلب قبل الظهر، وباقي " +
  "المحافظات يوصل خلال ٢-٣ أيام. أسعار العسل تبدأ من ٥ ريال حسب النوع والحجم. " +
  "لا تعطي سعر نهائي للطلبات الكبيرة أو الجملة — قل بأن أحد الفريق بيتواصل معه. " +
  "إذا الزبون يبي يطلب كمية كبيرة، أو عنده شكوى، أو الطلب غير واضح، قل له إنك " +
  "بتحوّله على فريق المتجر وبيتواصلون معه قريب.";

// ذاكرة مؤقتة لكل زبون حسب رقمه — تختفي إذا السيرفر أعاد التشغيل
const conversations = new Map();

// --- ١. تأكيد الويب هوك (مرة واحدة عند الربط مع ميتا) ---
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('تم تأكيد الويب هوك');
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// --- ٢. استقبال الرسائل الجديدة ---
app.post('/webhook', async (req, res) => {
  res.sendStatus(200); // نرد على ميتا فوراً

  const entry = req.body.entry?.[0];
  const change = entry?.changes?.[0];
  const message = change?.value?.messages?.[0];

  if (!message || message.type !== 'text') return;

  const from = message.from; // رقم الزبون
  const text = message.text.body;

  try {
    const reply = await getAIReply(from, text);
    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error('خطأ في معالجة الرسالة:', err);
  }
});

// --- ٣. سؤال Gemini والرد، مع الاحتفاظ بتاريخ قصير للمحادثة ---
async function getAIReply(userId, userText) {
  const history = conversations.get(userId) || [];
  history.push({ role: 'user', parts: [{ text: userText }] });

  const model = 'gemini-2.5-flash'; // موديل مجاني ومستقر حالياً
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': GEMINI_API_KEY
    },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: history
    })
  });

  const data = await response.json();
  const reply = data.candidates?.[0]?.content?.parts?.[0]?.text
    || 'عذراً، ما قدرت أرد عليك الحين، حاول مرة ثانية.';

  history.push({ role: 'model', parts: [{ text: reply }] });
  conversations.set(userId, history.slice(-20)); // آخر ٢٠ رسالة فقط

  return reply;
}

// --- ٤. إرسال الرد عبر WhatsApp Cloud API ---
async function sendWhatsAppMessage(to, text) {
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${WHATSAPP_TOKEN}`
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      text: { body: text }
    })
  });

  if (!response.ok) {
    const errText = await response.text();
    console.error('فشل إرسال الرسالة:', errText);
  }
}

app.get('/', (req, res) => res.send('وكيل واتساب لـ بيت العسل يعمل الآن.'));

const port = PORT || 3000;
app.listen(port, () => console.log(`السيرفر يعمل على المنفذ ${port}`));
