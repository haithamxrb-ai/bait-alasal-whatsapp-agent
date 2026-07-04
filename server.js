// وكيل واتساب — "بيت العسل" (عميل تجريبي للتعلم)
// يستقبل الرسائل عبر WhatsApp Cloud API من ميتا، يسأل Claude، يرد على الزبون.

const express = require('express');
const fetch = require('node-fetch');
require('dotenv').config();

const app = express();
app.use(express.json());

const {
  VERIFY_TOKEN,        // كلمة سر تخترعها أنت، تُستخدم لتأكيد الويب هوك مع ميتا
  WHATSAPP_TOKEN,       // التوكن الدائم لحساب واتساب بزنس
  ANTHROPIC_API_KEY,    // مفتاح Claude API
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
    const reply = await getClaudeReply(from, text);
    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error('خطأ في معالجة الرسالة:', err);
  }
});

// --- ٣. سؤال Claude والرد، مع الاحتفاظ بتاريخ قصير للمحادثة ---
async function getClaudeReply(userId, userText) {
  const history = conversations.get(userId) || [];
  history.push({ role: 'user', content: userText });

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 400,
      system: SYSTEM_PROMPT,
      messages: history
    })
  });

  const data = await response.json();
  const textBlock = data.content?.find(b => b.type === 'text');
  const reply = textBlock ? textBlock.text : 'عذراً، ما قدرت أرد عليك الحين، حاول مرة ثانية.';

  history.push({ role: 'assistant', content: reply });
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
