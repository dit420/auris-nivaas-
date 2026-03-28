import { useState, useEffect } from 'react';

const pill = {
  position: 'fixed',
  top: '16px',
  right: '16px',
  zIndex: 200,
  padding: '10px 18px',
  borderRadius: '40px',
  fontSize: '14px',
  fontWeight: '700',
  fontFamily: '"Outfit", sans-serif',
  cursor: 'pointer',
  letterSpacing: '0.5px',
  display: 'flex',
  alignItems: 'center',
  gap: '8px',
  border: 'none',
  transition: 'all 0.2s ease',
  backdropFilter: 'blur(16px)',
};

const PURPLE = {
  background: 'linear-gradient(135deg, rgba(30,10,50,0.9), rgba(80,30,120,0.9))',
  border: '1px solid rgba(160,100,255,0.5)',
  color: '#fff',
  boxShadow: '0 4px 24px rgba(130,60,220,0.5)',
};
const GREEN = {
  background: 'linear-gradient(135deg, rgba(10,50,10,0.9), rgba(30,120,30,0.9))',
  border: '1px solid rgba(100,255,100,0.5)',
  color: '#fff',
  boxShadow: '0 4px 24px rgba(40,200,40,0.5)',
};
const GRAY = {
  background: 'rgba(50,50,50,0.8)',
  border: '1px solid #444',
  color: '#888',
  cursor: 'not-allowed',
};
const ORANGE = {
  background: 'linear-gradient(135deg, rgba(90,40,0,0.95), rgba(200,100,0,0.9))',
  border: '1px solid rgba(255,160,60,0.6)',
  color: '#fff',
  boxShadow: '0 4px 24px rgba(220,130,30,0.5)',
};

function isIOS() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function isMobile() {
  return /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
}

/** ===== Cardboard overlay (side-by-side split) ===== */
function CardboardOverlay({ onExit }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: '#000',
        flexDirection: 'column',
      }}
    >
      {/* Clone the canvas as two side-by-side iframes pointing at a special render URL */}
      <p style={{ color: '#888', fontSize: 12, fontFamily: 'Outfit,sans-serif', marginBottom: 8 }}>
        Place phone in cardboard headset. Use gyroscope to look around.
      </p>
      <div style={{ display: 'flex', gap: 2, width: '100vw', flex: 1 }}>
        {[0, 1].map(eye => (
          <div
            key={eye}
            style={{
              flex: 1, height: '100%', overflow: 'hidden',
              borderRadius: eye === 0 ? '0 4px 4px 0' : '4px 0 0 4px',
            }}
          >
            <iframe
              src={window.location.href + '?gyro=1&eye=' + eye}
              style={{ width: '200%', height: '100%', border: 'none', transform: eye === 0 ? 'none' : 'translateX(-50%)' }}
              title={`VR Eye ${eye}`}
            />
          </div>
        ))}
      </div>
      <button
        onClick={onExit}
        style={{ ...pill, ...GREEN, position: 'relative', top: 'auto', right: 'auto', margin: '12px 0' }}
      >
        ⏹ Exit VR
      </button>
    </div>
  );
}

/**
 * VRButton: Smart VR entry for all platforms.
 * — WebXR (Quest, PC VR): native immersive-vr session
 * — iOS/Android: gyroscope + optional Cardboard split-screen
 * — Unsupported: informative disabled state
 */
export default function VRButton({ xrStore, onGyroMode }) {
  const [webxrSupported, setWebxrSupported] = useState(null);
  const [inVR, setInVR] = useState(false);
  const [gyroAvailable, setGyroAvailable] = useState(false);
  const [showCardboard, setShowCardboard] = useState(false);

  useEffect(() => {
    // Check WebXR
    if (navigator.xr) {
      navigator.xr.isSessionSupported('immersive-vr')
        .then(setWebxrSupported)
        .catch(() => setWebxrSupported(false));
    } else {
      setWebxrSupported(false);
    }

    // Check gyroscope
    if (window.DeviceOrientationEvent) {
      setGyroAvailable(true);
    }
  }, []);

  /** --- WebXR path (Quest, PC VR) --- */
  const enterWebXR = async () => {
    if (inVR) {
      setInVR(false);
      onGyroMode?.(false);
      return;
    }
    try {
      const session = await navigator.xr.requestSession('immersive-vr', {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'layers'],
      });
      xrStore?.setSession?.(session);
      setInVR(true);
      session.addEventListener('end', () => {
        setInVR(false);
        onGyroMode?.(false);
      });
    } catch (err) {
      console.error('[VRButton] WebXR failed:', err);
      // Fallback to gyro if available
      if (gyroAvailable) enterGyroMode();
    }
  };

  /** --- iOS/Mobile Gyroscope path --- */
  const enterGyroMode = async () => {
    // iOS 13+ requires explicit permission
    if (typeof DeviceOrientationEvent?.requestPermission === 'function') {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== 'granted') {
          alert('Gyroscope permission denied. Please allow motion access in Settings > Safari > Motion & Orientation Access.');
          return;
        }
      } catch (e) {
        console.warn('DeviceOrientation permission request failed:', e);
      }
    }
    setInVR(true);
    onGyroMode?.(true);

    // Try fullscreen
    try {
      await document.documentElement.requestFullscreen?.();
    } catch (_) {}
  };

  const exitGyroMode = () => {
    setInVR(false);
    setShowCardboard(false);
    onGyroMode?.(false);
    document.exitFullscreen?.().catch(() => {});
  };

  // ---- Render ----

  if (showCardboard) return <CardboardOverlay onExit={exitGyroMode} />;

  // WebXR supported (Desktop with headset, Quest, etc.)
  if (webxrSupported) {
    return (
      <button
        onClick={enterWebXR}
        style={{ ...pill, ...(inVR ? GREEN : PURPLE) }}
        title={inVR ? 'Exit VR' : 'Enter VR (WebXR)'}
      >
        <span style={{ fontSize: 18 }}>{inVR ? '⏹' : '🥽'}</span>
        {inVR ? 'Exit VR' : 'Enter VR'}
      </button>
    );
  }

  // Mobile/iOS — gyroscope fallback
  if (isMobile() && gyroAvailable) {
    if (inVR) {
      return (
        <div style={{ position: 'fixed', top: 16, right: 16, zIndex: 200, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
          <button onClick={exitGyroMode} style={{ ...pill, ...GREEN, position: 'relative', top: 'auto', right: 'auto' }}>
            ⏹ Exit Gyro VR
          </button>
          <button onClick={() => setShowCardboard(true)} style={{ ...pill, ...ORANGE, position: 'relative', top: 'auto', right: 'auto', fontSize: 12 }}>
            📦 Cardboard Split
          </button>
        </div>
      );
    }
    return (
      <button
        onClick={enterGyroMode}
        style={{ ...pill, ...ORANGE }}
        title="Gyroscope VR — move phone to look around"
      >
        <span style={{ fontSize: 18 }}>📱</span> Gyro VR
      </button>
    );
  }

  // Unsupported
  if (webxrSupported === false && !isMobile()) {
    return (
      <button
        disabled
        title="WebXR not supported. Connect a VR headset or open on a mobile device."
        style={{ ...pill, ...GRAY }}
      >
        <span style={{ fontSize: 18 }}>🥽</span> VR Not Supported
      </button>
    );
  }

  // Still loading
  return null;
}
