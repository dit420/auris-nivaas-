import { useState, useEffect } from 'react';

// Global singleton to prevent Windows hardware-lock race conditions
// when navigating between React components (e.g. Lobby -> Room -> Lobby)
let globalStream = null;
let globalError = null;
let isRequesting = false;
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

async function requestGlobalMedia(retries = 3) {
  if (globalStream || isRequesting) return;
  isRequesting = true;
  try {
    const mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 640 },
        height: { ideal: 480 },
        facingMode: 'user',
      },
      audio: true,
    });
    globalStream = mediaStream;
    globalError = null;
  } catch (err) {
    if (err.name === 'NotReadableError' && retries > 0) {
      console.warn(`[useCams] Camera locked (NotReadableError). Retrying in 500ms... (${retries} attempts left)`);
      isRequesting = false; // release lock to allow retry
      setTimeout(() => requestGlobalMedia(retries - 1), 500);
      return;
    }
    console.error('[useCams] Error accessing media:', err);
    globalError = err;
    globalStream = null;
  } finally {
    isRequesting = false;
    notify();
  }
}

/**
 * Hook to manage getUserMedia camera + microphone stream globally.
 * Returns { stream, error }. Camera persists between component remounts 
 * to prevent "NotReadableError" hardware locks on Windows.
 */
export function useCams() {
  const [stream, setStream] = useState(globalStream);
  const [error, setError] = useState(globalError);

  useEffect(() => {
    // Register listener for async updates
    const listener = () => {
      setStream(globalStream);
      setError(globalError);
    };
    listeners.add(listener);

    // Initial request trigger
    if (!globalStream && !globalError && !isRequesting) {
      requestGlobalMedia();
    }

    return () => {
      listeners.delete(listener);
      // 🔥 We DO NOT stop the hardware tracks here! 
      // Letting them persist avoids crashing Windows camera drivers on remount!
    };
  }, []);

  return { stream, error };
}
