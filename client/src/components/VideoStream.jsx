import { useRef, useState, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Renders a live MediaStream as a video texture on a billboard plane.
 */
export default function VideoStream({ stream, position = [0, 2.5, 0] }) {
  const meshRef = useRef();
  const { camera } = useThree();

  const [video] = useState(() => {
    const v = document.createElement('video');
    v.crossOrigin = 'Anonymous';
    v.playsInline = true;
    v.muted = true;
    v.autoplay = true;

    // Browsers suspend off-DOM WebRTC decoding! It must be attached to the body invisibly.
    v.style.position = 'absolute';
    v.style.width = '1px';
    v.style.height = '1px';
    v.style.top = '-1000px';
    v.style.opacity = '0';
    v.style.pointerEvents = 'none';
    document.body.appendChild(v);

    return v;
  });

  const [videoTexture] = useState(() => {
    const tex = new THREE.VideoTexture(video);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.format = THREE.RGBAFormat;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });

  useEffect(() => {
    if (stream && video) {
      video.srcObject = stream;
      video.play().catch((e) => console.warn('Video play failed:', e));
    }
  }, [stream, video]);

  useEffect(() => {
    return () => {
      videoTexture.dispose();
      video.srcObject = null;
      if (document.body.contains(video)) {
        document.body.removeChild(video);
      }
    };
  }, [video, videoTexture]);

  // Billboard: always face camera
  useFrame(() => {
    if (meshRef.current) {
      meshRef.current.lookAt(camera.position);
    }
  });

  return (
    <mesh ref={meshRef} position={position}>
      <planeGeometry args={[1.8, 1.35]} />
      <meshBasicMaterial map={videoTexture} side={THREE.DoubleSide} toneMapped={false} />
    </mesh>
  );
}
