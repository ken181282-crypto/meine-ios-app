# Sicherheits-Update v23: Was du selbst noch tun musst

## 1. Alten Gemini-Schlüssel sperren (sofort!)
Der alte Schlüssel stand öffentlich in `abfall.html` und muss als bekannt gelten.
1. https://aistudio.google.com/apikey öffnen (oder Google Cloud Console → APIs & Dienste → Anmeldedaten)
2. Den Schlüssel, der mit `AIzaSyD8S9…` beginnt, **löschen**
3. Einen **neuen** Schlüssel erstellen (nicht in eine Datei schreiben!)

## 2. Neuen Schlüssel in Netlify hinterlegen
Netlify → deine Seite → *Site configuration* → *Environment variables* → *Add a variable*:

| Name | Wert |
|---|---|
| `GEMINI_API_KEY` | der neue Schlüssel aus Schritt 1 |
| `ALLOWED_EMAILS` | deine Admin-E-Mail (mehrere mit Komma trennen) |

Danach neu veröffentlichen (Deploy).

## 3. So hochladen, dass die Server-Funktion mitkommt
Die KI-Schätzung läuft jetzt über `netlify/functions/ki-fleisch.mjs`.
- **Per Git (GitHub verbunden) oder Netlify CLI** (`netlify deploy --prod`): funktioniert automatisch.
- **Per Drag & Drop** des Ordners werden Server-Funktionen nicht zuverlässig mit veröffentlicht.
  Dann läuft die Seite normal, nur die Foto-Schätzung meldet „KI-Schätzung nicht möglich“.
  Das Gewicht kann wie gewohnt per Hand eingetragen werden.

## 4. Empfohlen: Selbst-Registrierung in Firebase abschalten
Firebase Console → Authentication → Settings → *User actions* →
„Enable create (sign-up)“ **ausschalten**. Sonst kann sich jeder mit dem öffentlichen
Firebase-Schlüssel ein eigenes Konto anlegen.

## Was geändert wurde
- **admin.html**: Bestelltexte werden nicht mehr als HTML ausgeführt (Schutz vor eingeschleustem Code).
  CSV-Export gegen Excel-Formeln abgesichert.
- **index.html**: Fehler beim Bezahlen werden abgefangen. Ist bezahlt, aber Speichern klappt nicht:
  3 Versuche, deutlicher Hinweis + WhatsApp/Telefon für den Kunden, E-Mail an dich mit
  „⚠️ NICHT im Küchenmonitor“, automatisches Nachreichen beim nächsten Öffnen der Seite.
  Keine doppelten Bestellungen mehr bei Wiederholung (Bestellung wird unter der PayPal-ID gespeichert).
- **abfall.html**: Gemini-Schlüssel entfernt, Login nötig (gleiche Daten wie Admin),
  bei KI-Fehler kein erfundener Wert (vorher wurden still 1,5 kg eingetragen),
  Datum nachts korrekt, Zoomen wieder erlaubt.
- **manifest.json**: neu (fehlte), damit „Zum Home-Bildschirm“ und Offline-Modus funktionieren.
- **service-worker.js**: Version v23, robustere Installation, speichert keine Fehlerseiten.
