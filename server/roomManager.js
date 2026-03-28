const { v4: uuidv4 } = require('uuid');

// In-memory room store
const rooms = {};

// Max seats per room
const MAX_SEATS = 20;

/**
 * Generate a 6-character uppercase room code (e.g. "XJ9B2L")
 */
function generateRoomCode() {
  return uuidv4().replace(/-/g, '').substring(0, 6).toUpperCase();
}

/**
 * Create a new room and return its code
 */
function createRoom() {
  const code = generateRoomCode();
  rooms[code] = {
    host: null,
    users: {},
    availableSeats: Array.from({ length: MAX_SEATS }, (_, i) => i),
  };
  console.log(`[RoomManager] Room created: ${code}`);
  return code;
}

/**
 * Join a room. Returns { seat, existingUsers, isHost } or throws.
 */
function joinRoom(roomId, socketId, username = 'Guest') {
  const room = rooms[roomId];
  if (!room) {
    throw new Error('Room not found');
  }
  if (room.availableSeats.length === 0) {
    throw new Error('Room is full');
  }

  const seat = room.availableSeats.shift();
  const isHost = room.host === null;

  room.users[socketId] = { seat, peerId: socketId, username, raisedHand: false };

  // First joiner becomes host
  if (isHost) {
    room.host = socketId;
  }

  // Gather existing users (everyone except the new joiner)
  const existingUsers = {};
  for (const [sid, data] of Object.entries(room.users)) {
    if (sid !== socketId) {
      existingUsers[sid] = data;
    }
  }

  console.log(`[RoomManager] ${username} (${socketId}) joined room ${roomId} at seat ${seat}${isHost ? ' [HOST]' : ''}`);
  return { seat, existingUsers, isHost };
}

/**
 * Remove a user from their room. Returns the roomId they were in, or null.
 */
function leaveRoom(socketId) {
  for (const [roomId, room] of Object.entries(rooms)) {
    if (room.users[socketId]) {
      const { seat, username } = room.users[socketId];
      delete room.users[socketId];

      // Return seat to available pool (sorted so lower seats fill first)
      room.availableSeats.push(seat);
      room.availableSeats.sort((a, b) => a - b);

      console.log(`[RoomManager] ${username} (${socketId}) left room ${roomId}, freed seat ${seat}`);

      // Clean up empty rooms
      if (Object.keys(room.users).length === 0) {
        delete rooms[roomId];
        console.log(`[RoomManager] Room ${roomId} deleted (empty)`);
        return { roomId, seat };
      }

      // If the host left, reassign to the next user
      if (room.host === socketId) {
        const nextHostId = Object.keys(room.users)[0];
        room.host = nextHostId;
        console.log(`[RoomManager] New host for ${roomId}: ${room.users[nextHostId].username} (${nextHostId})`);
      }

      return { roomId, seat, newHost: room.host === socketId ? null : room.host };
    }
  }
  return null;
}

/**
 * Check if a room exists
 */
function roomExists(roomId) {
  return !!rooms[roomId];
}

/**
 * Get the full state of a room
 */
function getRoomState(roomId) {
  return rooms[roomId] || null;
}

/**
 * Get all users in a room as { socketId: { seat, username, raisedHand } }
 */
function getRoomUsers(roomId) {
  const room = rooms[roomId];
  if (!room) return {};
  return room.users;
}

/**
 * Get the host socket ID for a room
 */
function getRoomHost(roomId) {
  const room = rooms[roomId];
  return room ? room.host : null;
}

/**
 * Toggle raised hand for a user
 */
function toggleRaisedHand(socketId) {
  for (const [roomId, room] of Object.entries(rooms)) {
    if (room.users[socketId]) {
      room.users[socketId].raisedHand = !room.users[socketId].raisedHand;
      return { roomId, raisedHand: room.users[socketId].raisedHand };
    }
  }
  return null;
}

module.exports = {
  createRoom,
  joinRoom,
  leaveRoom,
  roomExists,
  getRoomState,
  getRoomUsers,
  getRoomHost,
  toggleRaisedHand,
};
