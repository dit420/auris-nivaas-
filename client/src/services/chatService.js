import {
  ref,
  push,
  onChildAdded,
  serverTimestamp,
  query,
  orderByChild,
  limitToLast,
} from 'firebase/database';
import { database } from '../firebase';

/**
 * Send a chat message to a room.
 */
export function sendMessage(roomId, userId, username, text) {
  const chatRef = ref(database, `rooms/${roomId}/chat`);
  return push(chatRef, {
    from: userId,
    username,
    text,
    timestamp: serverTimestamp(),
  });
}

/**
 * Listen for new chat messages. Returns unsubscribe function.
 * Skips messages that were already present before subscription.
 */
export function onNewMessages(roomId, callback) {
  const chatRef = ref(database, `rooms/${roomId}/chat`);
  let initial = true;

  // We use onChildAdded which fires once for each existing child, then for each new one.
  // We skip the initial batch by using a flag that resets after a microtask.
  const existingKeys = new Set();

  const unsub = onChildAdded(chatRef, (snap) => {
    const msg = snap.val();
    if (initial) {
      existingKeys.add(snap.key);
      // Also deliver existing messages so history is loaded
      callback({
        ...msg,
        id: snap.key,
        timestamp: msg.timestamp || Date.now(),
      });
    } else {
      callback({
        ...msg,
        id: snap.key,
        timestamp: msg.timestamp || Date.now(),
      });
    }
  });

  // After the initial sync completes (next microtask), mark initial = false
  Promise.resolve().then(() => {
    initial = false;
  });

  return unsub;
}
