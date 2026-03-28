import { useRef, useState, useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RoundedBox, Text, useTexture } from '@react-three/drei';
import * as THREE from 'three';

/**
 * Parliament-style semi-circular tiered seating layout.
 * 7 tiers of continuous curved desk-benches, seat 0 = speaker podium.
 */
const PARLIAMENT_TIERS = [
  { start: 1,  end: 6,   radius: 8,   y: 0.50, arcDeg: 170 },  // Tier 1: 6 seats
  { start: 7,  end: 14,  radius: 9.5, y: 0.95, arcDeg: 170 },  // Tier 2: 8 seats
  { start: 15, end: 24,  radius: 11,  y: 1.40, arcDeg: 170 },  // Tier 3: 10 seats
  { start: 25, end: 36,  radius: 12.5,y: 1.85, arcDeg: 170 },  // Tier 4: 12 seats
  { start: 37, end: 48,  radius: 14,  y: 2.30, arcDeg: 170 },  // Tier 5: 12 seats
  { start: 49, end: 62,  radius: 15.5,y: 2.75, arcDeg: 170 },  // Tier 6: 14 seats
  { start: 63, end: 76,  radius: 17,  y: 3.20, arcDeg: 170 },  // Tier 7: 14 seats
];

export function getSeatPosition(seatIndex) {
  // Seat 0 = Speaker / Podium (behind the stand)
  if (seatIndex === 0) return [0, 0.45, -4.4];

  for (const tier of PARLIAMENT_TIERS) {
    if (seatIndex >= tier.start && seatIndex <= tier.end) {
      const count = tier.end - tier.start + 1;
      const idx = seatIndex - tier.start;
      const arcRad = (tier.arcDeg * Math.PI) / 180;
      const startAngle = Math.PI / 2 - arcRad / 2;
      const angle = startAngle + (count > 1 ? (idx / (count - 1)) * arcRad : arcRad / 2);
      return [Math.cos(angle) * tier.radius, tier.y, Math.sin(angle) * tier.radius];
    }
  }

  // Overflow seats
  const row = Math.floor((seatIndex - 77) / 10) + 8;
  const col = (seatIndex - 77) % 10;
  return [-10 + col * 2.2, 0.5 + row * 0.5, 16 + row * 2];
}

export { PARLIAMENT_TIERS };

function getAvatarColor(socketId) {
  let hash = 0;
  for (let i = 0; i < socketId.length; i++) {
    hash = socketId.charCodeAt(i) + ((hash << 5) - hash);
  }
  return new THREE.Color(`hsl(${Math.abs(hash) % 360}, 65%, 55%)`);
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Skin-tone centroid face tracker.
 * Runs on an off-screen sampler canvas at low resolution.
 * Finds the centroid of skin-coloured pixels and crops around it.
 * ───────────────────────────────────────────────────────────────────────────── */

const SAMPLE_W = 80;
const SAMPLE_H = 60;

function isSkinPixel(r, g, b) {
  // Simple YCbCr skin-tone classifier
  const y  =  0.299 * r + 0.587 * g + 0.114 * b;
  const cb = -0.169 * r - 0.331 * g + 0.500 * b + 128;
  const cr =  0.500 * r - 0.419 * g - 0.081 * b + 128;
  return y > 80 && cb > 85 && cb < 135 && cr > 135 && cr < 180;
}

function findFaceCentroid(imageData) {
  const { data, width, height } = imageData;
  let sumX = 0, sumY = 0, count = 0;

  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 4;
      if (isSkinPixel(data[i], data[i + 1], data[i + 2])) {
        sumX += x;
        sumY += y;
        count++;
      }
    }
  }

  if (count < 20) return null; // Not enough skin pixels
  return { x: sumX / count / width, y: sumY / count / height }; // Normalised 0-1
}

/**
 * FaceTrackHead: Crops the webcam around the detected face and
 * renders it on a circular 3D mesh as the avatar's head.
 */
function FaceTrackHead({ stream }) {
  const meshRef = useRef();

  // Sampler canvas (tiny, for skin detection)
  const samplerCanvas = useRef(document.createElement('canvas'));
  const samplerCtx = useRef(null);

  // Output canvas (256×256, rendered to texture)
  const outputCanvas = useRef(document.createElement('canvas'));
  const outputCtx = useRef(null);

  const centroidRef = useRef({ x: 0.5, y: 0.35 }); // Smoothed center (normalised)
  const animRef = useRef(null);

  const [video] = useState(() => {
    const v = document.createElement('video');
    v.crossOrigin = 'Anonymous';
    v.playsInline = true;
    v.muted = true;
    v.autoplay = true;
    v.style.cssText = 'position:absolute;width:1px;height:1px;top:-9999px;opacity:0;pointer-events:none';
    document.body.appendChild(v);
    return v;
  });

  const [canvasTex] = useState(() => {
    samplerCanvas.current.width = SAMPLE_W;
    samplerCanvas.current.height = SAMPLE_H;
    samplerCtx.current = samplerCanvas.current.getContext('2d', { willReadFrequently: true });

    outputCanvas.current.width = 384;
    outputCanvas.current.height = 384;
    outputCtx.current = outputCanvas.current.getContext('2d');

    const tex = new THREE.CanvasTexture(outputCanvas.current);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });

  // Attach stream
  useEffect(() => {
    if (stream && video) {
      video.srcObject = stream;
      video.play().catch(() => {});
    }
  }, [stream, video]);

  // Main render + track loop
  useEffect(() => {
    let running = true;
    let frameCount = 0;

    const loop = () => {
      if (!running) return;
      animRef.current = requestAnimationFrame(loop);
      if (video.readyState < 2) return;

      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;

      // ── Skin centroid detection (every 4th frame ≈ 15fps) ──
      if (frameCount % 4 === 0) {
        const sCtx = samplerCtx.current;
        sCtx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
        const imgData = sCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H);
        const detected = findFaceCentroid(imgData);

        if (detected) {
          const c = centroidRef.current;
          const lerp = 0.2;
          c.x += (detected.x - c.x) * lerp;
          c.y += (detected.y - c.y) * lerp;
        }
      }
      frameCount++;

      // ── Crop around centroid ──
      const c = centroidRef.current;
      // Crop a square region around the centroid (40% of the smaller dimension)
      const cropSize = Math.min(vw, vh) * 0.45;
      const cx = c.x * vw;
      const cy = c.y * vh;

      let sx = cx - cropSize / 2;
      let sy = cy - cropSize / 2;
      // Clamp
      sx = Math.max(0, Math.min(vw - cropSize, sx));
      sy = Math.max(0, Math.min(vh - cropSize, sy));

      // ── Draw to output canvas with circular mask ──
      const oCtx = outputCtx.current;
      const oc = outputCanvas.current;
      oCtx.clearRect(0, 0, oc.width, oc.height);
      oCtx.save();
      oCtx.beginPath();
      oCtx.arc(oc.width / 2, oc.height / 2, oc.width / 2, 0, Math.PI * 2);
      oCtx.clip();
      oCtx.drawImage(video, sx, sy, cropSize, cropSize, 0, 0, oc.width, oc.height);
      oCtx.restore();

      canvasTex.needsUpdate = true;
    };

    loop();
    return () => {
      running = false;
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [video, canvasTex]);

  // Cleanup
  useEffect(() => {
    return () => {
      canvasTex.dispose();
      video.srcObject = null;
      if (document.body.contains(video)) document.body.removeChild(video);
    };
  }, [video, canvasTex]);

  return (
    <mesh ref={meshRef}>
      <circleGeometry args={[0.55, 48]} />
      <meshBasicMaterial map={canvasTex} side={THREE.DoubleSide} toneMapped={false} transparent />
    </mesh>
  );
}

/**
 * Avatar: seated 3D humanoid with live face-tracked video head.
 */
export default function Avatar({ socketId, seat, stream, isLocal = false, username = '', raisedHand = false }) {
  const groupRef = useRef();
  const targetPosition = getSeatPosition(seat);
  const color = getAvatarColor(socketId);

  // Smooth lerp to seat and dynamic rotation logic
  useFrame(() => {
    if (groupRef.current) {
      // Position lerp
      groupRef.current.position.lerp(new THREE.Vector3(...targetPosition), 0.05);

      // Rotation logic
      const targetLook = seat === 0 
        ? new THREE.Vector3(0, targetPosition[1], 10) // Host faces audience (positive Z)
        : new THREE.Vector3(0, targetPosition[1], -4.2); // Audience faces stage

      const dir = targetLook.sub(groupRef.current.position);
      groupRef.current.rotation.y = Math.atan2(dir.x, dir.z);
    }
  });

  const displayName = isLocal ? 'You' : (username || `Seat ${seat}`);

  return (
    <group ref={groupRef} position={targetPosition}>
      {/* BODY: Elegant traditional Indian dress image instead of humanoid parts */}
      <DressBody socketId={socketId} />

      {/* HEAD: face-tracked video or dot-face fallback */}
      <group position={[0, 1.65, 0.2]}>
        {stream ? (
          <FaceTrackHead stream={stream} />
        ) : (
          <group>
            <mesh>
              <circleGeometry args={[0.55, 48]} />
              <meshStandardMaterial color={color.clone().multiplyScalar(0.85)} roughness={0.4} />
            </mesh>
            <mesh position={[-0.15, 0.08, 0.01]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial color="#111" />
            </mesh>
            <mesh position={[0.15, 0.08, 0.01]}>
              <sphereGeometry args={[0.06, 8, 8]} />
              <meshStandardMaterial color="#111" />
            </mesh>
            <mesh position={[0, -0.12, 0.01]}>
              <boxGeometry args={[0.2, 0.04, 0.02]} />
              <meshStandardMaterial color="#111" />
            </mesh>
          </group>
        )}
      </group>

      {/* Name */}
      <Text position={[0, 2.4, 0]} fontSize={0.18} color="#fff" anchorX="center" anchorY="middle" outlineWidth={0.02} outlineColor="#000">
        {displayName}
      </Text>

      {raisedHand && (
        <Text position={[0.6, 2.1, 0.1]} fontSize={0.35} anchorX="center" anchorY="middle">✋</Text>
      )}
    </group>
  );
}

/**
 * DressBody: Renders a 2D plane with an Indian traditional dress texture.
 */
function DressBody({ socketId }) {
  // Select dress based on socketId hash
  const dressIndex = useMemo(() => {
    let hash = 0;
    for (let i = 0; i < socketId.length; i++) {
        hash = socketId.charCodeAt(i) + ((hash << 5) - hash);
    }
    return (Math.abs(hash) % 6) + 1;
  }, [socketId]);

  const texture = useTexture(`/assets/dress${dressIndex}.png`);
  texture.colorSpace = THREE.SRGBColorSpace;

  return (
    <mesh position={[0, 0.75, 0]}>
      <planeGeometry args={[1.5, 1.5]} />
      <shaderMaterial
        transparent
        side={THREE.DoubleSide}
        uniforms={{ uTexture: { value: texture } }}
        vertexShader={`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          varying vec2 vUv;
          uniform sampler2D uTexture;
          void main() {
            vec4 color = texture2D(uTexture, vUv);
            // Discard both very white and very black pixels to handle border variations
            float brightness = (color.r + color.g + color.b) / 3.0;
            if (brightness > 0.96 || brightness < 0.05) {
              discard;
            }
            gl_FragColor = color;
          }
        `}
      />
    </mesh>
  );
}
