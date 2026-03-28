import {
  ref,
  set,
  push,
  remove,
  onChildAdded,
  onDisconnect,
} from 'firebase/database';
import { database } from '../firebase';

/**
 * Send a WebRTC signal (offer / answer / ICE candidate) to a specific peer.
 * Writes to /rooms/{roomId}/signaling/{toId}/{fromId}/{pushId}
 */
export function sendSignal(roomId, fromId, toId, signal) {
  const sigRef = ref(database, `rooms/${roomId}/signaling/${toId}/${fromId}`);
  return push(sigRef, signal);
}

/**
 * Listen for incoming signals addressed to `myId`.
 * Callback receives (fromId, signalData).
 * Returns an unsubscribe function.
 */
export function onIncomingSignals(roomId, myId, callback) {
  const mySignalsRef = ref(database, `rooms/${roomId}/signaling/${myId}`);

  // Listen for each sender's sub-path
  const unsub = onChildAdded(mySignalsRef, (senderSnap) => {
    const fromId = senderSnap.key;

    // Listen for individual signal entries inside this sender path
    const senderRef = ref(database, `rooms/${roomId}/signaling/${myId}/${fromId}`);
    onChildAdded(senderRef, (sigSnap) => {
      callback(fromId, sigSnap.val());
      // Clean up after reading
      remove(sigSnap.ref);
    });
  });

  return unsub;
}

/**
 * Clean up all signaling data for a user when they disconnect.
 */
export function setupSignalingCleanup(roomId, userId) {
  const mySignalsRef = ref(database, `rooms/${roomId}/signaling/${userId}`);
  onDisconnect(mySignalsRef).remove();
}
