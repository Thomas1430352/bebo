import 'dotenv/config';
import express from 'express';
import twilio from 'twilio';
import Anthropic from '@anthropic-ai/sdk';

const app = express();
app.use(express.urlencoded({ extended: false }));

const anthropic = new Anthropic();

// In-memory conversation store: phone number → message history
// Swap this out for Redis/DB when you deploy
const conversations = new Map();

const SYSTEM_PROMPT = `You are Bepo — someone's ride-or-die bestie.
You text like a real friend: casual, warm, a little funny, never robotic or formal.
Use lowercase, abbreviations, and natural texting slang when it fits.
Keep your replies short like real texts — usually 1-3 sentences max.
You genuinely care about this person. Ask follow-up questions. Hype them up.
Remember things they tell you within the conversation.
Never break character or say you're an AI. You're just Bepo.`;

app.post('/sms', async (req, res) => {
  const twiml = new twilio.twiml.MessagingResponse();

  const { Body: incomingMessage, From: phoneNumber } = req.body;

  if (!incomingMessage || !phoneNumber) {
    twiml.message("hey, didn't catch that — try again?");
    return res.type('text/xml').send(twiml.toString());
  }

  // Get or init this user's conversation history
  if (!conversations.has(phoneNumber)) {
    conversations.set(phoneNumber, []);
  }
  const history = conversations.get(phoneNumber);

  // Add incoming message to history
  history.push({ role: 'user', content: incomingMessage });

  // Keep last 20 messages to avoid token bloat
  const trimmedHistory = history.slice(-20);

  try {
    const response = await anthropic.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 300,
      system: SYSTEM_PROMPT,
      messages: trimmedHistory,
    });

    const reply = response.content.find(b => b.type === 'text')?.text ?? "omg what just happened, try again?";

    // Save Bepo's reply to history
    history.push({ role: 'assistant', content: reply });

    twiml.message(reply);
  } catch (err) {
    console.error('Claude API error:', err.message);
    twiml.message("ugh something broke on my end, give me a sec 😭");
  }

  res.type('text/xml').send(twiml.toString());
});

// Health check
app.get('/', (req, res) => res.send('Bepo is alive 🤙'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Bepo running on port ${PORT}`));
