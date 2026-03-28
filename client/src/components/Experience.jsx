import { useRef, useMemo, useEffect } from 'react';
import { useTexture, Text, Float, PerspectiveCamera, Environment, Html, OrbitControls } from '@react-three/drei';
import { useThree, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import Avatar from './Avatar';
import { getSeatPosition } from './Avatar';

/* ═══════════════════════════════════════════════════════════════════════════════
 *  PREMIUM PARLIAMENT AUDITORIUM REDESIGN
 *  Key Features: Natural Sunlight, Glass Dome, Polished Oak, Maroon Leather.
 * ═══════════════════════════════════════════════════════════════════════════════ */

const PALETTE = {
  floor: "#e6ccb2",       // Light Oak / Polished Wood
  seat: "#4a1c1c",        // Deep Maroon
  desk: "#7f5539",        // Warm Wood Desk
  wall: "#f5ebe0",        // Cream Sandstone
  accent: "#b08968",      // Subtle Brass/Gold
  led: "#ffeedd",         // Soft Warm LED
  sun: "#FFF2D6",         // Warm Sunlight
};

// ── Desk Props: Papers & Tablets ──
function DeskItems() {
  return (
    <group>
      {/* Paper sheet */}
      <mesh position={[0.12, 0.015, -0.05]} rotation={[-Math.PI / 2, 0, 0.2]}>
        <planeGeometry args={[0.2, 0.28]} />
        <meshStandardMaterial color="#fff" roughness={0.9} />
      </mesh>
      {/* Small tablet device */}
      <mesh position={[-0.15, 0.02, 0.02]} rotation={[-Math.PI / 2, 0, -0.1]}>
        <boxGeometry args={[0.18, 0.25, 0.01]} />
        <meshStandardMaterial color="#0a0a0a" metalness={0.9} roughness={0.1} />
        <pointLight position={[0, 0.02, 0]} intensity={0.15} color="#44aaff" distance={0.4} />
      </mesh>
    </group>
  );
}

// ── Ghost Silhouettes (to add life) ──
function Silhouette({ position, rotation }) {
  return (
    <group position={position} rotation={rotation}>
      <mesh position={[0, 0.7, 0]}>
        <planeGeometry args={[0.8, 1.4]} />
        <meshBasicMaterial color="#000" transparent opacity={0.15} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

// ── Seat & Desk Module ──
function SeatModule({ index, position }) {
  const angle = Math.atan2(position[0], position[2]);
  const hasItems = useMemo(() => Math.random() > 0.6, []);

  return (
    <group position={position} rotation={[0, angle + Math.PI, 0]}>
      {/* Pedestal Base (Fixed to Floor) */}
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.1, 0.12, 0.1, 16]} />
        <meshStandardMaterial color="#222" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.15, 0]}>
        <cylinderGeometry args={[0.04, 0.04, 0.2, 16]} />
        <meshStandardMaterial color="#111" />
      </mesh>

      {/* Maroon Leather Seat */}
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.6, 0.12, 0.45]} />
        <meshStandardMaterial color={PALETTE.seat} roughness={0.6} metalness={0.1} />
      </mesh>
      <mesh position={[0, 0.65, 0.2]} rotation={[-0.1, 0, 0]} castShadow>
        <boxGeometry args={[0.6, 0.6, 0.1]} />
        <meshStandardMaterial color={PALETTE.seat} roughness={0.6} metalness={0.1} />
      </mesh>

      {/* Continuous-style curved desk attached to seat */}
      <group position={[0, 0.2, -0.45]}>
        <mesh position={[0, 0.25, 0]}>
          <boxGeometry args={[0.04, 0.5, 0.04]} />
          <meshStandardMaterial color="#222" />
        </mesh>
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.65, 0.04, 0.4]} />
          <meshStandardMaterial color={PALETTE.desk} roughness={0.4} metalness={0.1} />
        </mesh>
        {hasItems && <group position={[0, 0.52, 0]}><DeskItems /></group>}
      </group>

      {/* Seat Number (Brass) */}
      <Text
        position={[0, 0.65, 0.26]}
        rotation={[0, Math.PI, 0]}
        fontSize={0.07}
        color={PALETTE.accent}
        anchorX="center"
        anchorY="middle"
      >
        {index}
      </Text>
    </group>
  );
}

// ── Realistic Tier with LED ──
function Tier({ radius, height, count, start }) {
  const arc = (170 * Math.PI) / 180; // Match Avatar.jsx arcDeg
  const step = arc / (count - 1);
  const startAng = Math.PI / 2 - arc / 2; // Match Avatar.jsx math

  return (
    <group>
      {/* Tier Base Floor */}
      <mesh position={[0, height / 2 - 0.25, 0]} receiveShadow>
        <cylinderGeometry args={[radius + 0.7, radius - 0.7, 0.5, 64, 1, false, startAng, arc]} />
        <meshStandardMaterial color={PALETTE.floor} roughness={0.25} metalness={0.1} />
      </mesh>
      
      {/* Under-tier LED Strip Glow */}
      <mesh position={[0, height - 0.52, 0]} rotation={[0, startAng + arc / 2, 0]}>
        <cylinderGeometry args={[radius + 0.71, radius + 0.71, 0.04, 64, 1, true, -arc / 2, arc]} />
        <meshBasicMaterial color={PALETTE.led} />
        <pointLight position={[0, 0, 0]} intensity={0.5} distance={radius + 1} color={PALETTE.led} />
      </mesh>

      {/* Seats & Silhouettes */}
      {Array.from({ length: count }).map((_, i) => {
        const a = startAng + (count > 1 ? (i / (count - 1)) * arc : arc / 2);
        const pos = [Math.cos(a) * radius, height, Math.sin(a) * radius]; // Match Avatar.jsx [X=cos, Z=sin]
        
        // Add ghost silhouettes to 25% of seats
        const isGhost = (start + i) % 4 === 0;

        return (
          <group key={i}>
            <SeatModule index={start + i} position={pos} />
            {isGhost && <Silhouette position={[pos[0], pos[1] + 0.05, pos[2]]} rotation={[0, a + Math.PI / 2, 0]} />}
            {/* Warm Ambient Glow for the tier */}
            {i % 3 === 0 && (
              <pointLight position={[0, 0.2, 0.5]} intensity={0.4} distance={3} color={PALETTE.led} />
            )}
          </group>
        );
      })}
    </group>
  );
}

// ── Indoor Plants ──
function Plant({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0.25, 0]}>
        <cylinderGeometry args={[0.25, 0.2, 0.5]} />
        <meshStandardMaterial color="#332211" />
      </mesh>
      <Float speed={1.5} rotationIntensity={0.2} floatIntensity={0.5}>
        <mesh position={[0, 1, 0]}>
          <sphereGeometry args={[0.5, 8, 8]} />
          <meshStandardMaterial color="#2d4a22" roughness={0.9} />
        </mesh>
      </Float>
    </group>
  );
}

// ── Cameras ──
function SeatCamera({ seat }) {
  const { camera } = useThree();
  const seatPos = seat !== null ? getSeatPosition(seat) : [0, 5, 12];
  const headPos = [seatPos[0], seatPos[1] + 1.2, seatPos[2]];
  const stageTarget = new THREE.Vector3(0, 1, -4);
  const camPos = new THREE.Vector3(...headPos);

  const lookAtPos = seat === 0 ? new THREE.Vector3(0, 1.5, 5) : stageTarget;
  const dir = lookAtPos.clone().sub(camPos).normalize();
  const orbitTarget = camPos.clone().add(dir.multiplyScalar(0.1));

  useEffect(() => {
    if (seat !== null) {
      camera.position.copy(camPos);
      camera.lookAt(lookAtPos);
    }
  }, [seat, camera]);

  if (seat === null) return null;

  return (
    <OrbitControls
      makeDefault
      enablePan={false}
      enableZoom={false}
      target={orbitTarget}
      rotateSpeed={-0.5}
      maxPolarAngle={Math.PI / 1.1}
      minPolarAngle={Math.PI / 6}
    />
  );
}

function GyroCamera() {
  const { camera } = useThree();
  const euler = useRef(new THREE.Euler());
  const q0 = useRef(new THREE.Quaternion());
  const adjustQ = useRef(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)));

  useEffect(() => {
    const onOrientation = (e) => {
      const { alpha, beta, gamma } = e;
      if (alpha === null) return;
      euler.current.set(THREE.MathUtils.degToRad(beta), THREE.MathUtils.degToRad(alpha), -THREE.MathUtils.degToRad(gamma), 'YXZ');
      q0.current.setFromEuler(euler.current);
      q0.current.multiply(adjustQ.current);
      camera.quaternion.copy(q0.current);
    };
    window.addEventListener('deviceorientation', onOrientation);
    return () => window.removeEventListener('deviceorientation', onOrientation);
  }, [camera]);
  return null;
}

function StereoRenderer() {
  const { gl, scene, camera, size } = useThree();
  const stereo = useMemo(() => {
    const s = new THREE.StereoCamera();
    s.eyeSep = 0.06;
    return s;
  }, []);

  useFrame(() => {
    stereo.update(camera);
    gl.setScissorTest(true);
    const w = size.width / 2;
    gl.setViewport(0, 0, w, size.height);
    gl.setScissor(0, 0, w, size.height);
    gl.render(scene, stereo.cameraL);
    gl.setViewport(w, 0, w, size.height);
    gl.setScissor(w, 0, w, size.height);
    gl.render(scene, stereo.cameraR);
    gl.setScissorTest(false);
  }, 1);
  return null;
}

// ── EXPERIENCE COMPONENT ──
export default function Experience({
  localSeat,
  localSocketId,
  peers,
  raisedHands,
  youtubeVideoId,
  spotlightUserId,
  gyroMode = false,
}) {
  const tiers = [
    { start: 1,  end: 6,   radius: 8,   height: 0.50, count: 6 },
    { start: 7,  end: 14,  radius: 9.5, height: 0.95, count: 8 },
    { start: 15, end: 24,  radius: 11,  height: 1.40, count: 10 },
    { start: 25, end: 36,  radius: 12.5,height: 1.85, count: 12 },
    { start: 37, end: 48,  radius: 14,  height: 2.30, count: 12 },
    { start: 49, end: 62,  radius: 15.5,height: 2.75, count: 14 },
    { start: 63, end: 76,  radius: 17,  height: 3.20, count: 14 },
  ];

  const posterTex = useTexture('/assets/poster.png');
  posterTex.colorSpace = THREE.SRGBColorSpace;

  const spotlightPos = useMemo(() => {
    if (!spotlightUserId) return null;
    let sIdx = -1;
    if (spotlightUserId === localSocketId) sIdx = localSeat;
    else if (peers[spotlightUserId]) sIdx = peers[spotlightUserId].seat;
    return sIdx >= 0 ? getSeatPosition(sIdx) : null;
  }, [spotlightUserId, localSocketId, localSeat, peers]);

  return (
    <>
      <color attach="background" args={[PALETTE.wall]} />
      <ambientLight intensity={0.4} color="#fffcf0" />
      <hemisphereLight intensity={0.6} groundColor="#442211" color="#fff" />
      <directionalLight 
        position={[20, 35, 20]} 
        intensity={1.8} 
        color={PALETTE.sun} 
        castShadow 
        shadow-mapSize={[2048, 2048]}
      />
      <Environment preset="city" />

      {/* ── GROUND ── */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <circleGeometry args={[30, 64]} />
        <meshStandardMaterial color={PALETTE.floor} roughness={0.3} metalness={0.1} />
      </mesh>

      {/* ── WALL ── */}
      <group>
        <mesh position={[0, 6, 0]}>
          <cylinderGeometry args={[26, 26, 12, 64, 1, true, Math.PI * 0.5, Math.PI]} />
          <meshStandardMaterial color={PALETTE.wall} side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
        {Array.from({ length: 40 }).map((_, i) => (
          <mesh key={i} position={[Math.cos(i * 0.08) * 25.8, 6, Math.sin(i * 0.08) * 25.8]} rotation={[0, -i * 0.08, 0]}>
            <boxGeometry args={[0.15, 12, 0.3]} />
            <meshStandardMaterial 
              color="#4d3b2b" 
              roughness={0.6} 
              emissive={i % 5 === 0 ? PALETTE.led : "#000"} 
              emissiveIntensity={i % 5 === 0 ? 0.3 : 0} 
            />
          </mesh>
        ))}
      </group>

      {/* ── TIERS ── */}
      {tiers.map((t, i) => <Tier key={i} radius={t.radius} height={t.height} count={t.count} start={t.start} />)}

      {/* ── PODIUM ── */}
      <group position={[0, 0, -3.5]}>
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[4, 0.4, 2.5]} />
          <meshStandardMaterial color={PALETTE.floor} roughness={0.4} metalness={0.1} />
          <mesh position={[0, 0.21, 0]}>
            <boxGeometry args={[4.1, 0.03, 2.6]} />
            <meshStandardMaterial color={PALETTE.accent} metalness={0.8} roughness={0.2} />
          </mesh>
        </mesh>
        <mesh position={[0, 0.8, 0.8]} castShadow>
          <boxGeometry args={[1.3, 1, 0.7]} />
          <meshStandardMaterial color={PALETTE.desk} roughness={0.3} />
        </mesh>
        <Text position={[0, 1.4, 0.82]} fontSize={0.15} color="#fff">SPEAKER</Text>
      </group>

      {/* ── SCREEN ── */}
      <group position={[0, 4.5, -1.8]}>
        <mesh castShadow>
          <boxGeometry args={[11, 7, 0.5]} />
          <meshStandardMaterial color="#2c1a10" />
        </mesh>
        <mesh position={[0, 0, 0.26]}>
          <planeGeometry args={[10, 5.6]} />
          <meshBasicMaterial color="#000" />
        </mesh>
        <mesh position={[0, 3.8, 0.26]}>
          <planeGeometry args={[6, 2.4]} />
          <meshBasicMaterial map={posterTex} transparent={false} />
        </mesh>
      </group>

      {/* ── GLASS DOME ── */}
      <group position={[0, 15, 0]}>
        {Array.from({ length: 16 }).map((_, i) => (
          <mesh key={i} rotation={[0, (i * Math.PI) / 8, 0]}>
            <torusGeometry args={[20, 0.12, 16, 120, Math.PI / 2]} />
            <meshStandardMaterial color={PALETTE.accent} metalness={0.9} />
          </mesh>
        ))}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <sphereGeometry args={[20, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#c0e0ff" transparent opacity={0.15} roughness={0} metalness={0.5} />
        </mesh>
        <group position={[0, -2, 0]}>
          <mesh><torusGeometry args={[4, 0.1, 16, 64]} /><meshStandardMaterial color={PALETTE.accent} metalness={1} /></mesh>
          <pointLight intensity={3} color={PALETTE.led} distance={35} />
        </group>
      </group>

      <Plant position={[-15, 0, -10]} />
      <Plant position={[15, 0, -10]} />

      {youtubeVideoId && (
        <Html position={[0, 4.5, -1.53]} transform scale={0.55} distanceFactor={10}>
          <div style={{ width: '1280px', height: '720px', background: '#000', border: '10px solid #222', borderRadius: '8px' }}>
            <iframe width="100%" height="100%" src={`https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1`} frameBorder="0" allow="autoplay; fullscreen" />
          </div>
        </Html>
      )}

      {spotlightPos && <spotLight position={[spotlightPos[0], 12, spotlightPos[2] - 2]} angle={0.3} penumbra={0.6} intensity={25} color="#fff" castShadow />}

      {gyroMode ? (<><GyroCamera /><StereoRenderer /></>) : (<SeatCamera seat={localSeat} />)}

      {Object.entries(peers).map(([sId, p]) => (
        <Avatar key={sId} socketId={sId} seat={p.seat} stream={p.stream} username={p.username} raisedHand={!!raisedHands[sId]} />
      ))}
    </>
  );
}
