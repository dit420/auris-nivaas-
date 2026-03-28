import './Participants.css';

/**
 * Left sidebar showing all participants in the room.
 */
export default function Participants({ isOpen, onClose, peers, localUsername, localSeat, raisedHands = {} }) {
  if (!isOpen) return null;

  const peerEntries = Object.entries(peers);

  return (
    <div className={`participants-panel ${isOpen ? 'participants-panel--open' : ''}`}>
      <div className="participants-header">
        <span className="participants-title">👥 Participants ({peerEntries.length + 1})</span>
        <button className="participants-close" onClick={onClose}>✕</button>
      </div>

      <div className="participants-list">
        {/* Local user */}
        <div className="participant-item participant-item--me">
          <div className="participant-avatar-dot" />
          <div className="participant-info">
            <span className="participant-name">{localUsername || 'You'} (You)</span>
            <span className="participant-seat">
              {localSeat === 0 ? '🎤 Speaker' : `💺 Seat ${localSeat}`}
            </span>
          </div>
          {raisedHands['local'] && <span className="participant-hand">✋</span>}
        </div>

        {/* Remote users */}
        {peerEntries.map(([socketId, data]) => (
          <div key={socketId} className="participant-item">
            <div className="participant-avatar-dot" />
            <div className="participant-info">
              <span className="participant-name">{data.username || `User ${socketId.slice(0, 4)}`}</span>
              <span className="participant-seat">
                {data.seat === 0 ? '🎤 Speaker' : `💺 Seat ${data.seat}`}
              </span>
            </div>
            {raisedHands[socketId] && <span className="participant-hand">✋</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
