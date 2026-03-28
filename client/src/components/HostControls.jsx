import { useState } from 'react';
import { sendHostCommand } from '../services/hostService';
import './HostControls.css';

/**
 * Host-only controls: mute all, spotlight a user.
 */
export default function HostControls({ isHost, peers, roomId, userId, spotlightUserId }) {
  const [isOpen, setIsOpen] = useState(true);

  if (!isHost) return null;

  const handleMuteAll = () => {
    sendHostCommand(roomId, { type: 'mute-all', from: userId });
  };

  const handleSpotlight = (targetUserId) => {
    import('../services/roomService').then(m => {
      if (spotlightUserId === targetUserId) {
        m.setRoomSpotlight(roomId, null); // Clear if already active
      } else {
        m.setRoomSpotlight(roomId, targetUserId);
      }
    });
  };

  const peerEntries = Object.entries(peers);

  return (
    <div className="host-controls">
      <div 
        className="host-badge" 
        onClick={() => setIsOpen(!isOpen)}
        style={{ cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        title="Toggle Host Controls"
      >
        <span>👑 Host Controls</span>
        <span style={{ fontSize: '10px', opacity: 0.8 }}>{isOpen ? '▼' : '▶'}</span>
      </div>
      
      {isOpen && (
        <div className="host-actions">
          <button className="host-btn" onClick={handleMuteAll} id="btn-mute-all">
            🔇 Mute All
          </button>

          <div className="host-yt-group" style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <input 
              type="text" 
              id="yt-input"
              placeholder="Paste YouTube Link here..." 
              style={{ flex: 1, padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(194, 155, 97, 0.4)', background: 'rgba(0,0,0,0.3)', color: '#fff' }}
            />
            <button 
              className="host-btn" 
              onClick={() => {
                const val = document.getElementById('yt-input').value;
                import('../services/roomService').then(m => m.setRoomVideo(roomId, val));
                document.getElementById('yt-input').value = '';
              }}
            >
              📺 Set Video
            </button>
            <button 
              className="host-btn" 
              style={{ background: 'rgba(200, 50, 50, 0.4)' }}
              onClick={() => {
                import('../services/roomService').then(m => m.setRoomVideo(roomId, null));
                document.getElementById('yt-input').value = '';
              }}
            >
              ❌ Stop
            </button>
          </div>

          {peerEntries.length > 0 && (
            <div className="host-spotlight-group" style={{ marginTop: '12px' }}>
              <span className="host-spotlight-label">Spotlight:</span>
              {peerEntries.map(([uid, data]) => (
                <button
                  key={uid}
                  className="host-spotlight-btn"
                  style={spotlightUserId === uid ? { background: 'rgba(0, 229, 255, 0.3)', borderColor: '#00e5ff', color: '#fff', boxShadow: '0 0 10px rgba(0, 229, 255, 0.5)' } : {}}
                  onClick={() => handleSpotlight(uid)}
                  title={spotlightUserId === uid ? `Clear Spotlight` : `Spotlight ${data.username || 'User'}`}
                >
                  🔦 {data.username || `Seat ${data.seat}`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
