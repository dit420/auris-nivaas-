import { useState } from 'react';
import { toggleRaisedHand } from '../services/roomService';
import './MediaControls.css';

/**
 * Bottom-center floating bar: mic, camera, raise hand, chat, participants, leave.
 */
export default function MediaControls({
  localStream,
  onToggleChat,
  onToggleParticipants,
  onLeave,
  onEnterVR,
  chatOpen,
  participantsOpen,
  roomId,
  userId,
}) {
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [handRaised, setHandRaised] = useState(false);

  const toggleMic = () => {
    if (localStream) {
      const track = localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        setMicOn(track.enabled);
      }
    }
  };

  const toggleCam = () => {
    if (localStream) {
      const track = localStream.getVideoTracks()[0];
      if (track) {
        track.enabled = !track.enabled;
        setCamOn(track.enabled);
      }
    }
  };

  const toggleHand = async () => {
    if (roomId && userId) {
      const newState = await toggleRaisedHand(roomId, userId);
      setHandRaised(newState);
    }
  };

  return (
    <div className="media-controls">
      <button
        className={`mc-btn ${!micOn ? 'mc-btn--off' : ''}`}
        onClick={toggleMic}
        title={micOn ? 'Mute mic' : 'Unmute mic'}
        id="btn-toggle-mic"
      >
        {micOn ? '🎙️' : '🔇'}
      </button>

      <button
        className={`mc-btn ${!camOn ? 'mc-btn--off' : ''}`}
        onClick={toggleCam}
        title={camOn ? 'Turn off camera' : 'Turn on camera'}
        id="btn-toggle-cam"
      >
        {camOn ? '📹' : '📷'}
      </button>

      <button
        className={`mc-btn ${handRaised ? 'mc-btn--active' : ''}`}
        onClick={toggleHand}
        title={handRaised ? 'Lower hand' : 'Raise hand'}
        id="btn-raise-hand"
      >
        ✋
      </button>

      <div className="mc-divider" />

      <button
        className={`mc-btn mc-btn--util ${chatOpen ? 'mc-btn--active' : ''}`}
        onClick={onToggleChat}
        title="Chat"
        id="btn-toggle-chat"
      >
        💬
      </button>

      <button
        className={`mc-btn mc-btn--util ${participantsOpen ? 'mc-btn--active' : ''}`}
        onClick={onToggleParticipants}
        title="Participants"
        id="btn-toggle-participants"
      >
        👥
      </button>

      <button
        className="mc-btn mc-btn--vr"
        onClick={onEnterVR}
        title="Enter VR"
        id="btn-enter-vr"
      >
        🥽
      </button>

      <div className="mc-divider" />

      <button
        className="mc-btn mc-btn--leave"
        onClick={onLeave}
        title="Leave room"
        id="btn-leave-room"
      >
        ✕
      </button>
    </div>
  );
}
