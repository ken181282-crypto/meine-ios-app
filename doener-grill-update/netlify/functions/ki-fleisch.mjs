// Netlify-Funktion: KI-Schätzung des Fleischabfalls per Foto.
// Der Gemini-Schlüssel steht nur hier auf dem Server (Umgebungsvariable), nie im Browser.
//
// In Netlify unter "Site configuration → Environment variables" anlegen:
//   GEMINI_API_KEY   = der NEUE Gemini-Schlüssel
//   ALLOWED_EMAILS   = Admin-E-Mail(s), die die Funktion benutzen dürfen, mit Komma getrennt
// Optional:
//   FIREBASE_WEB_API_KEY = falls der Firebase-Schlüssel anders ist als unten

const DEFAULT_FIREBASE_WEB_API_KEY = 'AIzaSyCtJD_5AXQkuTSjUd4ROgVlTVkOpp-toak'; // öffentlicher Web-Schlüssel, steht auch in index.html
const MAX_IMAGE_CHARS = 3_000_000; // ca. 2,2 MB Bild; die Seite schickt ~100 KB

const PROMPT = 'Du bist ein Küchen Assistent in einem Döner Imbiss. Schätze das Netto Gewicht des weggeworfenen Dönerfleischs auf diesem Foto in Kilogramm (als Referenz dient ein normaler 10 Liter Gastro Eimer, der voll ca. 6,5 kg geschnittenes Fleisch fasst). Antworte NUR mit einer einzigen Dezimalzahl mit Punkt, z.B. 2.4';

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });
}

// Prüft den Firebase-Login-Token bei Google und gibt die E-Mail zurück (oder null)
async function verifyFirebaseUser(idToken) {
  const key = process.env.FIREBASE_WEB_API_KEY || DEFAULT_FIREBASE_WEB_API_KEY;
  const res = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken })
  });
  if (!res.ok) return null;
  const data = await res.json();
  const user = data.users && data.users[0];
  return user && user.email ? user.email.toLowerCase() : null;
}

export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'Nur POST erlaubt' }, 405);

  const geminiKey = process.env.GEMINI_API_KEY;
  const allowed = (process.env.ALLOWED_EMAILS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!geminiKey || allowed.length === 0) {
    return json({ error: 'Server nicht eingerichtet (GEMINI_API_KEY / ALLOWED_EMAILS fehlen)' }, 500);
  }

  const authHeader = req.headers.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!idToken) return json({ error: 'Nicht angemeldet' }, 401);

  let email = null;
  try { email = await verifyFirebaseUser(idToken); } catch (e) { console.error(e); }
  if (!email) return json({ error: 'Login ungültig oder abgelaufen' }, 401);
  if (!allowed.includes(email)) return json({ error: 'Keine Berechtigung' }, 403);

  let image = '';
  try {
    const body = await req.json();
    image = typeof body.image === 'string' ? body.image : '';
  } catch (e) {
    return json({ error: 'Ungültige Anfrage' }, 400);
  }
  if (!image || image.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/=]+$/.test(image)) {
    return json({ error: 'Kein gültiges Bild' }, 400);
  }

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': geminiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: 'image/jpeg', data: image } }] }]
      })
    });
    if (!res.ok) {
      console.error('Gemini-Fehler', res.status, await res.text());
      return json({ error: 'KI-Dienst nicht erreichbar' }, 502);
    }
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const match = text.replace(',', '.').match(/\d+(\.\d+)?/);
    const kg = match ? parseFloat(match[0]) : NaN;
    if (!isFinite(kg) || kg < 0 || kg > 50) return json({ error: 'KI-Antwort unbrauchbar' }, 502);
    return json({ kg });
  } catch (e) {
    console.error(e);
    return json({ error: 'KI-Dienst nicht erreichbar' }, 502);
  }
};
