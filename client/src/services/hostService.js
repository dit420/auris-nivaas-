import { ref, push, onChildAdded, remove, onDisconnect } from 'firebase/database';
import { database } from '../firebase';

/**
 * Send a host command (mute-all, spotlight, etc.) to a room.
 */
export function sendHostCommand(roomId, command) {
  const cmdRef = ref(database, `rooms/${roomId}/commands`);
  return push(cmdRef, {
    ...command,
    timestamp: Date.now(),
  });
}

/**
 * Listen for host commands. Returns unsubscribe.
 */
export function onHostCommands(roomId, callback) {
  const cmdRef = ref(database, `rooms/${roomId}/commands`);
  let initial = true;

  const unsub = onChildAdded(cmdRef, (snap) => {
    if (!initial) {
      callback(snap.val());
      // Clean up after processing
      remove(snap.ref);
    }
  });

  Promise.resolve().then(() => {
    initial = false;
  });

  return unsub;
}
