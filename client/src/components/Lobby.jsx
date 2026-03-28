import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createRoom, checkRoom, onAllRoomsChanged } from '../services/roomService';
import { database } from '../firebase';
import { ref, onValue } from 'firebase/database';
import './Lobby.css';

export default function Lobby() {
  const navigate = useNavigate();
  const [roomCode, setRoomCode] = useState('');
  const [username, setUsername] = useState(() => localStorage.getItem('vr-username') || '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState(false);
  const [ongoingRooms, setOngoingRooms] = useState([]);

  // Check Firebase connectivity & load rooms
  useEffect(() => {
    const connRef = ref(database, '.info/connected');
    const unsubConn = onValue(connRef, (snap) => {
      setConnected(!!snap.val());
    });

    const unsubRooms = onAllRoomsChanged((roomsObj) => {
      const roomsList = Object.entries(roomsObj).map(([id, data]) => ({
        id,
        userCount: data.users ? Object.keys(data.users).length : 0,
        createdAt: data.createdAt,
      }));
      setOngoingRooms(roomsList);
    });

    return () => {
      unsubConn();
      unsubRooms();
    };
  }, []);

  const saveUsername = (name) => {
    setUsername(name);
    localStorage.setItem('vr-username', name);
  };

  const getName = () => username.trim() || 'Guest';

  const handleCreate = async () => {
    setLoading(true);
    setError('');
    try {
      const code = await createRoom();
      navigate(`/room/${code}`, { state: { username: getName() } });
    } catch (err) {
      console.error(err);
      setError('Failed to create room. Try again.');
      setLoading(false);
    }
  };

  const handleJoin = async (codeToJoin) => {
    const code = (codeToJoin || roomCode).trim().toUpperCase();
    if (!code) {
      setError('Please enter a room code (e.g. TE9WXQ)');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const exists = await checkRoom(code);
      if (exists) {
        navigate(`/room/${code}`, { state: { username: getName() } });
      } else {
        setError('Room not found. Check your code and try again.');
        setLoading(false);
      }
    } catch (err) {
      console.error(err);
      setError('Connection error. Try again.');
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleJoin();
  };

  return (
    <div className="lobby-container">
      <div className="lobby-bg">
        <div className="lobby-orb lobby-orb--1" />
        <div className="lobby-orb lobby-orb--2" />
        <div className="lobby-orb lobby-orb--3" />
      </div>

      <div className="lobby-card-wrapper">
        {/* Left Side: Create / Join */}
        <div className="lobby-card">
          <span className="lobby-icon">🎭</span>
          <h1 className="lobby-title">VR Auditorium</h1>
          <p className="lobby-subtitle">
            Immersive meetings in a 3D auditorium.
          </p>

          <input
            className="lobby-input lobby-input--username"
            type="text"
            placeholder="Your Display Name"
            maxLength={20}
            value={username}
            onChange={(e) => saveUsername(e.target.value)}
          />

          <button
            className="lobby-btn lobby-btn--create"
            onClick={handleCreate}
            disabled={loading}
          >
            ✨ Start a New Event
          </button>

          <div className="lobby-divider">
            <span>or join with code</span>
          </div>

          <input
            className="lobby-input"
            type="text"
            placeholder="Room Code (e.g. X8J2P)"
            maxLength={6}
            value={roomCode}
            onChange={(e) => {
              setRoomCode(e.target.value);
              setError('');
            }}
            onKeyDown={handleKeyDown}
            disabled={loading}
          />

          <button
            className="lobby-btn lobby-btn--join"
            onClick={() => handleJoin()}
            disabled={loading || !roomCode.trim()}
          >
            🚀 Join Event
          </button>

          {error && <p className="lobby-error">{error}</p>}
          
          <div className="lobby-status">
            <span className="lobby-status-dot" style={{ background: connected ? 'var(--accent-cyan)' : '#ff6b6b' }} />
            <span>{connected ? 'Connected to Network' : 'Connecting...'}</span>
          </div>
        </div>

        {/* Right Side: Ongoing Events */}
        <div className="lobby-sidebar">
          <h2 className="lobby-sidebar-title">📡 Ongoing Events ({ongoingRooms.length})</h2>
          <div className="lobby-events-list">
            {ongoingRooms.length === 0 ? (
              <p className="lobby-events-empty">No active events currently. Start one!</p>
            ) : (
              ongoingRooms.map((room) => (
                <div key={room.id} className="lobby-event-item">
                  <div className="lobby-event-info">
                    <strong>Event: {room.id}</strong>
                    <span>👥 {room.userCount} / 20 participants</span>
                  </div>
                  <button 
                    className="lobby-event-join-btn"
                    onClick={() => handleJoin(room.id)}
                    disabled={loading || room.userCount >= 20}
                  >
                    Join
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
