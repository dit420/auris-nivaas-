import {
  ref,
  set,
  push,
  get,
  remove,
  onValue,
  onChildAdded,
  onChildRemoved,
  onDisconnect,
  serverTimestamp,
} from 'firebase/database';
import { database } from '../firebase';

const MAX_SEATS = 20;

/**
 * Generate a 6-character uppercase room code.
 */
function generateRoomCode() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

/**
 * Generate a unique user ID for this browser tab.
 */
export function generateUserId() {
  return 'u_' + Math.random().toString(36).substring(2, 10) + Date.now().toString(36);
}

/**
 * Create a new room and return its code.
 */
export async function createRoom() {
  const code = generateRoomCode();
  const roomRef = ref(database, `rooms/${code}`);
  await set(roomRef, {
    createdAt: serverTimestamp(),
    host: null,
  });
  return code;
}

/**
 * Check if a room exists.
 */
export async function checkRoom(roomId) {
  const roomRef = ref(database, `rooms/${roomId}`);
  const snap = await get(roomRef);
  return snap.exists();
}

/**
 * Join a room. Sets up the user entry and onDisconnect cleanup.
 * Returns { seat, existingUsers, isHost }.
 */
export async function joinRoom(roomId, userId, username = 'Guest', requestedSeat = null) {
  const roomRef = ref(database, `rooms/${roomId}`);
  const roomSnap = await get(roomRef);

  if (!roomSnap.exists()) {
    throw new Error('Room not found');
  }

  const roomData = roomSnap.val();
  const existingUsers = roomData.users || {};

  // Find occupied seats
  const occupiedSeats = new Set(Object.values(existingUsers).map((u) => u.seat));

  // Find the assigned seat
  let seat = -1;
  
  // Host gets seat 0 if available and they are the host, or requested seat.
  const isHost = !roomData.host || Object.keys(existingUsers).length === 0;

  if (requestedSeat !== null && !occupiedSeats.has(requestedSeat)) {
    seat = requestedSeat;
  } else if (isHost && !occupiedSeats.has(0)) {
    seat = 0; // Host defaults to speaker podium
  } else {
    for (let i = 1; i < MAX_SEATS; i++) {
      if (!occupiedSeats.has(i)) {
        seat = i;
        break;
      }
    }
  }

  if (seat === -1) {
    throw new Error('Room is full');
  }

  // isHost already checked above

  // Write user entry
  const userRef = ref(database, `rooms/${roomId}/users/${userId}`);
  await set(userRef, {
    seat,
    username,
    raisedHand: false,
    joinedAt: serverTimestamp(),
  });

  // Set up automatic cleanup on disconnect
  onDisconnect(userRef).remove();

  // If we're the host, update host field
  if (isHost) {
    await set(ref(database, `rooms/${roomId}/host`), userId);
    onDisconnect(ref(database, `rooms/${roomId}/host`)).remove();
  }

  return { seat, existingUsers, isHost };
}

/**
 * Leave a room — explicit cleanup.
 */
export async function leaveRoom(roomId, userId) {
  const userRef = ref(database, `rooms/${roomId}/users/${userId}`);
  await remove(userRef);

  // Check if room is now empty → delete it
  const usersRef = ref(database, `rooms/${roomId}/users`);
  const snap = await get(usersRef);
  if (!snap.exists() || Object.keys(snap.val() || {}).length === 0) {
    await remove(ref(database, `rooms/${roomId}`));
    return;
  }

  // If we were host, reassign
  const hostSnap = await get(ref(database, `rooms/${roomId}/host`));
  if (!hostSnap.exists() || hostSnap.val() === userId) {
    const remaining = snap.val();
    const nextHost = Object.keys(remaining)[0];
    await set(ref(database, `rooms/${roomId}/host`), nextHost);
  }
}

/**
 * Listen for user changes in a room. Returns an unsubscribe function.
 */
export function onRoomUsersChanged(roomId, callback) {
  const usersRef = ref(database, `rooms/${roomId}/users`);
  return onValue(usersRef, (snap) => {
    callback(snap.val() || {});
  });
}

/**
 * Listen for when a specific user is added — returns unsubscribe.
 */
export function onUserJoined(roomId, callback) {
  const usersRef = ref(database, `rooms/${roomId}/users`);
  return onChildAdded(usersRef, (snap) => {
    callback(snap.key, snap.val());
  });
}

/**
 * Listen for when a user is removed — returns unsubscribe.
 */
export function onUserLeft(roomId, callback) {
  const usersRef = ref(database, `rooms/${roomId}/users`);
  return onChildRemoved(usersRef, (snap) => {
    callback(snap.key, snap.val());
  });
}

/**
 * Listen for host changes. Returns unsubscribe.
 */
export function onHostChanged(roomId, callback) {
  const hostRef = ref(database, `rooms/${roomId}/host`);
  return onValue(hostRef, (snap) => {
    callback(snap.val());
  });
}

/**
 * Toggle raised hand for a user.
 */
export async function toggleRaisedHand(roomId, userId) {
  const handRef = ref(database, `rooms/${roomId}/users/${userId}/raisedHand`);
  const snap = await get(handRef);
  const current = snap.val();
  await set(handRef, !current);
  return !current;
}

/**
 * Listen for all ongoing rooms.
 */
export function onAllRoomsChanged(callback) {
  const roomsRef = ref(database, 'rooms');
  return onValue(roomsRef, (snap) => {
    callback(snap.val() || {});
  });
}

/**
 * Sets the central YouTube video link for the room.
 */
export async function setRoomVideo(roomId, videoUrl) {
  const refDb = ref(database, `rooms/${roomId}/youtubeVideo`);
  if (!videoUrl) {
    await remove(refDb);
  } else {
    await set(refDb, videoUrl);
  }
}

/**
 * Listens for the central YouTube video link for the room.
 */
export function onRoomVideoChanged(roomId, callback) {
  const refDb = ref(database, `rooms/${roomId}/youtubeVideo`);
  return onValue(refDb, (snapshot) => {
    callback(snapshot.val());
  });
}

/**
 * Sets the spotlighted user for the room.
 */
export async function setRoomSpotlight(roomId, userId) {
  const refDb = ref(database, `rooms/${roomId}/spotlightUserId`);
  if (!userId) {
    await remove(refDb);
  } else {
    await set(refDb, userId);
  }
}

/**
 * Listens for the spotlighted user for the room.
 */
export function onRoomSpotlightChanged(roomId, callback) {
  const refDb = ref(database, `rooms/${roomId}/spotlightUserId`);
  return onValue(refDb, (snapshot) => {
    callback(snapshot.val());
  });
}
