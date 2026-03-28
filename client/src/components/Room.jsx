import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { XR, createXRStore } from '@react-three/xr';
import SimplePeer from 'simple-peer';
import { useCams } from '../hooks/useCams';
import {
  generateUserId,
  joinRoom,
  leaveRoom,
  onRoomUsersChanged,
  onHostChanged,
  toggleRaisedHand,
  onRoomVideoChanged,
  onRoomSpotlightChanged,
} from '../services/roomService';
import { sendSignal, onIncomingSignals, setupSignalingCleanup } from '../services/signalingService';
import { onHostCommands } from '../services/hostService';
import Experience from './Experience';
import { getSeatPosition } from './Avatar';
import ChatPanel from './ChatPanel';
import MediaControls from './MediaControls';
import HostControls from './HostControls';
import Participants from './Participants';
import VRButton from './VRButton';
import LiveTranslator from './LiveTranslator';
import './Room.css';

const xrStore = createXRStore();

export default function Room() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const username = location.state?.username || localStorage.getItem('vr-username') || 'Guest';
  const { stream: localStream, error: mediaError } = useCams();

  // Stable user ID for this session
  const userIdRef = useRef(generateUserId());
  const userId = userIdRef.current;

  const [localSeat, setLocalSeat] = useState(null);
  const [peers, setPeers] = useState({}); // { odId: { seat, stream, peer, username } }
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState('');
  const [isHost, setIsHost] = useState(false);
  const [raisedHands, setRaisedHands] = useState({});
  const [allUsers, setAllUsers] = useState({}); // Full RTDB user map
  const [youtubeVideoId, setYoutubeVideoId] = useState(null);
  const [spotlightUserId, setSpotlightUserId] = useState(null);
  const [gyroMode, setGyroMode] = useState(false);

  // Seat Selector State
  const [showSeatSelector, setShowSeatSelector] = useState(true);
  const [preJoinOccupied, setPreJoinOccupied] = useState(new Set());
  const [selectedSeat, setSelectedSeat] = useState(null);

  // Listen to occupied seats pre-join
  useEffect(() => {
    if (!roomId || !showSeatSelector) return;
    const unsub = onRoomUsersChanged(roomId, (users) => {
      const occ = new Set();
      Object.values(users).forEach(u => occ.add(u.seat));
      setPreJoinOccupied(occ);
    });
    return unsub;
  }, [roomId, showSeatSelector]);

  useEffect(() => {
    if (!roomId) return;
    const unsub = onRoomVideoChanged(roomId, (url) => {
      if (!url) {
        setYoutubeVideoId(null);
        return;
      }
      const match = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([^&?]+)/);
      setYoutubeVideoId(match ? match[1] : null);
    });
    return unsub;
  }, [roomId]);

  useEffect(() => {
    if (!roomId) return;
    const unsub = onRoomSpotlightChanged(roomId, (uid) => {
      setSpotlightUserId(uid || null);
    });
    return unsub;
  }, [roomId]);

  // Panel toggles
  const [chatOpen, setChatOpen] = useState(false);
  const [participantsOpen, setParticipantsOpen] = useState(false);

  const peersRef = useRef({});
  const allUsersRef = useRef({});
  const localStreamRef = useRef(null);

  useEffect(() => {
    localStreamRef.current = localStream;
  }, [localStream]);

  // Spatial audio context
  const audioCtxRef = useRef(null);
  const listenerRef = useRef(null);
  const peerGainsRef = useRef({}); // { peerId: GainNode }

  // Track if we've already joined
  const joinedRef = useRef(false);

  // Create a peer connection
  const createPeer = useCallback(
    (targetUserId, initiator, targetSeat, targetUsername) => {
      // Don't create duplicate peers
      if (peersRef.current[targetUserId]) return peersRef.current[targetUserId];

      const peer = new SimplePeer({
        initiator,
        trickle: true,
        stream: localStreamRef.current || undefined,
        offerConstraints: {
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        },
        config: {
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' },
            { urls: 'turn:global.relay.metered.ca:80', username: 'bc322dc8f4bd32644ff3ba0a', credential: 'fH/0B+0pXG/Q/hB8' },
            { urls: 'turn:global.relay.metered.ca:443', username: 'bc322dc8f4bd32644ff3ba0a', credential: 'fH/0B+0pXG/Q/hB8' },
            { urls: 'turn:global.relay.metered.ca:443?transport=tcp', username: 'bc322dc8f4bd32644ff3ba0a', credential: 'fH/0B+0pXG/Q/hB8' }
          ],
        },
      });

      peer.on('signal', (signal) => {
        sendSignal(roomId, userId, targetUserId, signal);
      });

      peer.on('stream', (remoteStream) => {
        setupSpatialAudio(targetUserId, remoteStream, targetSeat);

        setPeers((prev) => ({
          ...prev,
          [targetUserId]: {
            ...prev[targetUserId],
            stream: remoteStream,
          },
        }));
      });

      peer.on('error', (err) => {
        console.error(`[Peer] Error with ${targetUserId}:`, err);
      });

      peer.on('close', () => {
        console.log(`[Peer] Connection closed with ${targetUserId}`);
      });

      // Store reference
      peersRef.current[targetUserId] = peer;
      setPeers((prev) => ({
        ...prev,
        [targetUserId]: {
          seat: targetSeat,
          stream: null,
          peer,
          username: targetUsername || 'Guest',
        },
      }));

      return peer;
    },
    [roomId, userId]
  );

  // Spatial audio setup
  const setupSpatialAudio = useCallback((targetId, remoteStream, seat) => {
    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
        listenerRef.current = audioCtxRef.current.listener;
      }

      const ctx = audioCtxRef.current;
      const source = ctx.createMediaStreamSource(remoteStream);
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1;
      panner.maxDistance = 50;
      panner.rolloffFactor = 1;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 0;
      panner.coneOuterGain = 0;

      const pos = getSeatPosition(seat);
      panner.positionX.setValueAtTime(pos[0], ctx.currentTime);
      panner.positionY.setValueAtTime(pos[1], ctx.currentTime);
      panner.positionZ.setValueAtTime(pos[2], ctx.currentTime);

      source.connect(panner);

      // Insert a GainNode so we can mute/unmute this peer programmatically
      const gainNode = ctx.createGain();
      gainNode.gain.value = 1;
      panner.connect(gainNode);
      gainNode.connect(ctx.destination);

      // Store gain by peer ID
      peerGainsRef.current[targetId] = gainNode;

      // Browsers suspend audio context if there was no interaction before it was created.
      // Resume it dynamically.
      if (ctx.state === 'suspended') {
        const resumeAudio = () => {
          ctx.resume().then(() => {
            document.removeEventListener('click', resumeAudio);
            document.removeEventListener('touchstart', resumeAudio);
          });
        };
        document.addEventListener('click', resumeAudio);
        document.addEventListener('touchstart', resumeAudio);
      }
    } catch (err) {
      console.error('[SpatialAudio] Setup failed:', err);
    }
  }, []);

  // Mute/unmute all peers (used by LiveTranslator)
  const muteAllPeers = useCallback(() => {
    Object.values(peerGainsRef.current).forEach(g => { g.gain.value = 0; });
  }, []);
  const unmuteAllPeers = useCallback(() => {
    Object.values(peerGainsRef.current).forEach(g => { g.gain.value = 1; });
  }, []);

  // Join room after seat is selected
  useEffect(() => {
    // Wait until user has selected a seat and dismissed the selector
    if (!roomId || joinedRef.current || showSeatSelector) return;
    if (selectedSeat === null) return;

    joinedRef.current = true;

    async function doJoin() {
      try {
        const { seat, existingUsers, isHost: host } = await joinRoom(roomId, userId, username, selectedSeat);
        setLocalSeat(seat);
        setJoined(true);
        setIsHost(host);

        // Set up signaling cleanup on disconnect
        setupSignalingCleanup(roomId, userId);

        // Create peer connections to all existing users (act as initiator)
        Object.entries(existingUsers).forEach(([uid, userData]) => {
          if (uid !== userId) {
            createPeer(uid, true, userData.seat, userData.username);
          }
        });
      } catch (err) {
        setError(err.message || 'Failed to join room');
      }
    }

    doJoin();

    return () => {
      Object.values(peersRef.current).forEach((peer) => peer.destroy());
      peersRef.current = {};
      if (audioCtxRef.current) {
        audioCtxRef.current.close();
      }
      leaveRoom(roomId, userId).catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, showSeatSelector, selectedSeat, userId, username]);

  // Listen for incoming WebRTC signals
  useEffect(() => {
    if (!joined || !roomId) return;

    const unsub = onIncomingSignals(roomId, userId, (fromId, signalData) => {
      let peer = peersRef.current[fromId];
      if (!peer) {
        // New peer — create as non-initiator
        const userData = allUsersRef.current[fromId] || {};
        peer = createPeer(fromId, false, userData.seat || 0, userData.username || 'Guest');
      }
      
      try {
        peer.signal(signalData);
      } catch (e) {
        console.error('[WebRTC] Signal error:', e);
      }
    });

    return unsub;
  }, [joined, roomId, userId, createPeer]);

  // Listen for user changes from Firebase RTDB
  useEffect(() => {
    if (!roomId) return;

    const unsub = onRoomUsersChanged(roomId, (users) => {
      setAllUsers(users);
      allUsersRef.current = users;

      // Build raised-hands map
      const hands = {};
      Object.entries(users).forEach(([uid, data]) => {
        if (data.raisedHand) hands[uid] = true;
      });
      setRaisedHands(hands);

      // Build peers map (all users except local)
      setPeers((prev) => {
        const updated = {};
        Object.entries(users).forEach(([uid, data]) => {
          if (uid === userId) return;
          updated[uid] = {
            seat: data.seat,
            stream: prev[uid]?.stream || null,
            peer: prev[uid]?.peer || null,
            username: data.username || 'Guest',
          };
        });

        // Destroy peers that are no longer in the room
        Object.keys(prev).forEach((uid) => {
          if (!updated[uid] && peersRef.current[uid]) {
            peersRef.current[uid].destroy();
            delete peersRef.current[uid];
          }
        });
        return updated;
      });
    });

    return unsub;
  }, [roomId, userId, createPeer]);

  // When localStream becomes available (e.g., user clicked "Allow"), add it to active peers
  useEffect(() => {
    if (localStream) {
      Object.values(peersRef.current).forEach((peer) => {
        // Only add if it hasn't been added yet (peer.streams inside simple-peer)
        if (!peer.streams || !peer.streams.includes(localStream)) {
          try {
            peer.addStream(localStream);
          } catch (e) {
            console.error('[WebRTC] Error late-adding stream:', e);
          }
        }
      });
    }
  }, [localStream]);

  // Listen for host changes
  useEffect(() => {
    if (!roomId) return;
    const unsub = onHostChanged(roomId, (hostId) => {
      setIsHost(hostId === userId);
    });
    return unsub;
  }, [roomId, userId]);

  // Listen for host commands (mute-all, spotlight)
  useEffect(() => {
    if (!roomId) return;

    const unsub = onHostCommands(roomId, (cmd) => {
      if (cmd.type === 'mute-all' && cmd.from !== userId) {
        // Mute local mic
        if (localStream) {
          const track = localStream.getAudioTracks()[0];
          if (track) track.enabled = false;
        }
      }
    });

    return unsub;
  }, [roomId, userId, localStream]);

  const handleLeave = () => {
    Object.values(peersRef.current).forEach((peer) => peer.destroy());
    peersRef.current = {};
    leaveRoom(roomId, userId).catch(() => {});
    navigate('/');
  };

  const peerCount = Object.keys(peers).length;

  return (
    <div className="room-container">
      {/* ── Movie Theater Seat Selector Modal ── */}
      {showSeatSelector && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.85)', backdropFilter: 'blur(32px)',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, fontFamily: '"Outfit", sans-serif'
        }}>
          <h2 style={{ color: '#fff', fontSize: '2rem', marginBottom: '10px' }}>Select Your Seat</h2>
          <p style={{ color: '#d4b28c', marginBottom: '30px' }}>Choose a seat to join the auditorium.</p>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', background: 'rgba(20,20,20,0.8)', padding: '30px', borderRadius: '16px', border: '1px solid #333', boxShadow: '0 0 40px rgba(0,0,0,0.8)' }}>
            {/* Stage Row */}
            <div style={{ display: 'flex', justifyContent: 'center', paddingBottom: '20px', borderBottom: '2px solid #333' }}>
              <button 
                disabled={preJoinOccupied.has(0)}
                onClick={() => setSelectedSeat(0)}
                style={{ 
                  padding: '12px 24px', background: selectedSeat === 0 ? '#d4b28c' : (preJoinOccupied.has(0) ? '#333' : '#222'),
                  color: selectedSeat === 0 ? '#000' : (preJoinOccupied.has(0) ? '#555' : '#fff'),
                  border: selectedSeat === 0 ? '2px solid #fff' : '2px solid transparent', 
                  borderRadius: '8px', cursor: preJoinOccupied.has(0) ? 'not-allowed' : 'pointer',
                  fontWeight: 'bold', minWidth: '160px', transition: 'all 0.2s'
                }}>
                🎤 Speaker Podium
              </button>
            </div>
            {/* Tiers 1-7 */}
            <div style={{ maxHeight: '340px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '12px', paddingRight: '8px' }}>
            {[
              { label: "Tier 1", start: 1, end: 6 },
              { label: "Tier 2", start: 7, end: 14 },
              { label: "Tier 3", start: 15, end: 24 },
              { label: "Tier 4", start: 25, end: 36 },
              { label: "Tier 5", start: 37, end: 48 },
              { label: "Tier 6", start: 49, end: 62 },
              { label: "Tier 7", start: 63, end: 76 },
            ].map(tier => (
              <div key={tier.label} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <span style={{ color: '#888', width: '50px', fontSize: '12px', flexShrink: 0 }}>{tier.label}</span>
                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', maxWidth: '520px', justifyContent: 'center' }}>
                  {Array.from({ length: tier.end - tier.start + 1 }).map((_, idx) => {
                    const seatIndex = tier.start + idx;
                    const isTaken = preJoinOccupied.has(seatIndex);
                    const isSelected = selectedSeat === seatIndex;
                    return (
                      <button 
                        key={seatIndex}
                        disabled={isTaken}
                        onClick={() => setSelectedSeat(seatIndex)}
                        style={{
                          width: '38px', height: '38px', borderRadius: '6px',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          background: isSelected ? '#8B6914' : (isTaken ? '#222' : '#333'),
                          color: isSelected ? '#fff' : (isTaken ? '#555' : '#ccc'),
                          border: isSelected ? '2px solid #c9a227' : '2px solid transparent',
                          cursor: isTaken ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold',
                          transition: 'all 0.2s'
                        }}
                      >
                        {seatIndex}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            </div>
          </div>

          <button 
            disabled={selectedSeat === null}
            onClick={() => setShowSeatSelector(false)}
            style={{ 
              marginTop: '40px', padding: '16px 40px', fontSize: '1.2rem', fontWeight: 'bold',
              background: selectedSeat === null ? '#333' : '#8B6914', color: selectedSeat === null ? '#666' : '#fff',
              border: 'none', borderRadius: '30px', cursor: selectedSeat === null ? 'not-allowed' : 'pointer',
              boxShadow: selectedSeat === null ? 'none' : '0 8px 16px rgba(139, 105, 20, 0.4)', transition: 'all 0.2s'
            }}>
            Join Event
          </button>
        </div>
      )}

      {/* Room info bar (top-left) */}
      <div className="room-info-bar">
        <span className="room-code">{roomId}</span>
        <span className="room-seat">
          {localSeat !== null
            ? localSeat === 0
              ? '🎤 Speaker'
              : `💺 Seat ${localSeat}`
            : 'Joining...'}
        </span>
        <span className="room-peers">
          👥 {peerCount + 1} {peerCount + 1 === 1 ? 'user' : 'users'}
        </span>
        {isHost && <span className="room-host-badge">👑 Host</span>}
      </div>

      {/* Host controls */}
      <HostControls isHost={isHost} peers={peers} roomId={roomId} userId={userId} spotlightUserId={spotlightUserId} />

      {mediaError && (
        <div className="room-warning">
          ⚠️ Camera/Mic access denied. Other users won't see your video.
        </div>
      )}

      {error && (
        <div className="room-error">
          ❌ {error}
          <button onClick={() => navigate('/')} className="room-btn--back">
            Back to Lobby
          </button>
        </div>
      )}

      {/* Chat Panel */}
      <ChatPanel isOpen={chatOpen} onClose={() => setChatOpen(false)} roomId={roomId} userId={userId} username={username} />

      {/* Participants Panel */}
      <Participants
        isOpen={participantsOpen}
        onClose={() => setParticipantsOpen(false)}
        peers={peers}
        localUsername={username}
        localSeat={localSeat}
        raisedHands={raisedHands}
      />

      {/* Local Video PIP (2D Overlay) */}
      {localStream && (
        <div
          className="local-pip"
          style={{
            position: 'fixed',
            bottom: '90px',
            right: '24px',
            width: '200px',
            aspectRatio: '4/3',
            borderRadius: '16px',
            overflow: 'hidden',
            border: '2px solid rgba(194, 155, 97, 0.4)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
            zIndex: 40,
            background: '#000',
          }}
        >
          <video
            autoPlay
            muted
            playsInline
            style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
            ref={(el) => {
              if (el && el.srcObject !== localStream) {
                el.srcObject = localStream;
              }
            }}
          />
          <div
            style={{
              position: 'absolute',
              bottom: '8px',
              left: '8px',
              background: 'rgba(0,0,0,0.6)',
              padding: '2px 8px',
              borderRadius: '8px',
              fontSize: '11px',
              color: '#d4b28c',
              fontFamily: '"Outfit", sans-serif',
              fontWeight: 600,
            }}
          >
            You (Local)
          </div>
        </div>
      )}

      {/* Media Controls (bottom center bar) */}
      <MediaControls
        localStream={localStream}
        onToggleChat={() => setChatOpen((p) => !p)}
        onToggleParticipants={() => setParticipantsOpen((p) => !p)}
        onLeave={handleLeave}
        onEnterVR={() => xrStore.enterVR()}
        chatOpen={chatOpen}
        participantsOpen={participantsOpen}
        roomId={roomId}
        userId={userId}
      />

      {/* VR Mode Button */}
      <VRButton xrStore={xrStore} onGyroMode={setGyroMode} />

      {/* Live AI Translator */}
      <LiveTranslator roomId={roomId} isHost={isHost} muteAllPeers={muteAllPeers} unmuteAllPeers={unmuteAllPeers} />

      {/* 3D Canvas */}
      <Canvas
        shadows
        camera={{ position: [0, 8, 18], fov: 60 }}
        style={{ width: '100vw', height: '100vh' }}
      >
        <XR store={xrStore}>
          <Experience
            peers={peers}
            localSeat={localSeat}
            localStream={localStream}
            localSocketId={userId}
            username={username}
            raisedHands={raisedHands}
            youtubeVideoId={youtubeVideoId}
            spotlightUserId={spotlightUserId}
            gyroMode={gyroMode}
          />
        </XR>
      </Canvas>
    </div>
  );
}
