import { useState, useEffect, useRef, useCallback } from 'react';
import { ref, set, onValue, off } from 'firebase/database';
import { database } from '../firebase';

const GEMINI_API_KEY = 'AIzaSyCk0YAZBNPs4S2WijEdue2krDx-YCGuO4o';
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;

const LANGUAGES = [
  { code: 'en', name: 'English', speech: 'en-US', voice: 'en' },
  { code: 'hi', name: 'Hindi', speech: 'hi-IN', voice: 'hi' },
  { code: 'es', name: 'Spanish', speech: 'es-ES', voice: 'es' },
  { code: 'fr', name: 'French', speech: 'fr-FR', voice: 'fr' },
  { code: 'de', name: 'German', speech: 'de-DE', voice: 'de' },
  { code: 'ja', name: 'Japanese', speech: 'ja-JP', voice: 'ja' },
  { code: 'zh', name: 'Chinese', speech: 'zh-CN', voice: 'zh' },
  { code: 'ar', name: 'Arabic', speech: 'ar-SA', voice: 'ar' },
  { code: 'pt', name: 'Portuguese', speech: 'pt-BR', voice: 'pt' },
  { code: 'ru', name: 'Russian', speech: 'ru-RU', voice: 'ru' },
  { code: 'ko', name: 'Korean', speech: 'ko-KR', voice: 'ko' },
  { code: 'it', name: 'Italian', speech: 'it-IT', voice: 'it' },
  { code: 'ta', name: 'Tamil', speech: 'ta-IN', voice: 'ta' },
  { code: 'te', name: 'Telugu', speech: 'te-IN', voice: 'te' },
  { code: 'bn', name: 'Bengali', speech: 'bn-IN', voice: 'bn' },
  { code: 'mr', name: 'Marathi', speech: 'mr-IN', voice: 'mr' },
];

async function translateWithGemini(text, fromLangName, toLangName) {
  if (!text.trim() || fromLangName === toLangName) return text;
  try {
    const res = await fetch(GEMINI_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Translate the following text from ${fromLangName} to ${toLangName}. Return ONLY the translated text, nothing else.\n\nText: "${text}"` }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 500 },
      }),
    });
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || text;
  } catch (e) {
    console.error('[Gemini]', e);
    return text;
  }
}

function speakText(text, langCode) {
  if (!window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel(); // Stop any current speech
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = LANGUAGES.find(l => l.code === langCode)?.speech || 'en-US';
  utter.rate = 1.0;
  utter.pitch = 1.0;
  utter.volume = 1.0;
  window.speechSynthesis.speak(utter);
}

/**
 * LiveTranslator
 *
 * Architecture:
 * ─────────────
 * SPEAKER (isHost / seat 0):
 *   • Auto-captures mic via SpeechRecognition
 *   • Pushes live transcript to Firebase RTDB: /rooms/{roomId}/liveTranscript
 *
 * PARTICIPANTS (everyone else):
 *   • Listen to /rooms/{roomId}/liveTranscript in real-time
 *   • Select their preferred language
 *   • Gemini translates the incoming text
 *   • SpeechSynthesis reads the translation aloud
 *   • Subtitles displayed at the bottom of the screen
 */
export default function LiveTranslator({ roomId, isHost, speakerLang = 'en', muteAllPeers, unmuteAllPeers }) {
  const [isOpen, setIsOpen] = useState(false);
  const [targetLang, setTargetLang] = useState('en');
  const [speakerTranscript, setSpeakerTranscript] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [translating, setTranslating] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [subtitleLines, setSubtitleLines] = useState([]);
  const [translateActive, setTranslateActive] = useState(false);

  const recognitionRef = useRef(null);
  const lastTranslatedRef = useRef('');
  const transcriptRef = ref(database, `rooms/${roomId}/liveTranscript`);

  const SpeechRecognition = typeof window !== 'undefined'
    ? (window.SpeechRecognition || window.webkitSpeechRecognition)
    : null;

  const speakerLangName = LANGUAGES.find(l => l.code === speakerLang)?.name || 'English';
  const targetLangName = LANGUAGES.find(l => l.code === targetLang)?.name || 'English';

  /* ═══════════════════════════════════════════════════
   *  SPEAKER SIDE: capture mic → push transcript to Firebase
   * ═══════════════════════════════════════════════════ */
  const startSpeakerCapture = useCallback(() => {
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.lang = LANGUAGES.find(l => l.code === speakerLang)?.speech || 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalText += event.results[i][0].transcript + ' ';
        } else {
          interimText += event.results[i][0].transcript;
        }
      }

      const text = finalText || interimText;
      setSpeakerTranscript(text);

      // Push to Firebase for all participants
      set(transcriptRef, {
        text: text.trim(),
        lang: speakerLang,
        langName: speakerLangName,
        timestamp: Date.now(),
        isFinal: !!finalText,
      }).catch(console.error);
    };

    recognition.onerror = (e) => {
      console.error('[Speaker Recognition]', e.error);
    };

    recognition.onend = () => {
      // Auto-restart
      if (recognitionRef.current) {
        try { recognitionRef.current.start(); } catch (_) {}
      }
    };

    recognition.start();
    recognitionRef.current = recognition;
    setIsListening(true);
  }, [SpeechRecognition, speakerLang, speakerLangName, transcriptRef]);

  const stopSpeakerCapture = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    setIsListening(false);
  }, []);

  /* ═══════════════════════════════════════════════════
   *  PARTICIPANT SIDE: listen to Firebase → translate → TTS
   * ═══════════════════════════════════════════════════ */
  useEffect(() => {
    if (isHost || !translateActive) return; // Only listen when translate is active

    const unsub = onValue(transcriptRef, async (snap) => {
      const data = snap.val();
      if (!data || !data.text) return;

      setSpeakerTranscript(data.text);

      // Only translate final utterances to save API calls
      if (!data.isFinal) return;
      if (data.text === lastTranslatedRef.current) return;
      lastTranslatedRef.current = data.text;

      if (targetLang === data.lang) {
        // Same language — just display
        setTranslatedText(data.text);
        setSubtitleLines(prev => [
          { original: data.text, translated: data.text, time: new Date().toLocaleTimeString() },
          ...prev.slice(0, 9),
        ]);
        if (autoSpeak) speakText(data.text, targetLang);
        return;
      }

      // Translate via Gemini
      setTranslating(true);
      const result = await translateWithGemini(data.text, data.langName, targetLangName);
      setTranslatedText(result);
      setTranslating(false);

      setSubtitleLines(prev => [
        { original: data.text, translated: result, time: new Date().toLocaleTimeString() },
        ...prev.slice(0, 9),
      ]);

      // Speak the translation
      if (autoSpeak) speakText(result, targetLang);
    });

    return () => off(transcriptRef, 'value', unsub);
  }, [isHost, targetLang, targetLangName, autoSpeak, transcriptRef, translateActive]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      }
      window.speechSynthesis?.cancel();
      // Always unmute peers on cleanup
      unmuteAllPeers?.();
    };
  }, [unmuteAllPeers]);

  /* ═══════════════════════════════════════════════════
   *  UI
   * ═══════════════════════════════════════════════════ */

  // Collapsed button
  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        title="Live AI Translator"
        style={pillBtn}
      >
        <span style={{ fontSize: '18px' }}>🌐</span> Translator
      </button>
    );
  }

  return (
    <>
      {/* Subtitle Bar at bottom of screen */}
      {translatedText && (
        <div style={subtitleBar}>
          <div style={{ fontSize: '10px', color: '#64b5f6', marginBottom: '2px' }}>
            {translating ? '✨ Translating...' : `🌐 ${targetLangName}`}
          </div>
          <div style={{ fontSize: '16px', fontWeight: '600' }}>{translatedText}</div>
        </div>
      )}

      {/* Control Panel */}
      <div style={panelStyle}>
        {/* Header */}
        <div style={headerStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '18px' }}>🌐</span>
            <span style={{ fontWeight: '700', fontSize: '14px' }}>
              {isHost ? 'Speaker Broadcast' : 'Live Translation'}
            </span>
          </div>
          <button onClick={() => {
            stopSpeakerCapture();
            if (translateActive) { setTranslateActive(false); unmuteAllPeers?.(); window.speechSynthesis?.cancel(); }
            setIsOpen(false);
          }} style={closeBtn}>✕</button>
        </div>

        {/* HOST: Speaker controls */}
        {isHost ? (
          <div style={{ padding: '12px 16px' }}>
            <div style={{ fontSize: '12px', color: '#aaa', marginBottom: '8px' }}>
              Your speech is broadcast live to all participants for real-time translation.
            </div>

            <div style={{ marginBottom: '10px' }}>
              <label style={{ fontSize: '11px', color: '#888', marginBottom: '4px', display: 'block' }}>
                Speaking Language:
              </label>
              <select value={speakerLang} disabled style={selectStyle}>
                {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>

            <button
              onClick={isListening ? stopSpeakerCapture : startSpeakerCapture}
              style={{
                width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                fontWeight: '700', fontSize: '14px', fontFamily: '"Outfit", sans-serif', cursor: 'pointer',
                background: isListening ? 'linear-gradient(135deg, #c62828, #e53935)' : 'linear-gradient(135deg, #1565c0, #42a5f5)',
                color: '#fff', transition: 'all 0.2s',
                boxShadow: isListening ? '0 4px 16px rgba(198,40,40,0.4)' : '0 4px 16px rgba(21,101,192,0.4)',
              }}
            >
              {isListening ? '⏹ Stop Broadcasting' : '🎙 Start Broadcasting'}
            </button>

            {isListening && (
              <div style={{ marginTop: '10px', fontSize: '12px', color: '#ccc', minHeight: '24px' }}>
                <span style={{ color: '#ef5350' }}>🔴</span> {speakerTranscript || 'Speak now...'}
              </div>
            )}
          </div>
        ) : (
          /* PARTICIPANT: Language selector + controls */
          <div style={{ padding: '12px 16px' }}>
            <div style={{ fontSize: '12px', color: '#aaa', marginBottom: '10px' }}>
              {translateActive
                ? '🔇 Original speaker audio is muted. Hearing AI translation instead.'
                : 'Enable translation to mute the speaker and hear the AI-translated voice.'}
            </div>

            <div style={{ marginBottom: '10px' }}>
              <label style={{ fontSize: '11px', color: '#888', marginBottom: '4px', display: 'block' }}>
                Translate to:
              </label>
              <select value={targetLang} onChange={e => setTargetLang(e.target.value)} style={selectStyle}>
                {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            </div>

            {/* MAIN toggle: Enable/Disable Translation */}
            <button
              onClick={() => {
                if (translateActive) {
                  // Deactivate: unmute original speaker
                  setTranslateActive(false);
                  unmuteAllPeers?.();
                  window.speechSynthesis?.cancel();
                } else {
                  // Activate: mute original speaker, start AI voice
                  setTranslateActive(true);
                  muteAllPeers?.();
                }
              }}
              style={{
                width: '100%', padding: '12px', borderRadius: '10px', border: 'none',
                fontWeight: '700', fontSize: '14px', fontFamily: '"Outfit", sans-serif', cursor: 'pointer',
                background: translateActive
                  ? 'linear-gradient(135deg, #c62828, #e53935)'
                  : 'linear-gradient(135deg, #1565c0, #42a5f5)',
                color: '#fff', transition: 'all 0.2s',
                boxShadow: translateActive
                  ? '0 4px 16px rgba(198,40,40,0.4)'
                  : '0 4px 16px rgba(21,101,192,0.4)',
              }}
            >
              {translateActive ? '🔇 Stop Translation (Unmute Speaker)' : '🌐 Enable Live Translation'}
            </button>

            {/* Auto-speak toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
              <label style={{ fontSize: '13px', color: '#ccc', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={e => setAutoSpeak(e.target.checked)}
                  style={{ accentColor: '#1e88e5' }}
                />
                🔊 Auto-speak translations
              </label>
            </div>

            {/* Live status */}
            <div style={{
              padding: '10px 12px', borderRadius: '8px',
              background: 'rgba(30,80,160,0.15)', border: '1px solid rgba(100,180,255,0.1)',
              minHeight: '40px',
            }}>
              <div style={{ fontSize: '11px', color: '#64b5f6', marginBottom: '4px' }}>
                {translating ? '✨ Translating...' : (speakerTranscript ? '🎙 Speaker:' : '⏳ Waiting for speaker...')}
              </div>
              {speakerTranscript && (
                <div style={{ fontSize: '12px', color: '#999', marginBottom: '4px' }}>{speakerTranscript}</div>
              )}
              {translatedText && (
                <div style={{ fontSize: '14px', color: '#64b5f6', fontWeight: '600' }}>→ {translatedText}</div>
              )}
            </div>

            {/* Manual speak button */}
            {translatedText && (
              <button
                onClick={() => speakText(translatedText, targetLang)}
                style={{
                  marginTop: '8px', width: '100%', padding: '8px', borderRadius: '8px',
                  border: '1px solid rgba(100,180,255,0.2)', background: 'rgba(30,80,160,0.2)',
                  color: '#64b5f6', cursor: 'pointer', fontSize: '12px', fontFamily: '"Outfit",sans-serif',
                }}
              >
                🔊 Replay Translation
              </button>
            )}
          </div>
        )}

        {/* Subtitle History */}
        {subtitleLines.length > 0 && !isHost && (
          <div style={{ maxHeight: '140px', overflowY: 'auto', padding: '0 16px 10px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
            <div style={{ fontSize: '10px', color: '#555', padding: '6px 0' }}>History</div>
            {subtitleLines.map((item, i) => (
              <div key={i} style={{ marginBottom: '6px', fontSize: '11px' }}>
                <span style={{ color: '#777' }}>{item.time}</span>
                <span style={{ color: '#999', marginLeft: '6px' }}>{item.original}</span>
                <div style={{ color: '#64b5f6' }}>→ {item.translated}</div>
              </div>
            ))}
          </div>
        )}

        <div style={{ padding: '4px 16px 8px', textAlign: 'center', fontSize: '10px', color: '#333' }}>
          Powered by Gemini AI
        </div>
      </div>
    </>
  );
}

/* ─── Styles ─── */
const pillBtn = {
  position: 'fixed', bottom: '90px', left: '24px', zIndex: 100,
  padding: '10px 16px',
  background: 'linear-gradient(135deg, rgba(10,30,60,0.95), rgba(20,80,140,0.9))',
  backdropFilter: 'blur(16px)', border: '1px solid rgba(100,180,255,0.4)',
  borderRadius: '30px', color: '#fff', fontSize: '14px', fontWeight: '700',
  fontFamily: '"Outfit", sans-serif', cursor: 'pointer',
  boxShadow: '0 4px 20px rgba(30,100,200,0.4)',
  display: 'flex', alignItems: 'center', gap: '8px',
};

const panelStyle = {
  position: 'fixed', bottom: '90px', left: '24px', zIndex: 100,
  width: '340px', maxHeight: '480px',
  background: 'rgba(8,12,24,0.95)', backdropFilter: 'blur(24px)',
  borderRadius: '16px', border: '1px solid rgba(100,180,255,0.2)',
  boxShadow: '0 8px 40px rgba(0,0,0,0.6)',
  fontFamily: '"Outfit", sans-serif', color: '#fff',
  display: 'flex', flexDirection: 'column', overflow: 'hidden',
};

const headerStyle = {
  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  padding: '10px 16px', borderBottom: '1px solid rgba(255,255,255,0.1)',
  background: 'linear-gradient(135deg, rgba(20,40,80,0.6), rgba(30,60,120,0.4))',
};

const closeBtn = {
  background: 'none', border: 'none', color: '#888', cursor: 'pointer', fontSize: '18px', lineHeight: 1,
};

const subtitleBar = {
  position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)',
  zIndex: 150, padding: '10px 24px', borderRadius: '12px',
  background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(16px)',
  border: '1px solid rgba(100,180,255,0.2)', color: '#fff',
  textAlign: 'center', fontFamily: '"Outfit", sans-serif',
  maxWidth: '80vw', boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
};

const selectStyle = {
  width: '100%', padding: '8px 10px', borderRadius: '8px',
  border: '1px solid rgba(255,255,255,0.15)',
  background: 'rgba(255,255,255,0.08)', color: '#fff',
  fontSize: '13px', fontFamily: '"Outfit", sans-serif',
  cursor: 'pointer', outline: 'none',
};
