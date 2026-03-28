const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const {
  createRoom,
  joinRoom,
  leaveRoom,
  roomExists,
  getRoomHost,
  toggleRaisedHand,
} = require('./roomManager');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: ['http://localhost:5173', 'http://127.0.0.1:5173'],
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ── Socket.io Events ──────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[Socket] Connected: ${socket.id}`);

  // ── Create Room ──────────────────────────────────────────────────
  socket.on('create-room', (callback) => {
    const code = createRoom();
    callback({ code });
  });

  // ── Check if Room Exists ─────────────────────────────────────────
  socket.on('check-room', (roomId, callback) => {
    callback({ exists: roomExists(roomId) });
  });

  // ── Join Room ────────────────────────────────────────────────────
  socket.on('join-room', ({ roomId, username }, callback) => {
    try {
      const { seat, existingUsers, isHost } = joinRoom(roomId, socket.id, username || 'Guest');

      // Join the Socket.io room for scoped broadcasting
      socket.join(roomId);
      socket.data.roomId = roomId;
      socket.data.username = username || 'Guest';

      // Tell the joiner their seat + who's already here
      callback({ success: true, seat, existingUsers, isHost });

      // Notify everyone else in the room
      socket.to(roomId).emit('user-joined', {
        socketId: socket.id,
        seat,
        username: username || 'Guest',
      });
    } catch (err) {
      callback({ success: false, error: err.message });
    }
  });

  // ── WebRTC Signaling ─────────────────────────────────────────────
  socket.on('signal', ({ to, signal }) => {
    io.to(to).emit('signal', {
      from: socket.id,
      signal,
    });
  });

  // ── Chat Message ─────────────────────────────────────────────────
  socket.on('chat:message', ({ text }) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    const msg = {
      from: socket.id,
      username: socket.data.username || 'Guest',
      text,
      timestamp: Date.now(),
    };

    // Broadcast to everyone in the room (including sender)
    io.in(roomId).emit('chat:message', msg);
  });

  // ── Raise Hand ───────────────────────────────────────────────────
  socket.on('user:raise-hand', () => {
    const result = toggleRaisedHand(socket.id);
    if (result) {
      io.in(result.roomId).emit('user:raise-hand', {
        socketId: socket.id,
        raisedHand: result.raisedHand,
      });
    }
  });

  // ── Host: Mute All ──────────────────────────────────────────────
  socket.on('host:mute-all', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    // Only the host can mute all
    if (getRoomHost(roomId) !== socket.id) return;

    socket.to(roomId).emit('host:mute-all', {
      from: socket.id,
    });
    console.log(`[Host] ${socket.data.username} muted all in room ${roomId}`);
  });

  // ── Host: Spotlight ─────────────────────────────────────────────
  socket.on('host:spotlight', ({ targetSocketId }) => {
    const roomId = socket.data.roomId;
    if (!roomId) return;

    // Only the host can spotlight
    if (getRoomHost(roomId) !== socket.id) return;

    io.in(roomId).emit('host:spotlight', {
      socketId: targetSocketId,
    });
    console.log(`[Host] Spotlighted user ${targetSocketId} in room ${roomId}`);
  });

  // ── Disconnect ───────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`[Socket] Disconnected: ${socket.id}`);
    const result = leaveRoom(socket.id);
    if (result) {
      io.to(result.roomId).emit('user-left', {
        socketId: socket.id,
        seat: result.seat,
      });

      // If host changed, notify the room
      if (result.newHost) {
        io.to(result.roomId).emit('host:changed', {
          newHostId: result.newHost,
        });
      }
    }
  });
});

// ── Start Server ───────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`\n🚀 VR Auditorium server running on http://localhost:${PORT}\n`);
});
