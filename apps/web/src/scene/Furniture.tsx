import { useMemo, useRef, type ReactNode } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { Select } from '@react-three/postprocessing'
import * as THREE from 'three'
import { FURNITURE, type FurnitureType } from '@guildhouse/shared'
import { useGame } from '../game'
import { PAL, glow, toon } from './toon'

type V3 = [number, number, number]

// Small primitives so each prop reads as a short list of parts.
export const B = ({ s, p, c, r }: { s: V3; p: V3; c: string; r?: V3 }) => (
  <mesh position={p} rotation={r} material={toon(c)} castShadow receiveShadow>
    <boxGeometry args={s} />
  </mesh>
)
export const C = ({ r, h, p, c, seg = 14, rot }: { r: number | [number, number]; h: number; p: V3; c: string; seg?: number; rot?: V3 }) => (
  <mesh position={p} rotation={rot} material={toon(c)} castShadow receiveShadow>
    <cylinderGeometry args={[typeof r === 'number' ? r : r[0], typeof r === 'number' ? r : r[1], h, seg]} />
  </mesh>
)
export const S = ({ r, p, c, s }: { r: number; p: V3; c: string; s?: V3 }) => (
  <mesh position={p} scale={s} material={toon(c)} castShadow receiveShadow>
    <sphereGeometry args={[r, 14, 10]} />
  </mesh>
)
export const G = ({ r, p, c, k = 1.8 }: { r: number; p: V3; c: string; k?: number }) => (
  <mesh position={p} material={glow(c, k)}>
    <sphereGeometry args={[r, 10, 8]} />
  </mesh>
)

const Legs = ({ w, d, h, c = PAL.woodDark }: { w: number; d: number; h: number; c?: string }) => (
  <>
    {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} s={[0.09, h, 0.09]} p={[(sx * w) / 2, h / 2, (sz * d) / 2]} c={c} />))}
  </>
)

const Stool = ({ p }: { p: V3 }) => (
  <group position={p}>
    <C r={0.2} h={0.08} p={[0, 0.36, 0]} c={PAL.red} />
    <C r={[0.1, 0.16]} h={0.34} p={[0, 0.17, 0]} c={PAL.woodDark} seg={8} />
  </group>
)

function SoftGlow({
  p,
  size = 0.9,
  color = '#ffd98a',
  opacity = 0.32,
}: {
  p: V3
  size?: number
  color?: string
  opacity?: number
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128

    const ctx = canvas.getContext('2d')!
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)

    gradient.addColorStop(0, 'rgba(255,255,255,1)')
    gradient.addColorStop(0.2, 'rgba(255,255,255,0.75)')
    gradient.addColorStop(0.55, 'rgba(255,255,255,0.22)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')

    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 128)

    return new THREE.CanvasTexture(canvas)
  }, [])

  return (
    <sprite position={p} scale={[size, size, 1]}>
      <spriteMaterial
        map={texture}
        color={color}
        transparent
        opacity={opacity}
        blending={THREE.AdditiveBlending}
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  )
}

function Flicker({ children, speed = 9, amount = 0.12 }: { children: ReactNode; speed?: number; amount?: number }) {
  const ref = useRef<THREE.Group>(null!)
  const seed = useRef(Math.random() * 10)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * speed + seed.current
    ref.current.scale.setScalar(1 + Math.sin(t) * amount * 0.6 + Math.sin(t * 2.7) * amount * 0.4)
  })
  // Marked so StaticBatch merges its parts with each other and the group keeps moving.
  return <group ref={ref} userData={{ batchUnit: true }}>{children}</group>
}

// One tongue of flame, a low-poly cone standing on its base. Each stretches, narrows and leans on its
// own rhythm, so the fire never moves as one block. Its yellow heart, if it has one, is part of the same
// group, so it stretches and leans with it and always stays inside its outline.
type Tongue = { x: number; z: number; h: number; r: number; color: string; k: number; lean: number; speed: number; core?: { color: string; k: number } }
// The heart's size against its flame (smaller in both height and width, so it never reaches the edge),
// and how far it sits in front of the flame's middle so it shows through. "In front" means towards the
// camera, worked out each frame: pushing it along the hearth's own front instead slid it off to one side
// on screen, because the camera looks at the room from an angle.
const CORE_H = 0.55
const CORE_R = 0.5
const CORE_FORWARD = 0.6
const toCamera = new THREE.Vector3()
const turn = new THREE.Quaternion()
function FlameTongue({ x, z, h, r, color, k, lean, speed, core }: Tongue) {
  const ref = useRef<THREE.Group>(null!)
  const heart = useRef<THREE.Mesh>(null)
  const seed = useRef(Math.random() * 10)
  useFrame(({ clock, camera }) => {
    const t = clock.elapsedTime * speed + seed.current
    const stretch = 1 + Math.sin(t) * 0.16 + Math.sin(t * 2.3 + 1.1) * 0.09
    ref.current.scale.set(1 - (stretch - 1) * 0.45, stretch, 1 - (stretch - 1) * 0.45)
    ref.current.rotation.z = lean + Math.sin(t * 0.7 + 2) * 0.09
    if (heart.current) {
      // The way to the camera, turned into this flame's own frame, kept level so the heart stays on the
      // flame's centre line.
      camera.getWorldDirection(toCamera).negate()
      toCamera.applyQuaternion(ref.current.getWorldQuaternion(turn).invert())
      toCamera.y = 0
      // Looking straight down there is no "towards", so the heart falls back to the hearth's front.
      if (toCamera.lengthSq() < 1e-6) toCamera.set(0, 0, 1)
      toCamera.normalize().multiplyScalar(r * CORE_FORWARD)
      heart.current.position.set(toCamera.x, (h * CORE_H) / 2, toCamera.z)
    }
  })
  return (
    <group ref={ref} position={[x, 0, z]} userData={{ batchUnit: true }}>
      <Select enabled>
        <mesh position={[0, h / 2, 0]} material={glow(color, k)}>
          <coneGeometry args={[r, h, 5]} />
        </mesh>
      </Select>
      {core && (
        <Select enabled>
          <mesh ref={heart} position={[0, (h * CORE_H) / 2, r * CORE_FORWARD]} material={glow(core.color, core.k)}>
            <coneGeometry args={[r * CORE_R, h * CORE_H, 5]} />
          </mesh>
        </Select>
      )}
    </group>
  )
}

// Three flames: red on either side leaning outwards, and a tall orange one in the middle with a yellow
// heart.
const TONGUES: Tongue[] = [
  { x: -0.21, z: -0.03, h: 0.38, r: 0.13, color: '#e2552c', k: 1.1, lean: 0.16, speed: 6.8 },
  { x: 0.22, z: -0.04, h: 0.32, r: 0.11, color: '#e2552c', k: 1.1, lean: -0.18, speed: 8.1 },
  { x: 0, z: 0, h: 0.52, r: 0.17, color: '#ff8a3c', k: 1.15, lean: 0, speed: 7.4, core: { color: '#ffe9a8', k: 1.35 } },
]

// A spark that drifts up out of the fire, fades and starts again.
function Spark({ x, delay }: { x: number; delay: number }) {
  const ref = useRef<THREE.Mesh>(null!)
  useFrame(({ clock }) => {
    const life = ((clock.elapsedTime + delay) % 2.6) / 2.6
    ref.current.position.set(x + Math.sin(life * 9 + delay) * 0.05, 0.25 + life * 0.75, 0.04)
    ref.current.scale.setScalar(Math.max(0, 1 - life) * (life < 0.08 ? life / 0.08 : 1))
  })
  return (
    <mesh ref={ref} material={glow('#ffc067', 1.6)} userData={{ batchUnit: true }}>
      <boxGeometry args={[0.03, 0.03, 0.03]} />
    </mesh>
  )
}

// The hearth's fire: crossed logs on a bed of embers, a cluster of flames, a few sparks, and a light
// that wavers with them so the room around it flickers too.
function HearthFire() {
  const light = useRef<THREE.PointLight>(null!)
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    light.current.intensity = 2.5 + Math.sin(t * 7.3) * 0.3 + Math.sin(t * 13.1 + 1.4) * 0.18
  })
  return (
    <>
      <group position={[0, 0.1, 0.36]}>
        {/* embers glowing under the logs */}
        <mesh position={[0, 0, 0]} material={glow('#ff5a1f', 1.3)}>
          <boxGeometry args={[0.72, 0.04, 0.26]} />
        </mesh>
        <mesh position={[-0.2, 0.03, 0.08]} rotation={[0, 0.5, 0]} material={glow('#ff7a2a', 1.4)}>
          <boxGeometry args={[0.09, 0.05, 0.07]} />
        </mesh>
        <mesh position={[0.22, 0.03, 0.06]} rotation={[0, -0.3, 0]} material={glow('#ff7a2a', 1.4)}>
          <boxGeometry args={[0.08, 0.05, 0.08]} />
        </mesh>
        {/* two logs crossed over each other */}
        <C r={0.065} h={0.78} p={[0, 0.06, 0.02]} c={PAL.woodDark} rot={[0, 0.32, Math.PI / 2]} seg={7} />
        <C r={0.06} h={0.72} p={[0, 0.12, -0.02]} c={PAL.wood} rot={[0, -0.36, Math.PI / 2]} seg={7} />
        <group position={[0, 0.08, 0]}>
          {TONGUES.map((tongue, i) => (
            <FlameTongue key={i} {...tongue} />
          ))}
        </group>
        <Spark x={-0.06} delay={0} />
        <Spark x={0.12} delay={0.9} />
        <Spark x={0.02} delay={1.8} />
      </group>
      <pointLight ref={light} position={[0, 0.7, 1]} color="#ffb066" intensity={2.5} distance={5} decay={1.8} />
    </>
  )
}

export function Sway({ children, amount = 0.04 }: { children: ReactNode; amount?: number }) {
  const ref = useRef<THREE.Group>(null!)
  const seed = useRef(Math.random() * 10)
  useFrame(({ clock }) => {
    ref.current.rotation.z = Math.sin(clock.elapsedTime * 1.3 + seed.current) * amount
    ref.current.rotation.x = Math.cos(clock.elapsedTime * 1.1 + seed.current) * amount * 0.6
  })
  // Marked so StaticBatch merges its parts with each other and the group keeps moving.
  return <group ref={ref} userData={{ batchUnit: true }}>{children}</group>
}

const BOOKS = [PAL.red, PAL.teal, PAL.blue, PAL.brass, PAL.purple, PAL.green]
const BookRow = ({ y, w, d, seed }: { y: number; w: number; d: number; seed: number }) => (
  <>
    {[0, 1, 2, 3, 4].map((i) => (
      <B key={i} s={[w / 5 - 0.03, 0.3 - ((i + seed) % 3) * 0.04, d]} p={[-w / 2 + (i + 0.5) * (w / 5), y + 0.15 - ((i + seed) % 3) * 0.02, 0.0]} c={BOOKS[(i * 2 + seed) % BOOKS.length]} />
    ))}
  </>
)

const PIECES: Record<FurnitureType, () => ReactNode> = {
  desk: () => (
    <>
      <B s={[1.8, 0.09, 0.82]} p={[0, 0.62, 0]} c={PAL.wood} />
      <Legs w={1.6} d={0.62} h={0.6} />
      <B s={[0.5, 0.42, 0.34]} p={[-0.6, 0.36, -0.1]} c={PAL.woodLight} />
      {/* scrying slate: this world's monitor */}
      <B s={[0.7, 0.44, 0.05]} p={[0.1, 0.96, -0.24]} c={PAL.woodDark} r={[-0.12, 0, 0]} />
      <mesh position={[0.1, 0.96, -0.208]} rotation={[-0.12, 0, 0]} material={glow('#bfeee6', 1.15)}>
        <planeGeometry args={[0.6, 0.34]} />
      </mesh>
      <B s={[0.12, 0.14, 0.12]} p={[0.1, 0.72, -0.26]} c={PAL.woodDark} />
      <B s={[0.34, 0.05, 0.26]} p={[-0.5, 0.69, 0.1]} c={PAL.red} r={[0, 0.3, 0]} />
      <B s={[0.3, 0.04, 0.22]} p={[-0.5, 0.735, 0.1]} c={PAL.parchment} r={[0, 0.3, 0]} />
      <C r={0.06} h={0.12} p={[0.68, 0.72, 0.12]} c={PAL.cream} />
    </>
  ),
  chair: () => (
    <>
      <B s={[0.46, 0.08, 0.46]} p={[0, 0.38, 0]} c={PAL.red} />
      <Legs w={0.36} d={0.36} h={0.36} />
      <B s={[0.46, 0.5, 0.08]} p={[0, 0.66, -0.2]} c={PAL.wood} />
    </>
  ),
  bookshelf: () => (
    <>
      <B s={[0.08, 1.78, 0.5]} p={[-0.92, 0.89, -0.12]} c={PAL.wood} />
      <B s={[0.08, 1.78, 0.5]} p={[0.92, 0.89, -0.12]} c={PAL.wood} />
      <B s={[1.92, 0.08, 0.52]} p={[0, 1.8, -0.12]} c={PAL.wood} />
      <B s={[1.92, 0.08, 0.52]} p={[0, 0.04, -0.12]} c={PAL.wood} />
      {[0.14, 0.7, 1.26].map((y, i) => (
        <group key={y} position={[0, 0, 0.08]}>
          <mesh
            position={[0, y + 0.22, -0.12]}
            material={toon(PAL.woodDark)}
            receiveShadow
          >
            <boxGeometry args={[1.76, 0.44, 0.018]} />
          </mesh>
          <B s={[1.76, 0.055, 0.26]} p={[0, y - 0.028, -0.08]} c={PAL.wood} />
          <group position={[0, 0, -0.035]}>
            <BookRow y={y} w={1.7} d={0.06} seed={i} />
          </group>
        </group>
      ))}
    </>
  ),
  shelfLow: () => (
    <>
      <B s={[1.92, 0.9, 0.6]} p={[0, 0.45, 0]} c={PAL.woodDark} />
      <B s={[2, 0.08, 0.7]} p={[0, 0.93, 0]} c={PAL.wood} />
      <group position={[0, 0, 0.27]}>
        <BookRow y={0.3} w={1.7} d={0.12} seed={1} />
      </group>
      <group position={[0, 0, -0.27]} rotation-y={Math.PI}>
        <BookRow y={0.3} w={1.7} d={0.12} seed={2} />
      </group>
      <G r={0.09} p={[0.5, 1.08, 0]} c="#ffd98a" />
      <C r={0.05} h={0.12} p={[0.5, 1.0, 0]} c={PAL.brass} seg={8} />
    </>
  ),
  nookDesk: () => (
    <>
      <B s={[0.9, 0.08, 0.7]} p={[0, 0.58, -0.1]} c={PAL.wood} />
      <Legs w={0.74} d={0.54} h={0.56} />
      <B s={[0.4, 0.05, 0.3]} p={[-0.1, 0.65, -0.1]} c={PAL.parchment} r={[0, 0.2, 0]} />
      <C r={0.04} h={0.16} p={[0.3, 0.7, -0.25]} c={PAL.cream} seg={8} />
      <Flicker>
        <G r={0.05} p={[0.3, 0.83, -0.25]} c="#ffc36b" />
      </Flicker>
    </>
  ),
  armchair: () => (
    <>
      <B s={[0.8, 0.36, 0.76]} p={[0, 0.22, 0]} c={PAL.teal} />
      <B s={[0.8, 0.6, 0.2]} p={[0, 0.6, -0.3]} c={PAL.teal} />
      <B s={[0.16, 0.3, 0.7]} p={[-0.36, 0.5, 0.02]} c={PAL.teal} />
      <B s={[0.16, 0.3, 0.7]} p={[0.36, 0.5, 0.02]} c={PAL.teal} />
      <B s={[0.5, 0.1, 0.5]} p={[0, 0.44, 0.06]} c={PAL.cream} />
    </>
  ),
  sofa: () => (
    <>
      <B s={[1.86, 0.36, 0.78]} p={[0, 0.22, 0]} c={PAL.red} />
      <B s={[1.86, 0.56, 0.2]} p={[0, 0.6, -0.3]} c={PAL.red} />
      <B s={[0.18, 0.3, 0.74]} p={[-0.86, 0.5, 0.02]} c={PAL.red} />
      <B s={[0.18, 0.3, 0.74]} p={[0.86, 0.5, 0.02]} c={PAL.red} />
      <B s={[0.7, 0.1, 0.5]} p={[-0.4, 0.44, 0.06]} c={PAL.cream} />
      <B s={[0.7, 0.1, 0.5]} p={[0.4, 0.44, 0.06]} c={PAL.cream} />
    </>
  ),
  roundTable: () => (
    <>
      <C r={1.25} h={0.1} p={[0, 0.62, 0]} c={PAL.wood} seg={28} />
      <C r={1.05} h={0.02} p={[0, 0.68, 0]} c={PAL.woodLight} seg={28} />
      <C r={[0.2, 0.42]} h={0.6} p={[0, 0.3, 0]} c={PAL.woodDark} />
      <C r={0.12} h={0.06} p={[0, 0.72, 0]} c={PAL.brass} />
      <Flicker speed={2} amount={0.08}>
        <G r={0.14} p={[0, 0.9, 0]} c="#9be8e0" k={1.5} />
      </Flicker>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6
        return <Stool key={i} p={[Math.cos(a) * 1.72, 0, Math.sin(a) * 1.72]} />
      })}
    </>
  ),
  table: () => (
    <>
      <C r={0.82} h={0.09} p={[0, 0.6, 0]} c={PAL.wood} seg={22} />
      <C r={[0.14, 0.3]} h={0.58} p={[0, 0.29, 0]} c={PAL.woodDark} />
      <C r={0.08} h={0.14} p={[0.25, 0.71, 0.1]} c={PAL.cream} />
      <C r={0.08} h={0.14} p={[-0.2, 0.71, -0.2]} c={PAL.brass} />
      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        return <Stool key={i} p={[Math.cos(a) * 1.18, 0, Math.sin(a) * 1.18]} />
      })}
    </>
  ),
  counter: () => (
    <>
      <B s={[3.9, 0.8, 0.8]} p={[0, 0.4, -0.05]} c={PAL.woodLight} />
      <B s={[4, 0.1, 0.92]} p={[0, 0.85, -0.03]} c={PAL.stone} />
      {[-1.45, -0.48, 0.48, 1.45].map((x) => (
        <B key={x} s={[0.8, 0.56, 0.04]} p={[x, 0.42, 0.36]} c={PAL.wood} />
      ))}
      <C r={[0.1, 0.16]} h={0.22} p={[-1.3, 1.01, 0]} c={PAL.blue} />
      <S r={0.07} p={[-1.3, 1.15, 0]} c={PAL.brass} />
      <C r={0.07} h={0.12} p={[-0.7, 0.96, 0.1]} c={PAL.cream} />
      <C r={0.07} h={0.12} p={[-0.45, 0.96, -0.05]} c={PAL.cream} />
      <C r={0.2} h={0.05} p={[0.5, 0.93, 0]} c={PAL.cream} />
      <S r={0.1} p={[0.44, 1.02, 0]} c={PAL.red} />
      <S r={0.1} p={[0.6, 1.02, 0.04]} c={PAL.green} />
      <B s={[0.5, 0.2, 0.3]} p={[1.4, 1.0, 0]} c={PAL.wood} />
      <S r={0.16} p={[1.4, 1.14, 0]} c={PAL.woodLight} s={[1.3, 0.8, 1]} />
    </>
  ),
  stove: () => (
    <>
      <B s={[0.9, 0.8, 0.8]} p={[0, 0.4, -0.05]} c={PAL.ink} />
      <B s={[0.96, 0.08, 0.86]} p={[0, 0.84, -0.05]} c={PAL.stoneDark} />
      <mesh position={[0, 0.36, 0.36]} material={glow('#ff9a4a', 1.6)}>
        <planeGeometry args={[0.5, 0.3]} />
      </mesh>
      <C r={0.22} h={0.26} p={[0, 1.01, -0.05]} c={PAL.brass} />
      <C r={0.24} h={0.04} p={[0, 1.16, -0.05]} c={PAL.stoneDark} />
      <C r={0.12} h={1.4} p={[0, 1.5, -0.32]} c={PAL.ink} seg={8} />
    </>
  ),
  // Four tiles long, so its middle lines up with the rug in front of it (both on z 19.5).
  reception: () => (
    <>
      <B s={[3.8, 0.9, 0.7]} p={[0, 0.45, 0]} c={PAL.wood} />
      <B s={[3.96, 0.1, 0.86]} p={[0, 0.95, 0]} c={PAL.woodDark} />
      <B s={[3.5, 0.5, 0.04]} p={[0, 0.5, 0.36]} c={PAL.teal} />
      <C r={0.2} h={0.03} p={[0, 0.5, 0.385]} c={PAL.brass} rot={[Math.PI / 2, 0, 0]} />
      <B s={[0.5, 0.06, 0.36]} p={[-1.1, 1.03, 0]} c={PAL.parchment} r={[0, 0.2, 0]} />
      <C r={0.09} h={0.05} p={[1.2, 1.02, 0.1]} c={PAL.brass} />
      <S r={0.08} p={[1.2, 1.08, 0.1]} c={PAL.brass} />
      <Flicker speed={2} amount={0.06}>
        <G r={0.12} p={[0.2, 1.22, -0.1]} c="#ffd98a" k={1.5} />
      </Flicker>
      <C r={0.06} h={0.14} p={[0.2, 1.07, -0.1]} c={PAL.brass} seg={8} />
    </>
  ),
  noticeBoard: () => (
    <>
      <B s={[0.1, 1.7, 0.1]} p={[-0.8, 0.85, -0.2]} c={PAL.woodDark} />
      <B s={[0.1, 1.7, 0.1]} p={[0.8, 0.85, -0.2]} c={PAL.woodDark} />
      <B s={[1.8, 1.0, 0.08]} p={[0, 1.15, -0.2]} c={PAL.wood} />
      <B s={[1.6, 0.82, 0.02]} p={[0, 1.15, -0.15]} c="#c79a63" />
      <B s={[0.4, 0.5, 0.02]} p={[-0.5, 1.2, -0.13]} c={PAL.parchment} r={[0, 0, 0.06]} />
      <B s={[0.36, 0.3, 0.02]} p={[0, 1.3, -0.13]} c={PAL.cream} r={[0, 0, -0.08]} />
      <B s={[0.4, 0.44, 0.02]} p={[0.5, 1.14, -0.13]} c="#f7c9a8" r={[0, 0, 0.04]} />
      <B s={[0.3, 0.2, 0.02]} p={[0.02, 0.96, -0.13]} c="#cfe6c0" r={[0, 0, 0.1]} />
      <B s={[2, 0.14, 0.3]} p={[0, 1.74, -0.2]} c={PAL.red} />
    </>
  ),
  bench: () => (
    <>
      <B s={[1.8, 0.08, 0.5]} p={[0, 0.4, 0]} c={PAL.wood} />
      <Legs w={1.6} d={0.36} h={0.38} />
      <B s={[1.8, 0.34, 0.07]} p={[0, 0.72, -0.22]} c={PAL.wood} />
      <B s={[0.08, 0.5, 0.08]} p={[-0.8, 0.62, -0.22]} c={PAL.woodDark} />
      <B s={[0.08, 0.5, 0.08]} p={[0.8, 0.62, -0.22]} c={PAL.woodDark} />
    </>
  ),
  hearth: () => (
    <>
      <B s={[2, 1.5, 0.8]} p={[0, 0.75, -0.1]} c={PAL.stone} />
      <B s={[2.2, 0.14, 0.96]} p={[0, 1.56, -0.08]} c={PAL.woodDark} />
      <B s={[1.2, 1.2, 0.7]} p={[0, 2.2, -0.14]} c={PAL.stoneDark} />
      <B s={[1.1, 0.8, 0.1]} p={[0, 0.5, 0.26]} c={PAL.ink} />
      <B s={[2.1, 0.1, 0.4]} p={[0, 0.05, 0.42]} c={PAL.stoneDark} />
      <HearthFire />
      <S r={0.1} p={[-0.7, 1.72, 0]} c={PAL.brass} />
      <B s={[0.3, 0.24, 0.06]} p={[0.5, 1.75, 0]} c={PAL.parchment} />
    </>
  ),
  gramophone: () => (
    <>
      <B s={[0.8, 0.6, 0.8]} p={[0, 0.3, 0]} c={PAL.woodDark} />
      <B s={[0.86, 0.06, 0.86]} p={[0, 0.63, 0]} c={PAL.wood} />
      <B s={[0.56, 0.16, 0.56]} p={[0, 0.74, 0]} c={PAL.red} />
      <C r={0.24} h={0.03} p={[0, 0.84, 0]} c={PAL.ink} seg={20} />
      <C r={0.07} h={0.035} p={[0, 0.845, 0]} c={PAL.brass} />
      <C r={0.03} h={0.5} p={[-0.2, 1.05, -0.2]} c={PAL.brass} seg={8} rot={[0.3, 0, 0.3]} />
      <mesh position={[0.02, 1.36, 0.02]} rotation={[0.9, 0, -0.75]} material={toon(PAL.brass)} castShadow>
        <coneGeometry args={[0.38, 0.6, 16, 1, true]} />
      </mesh>
      <Bob>
        <G r={0.06} p={[0.45, 1.5, 0.3]} c="#ffd98a" />
        <G r={0.045} p={[0.62, 1.78, 0.42]} c="#9be8e0" />
        <G r={0.035} p={[0.4, 1.98, 0.5]} c="#ffb0d0" />
      </Bob>
    </>
  ),
  barrel: () => (
    <>
      <C r={[0.32, 0.32]} h={0.8} p={[0, 0.4, 0]} c={PAL.wood} />
      <C r={0.345} h={0.07} p={[0, 0.16, 0]} c={PAL.stoneDark} />
      <C r={0.345} h={0.07} p={[0, 0.64, 0]} c={PAL.stoneDark} />
      <C r={0.28} h={0.02} p={[0, 0.81, 0]} c={PAL.woodLight} />
    </>
  ),
  crate: () => (
    <>
      <B s={[0.7, 0.6, 0.7]} p={[0, 0.3, 0]} c={PAL.woodLight} />
      <B s={[0.74, 0.08, 0.74]} p={[0, 0.6, 0]} c={PAL.wood} />
      <S r={0.13} p={[-0.12, 0.72, 0.05]} c={PAL.red} />
      <S r={0.13} p={[0.12, 0.72, -0.08]} c={PAL.brass} />
      <S r={0.12} p={[0.05, 0.74, 0.16]} c={PAL.green} />
    </>
  ),
  plant: () => (
    <>
      <C r={[0.26, 0.18]} h={0.36} p={[0, 0.18, 0]} c="#c9764f" />
      <C r={0.28} h={0.06} p={[0, 0.36, 0]} c="#b5633f" />
      <Sway>
        <S r={0.3} p={[0, 0.72, 0]} c={PAL.leaf} s={[1, 1.2, 1]} />
        <S r={0.22} p={[0.2, 0.96, 0.08]} c={PAL.leafLight} />
        <S r={0.2} p={[-0.18, 0.9, -0.1]} c={PAL.green} />
        <S r={0.16} p={[0, 1.14, 0]} c={PAL.leafLight} />
      </Sway>
    </>
  ),
  // A street lantern: a stepped stone base, a tapered iron pole with brass collars, and a framed glass
  // lantern of lit glass, under a pointed cap with a brass finial. The frame is shaded like the
  // rest of the furniture; only the glass glows.
  lantern: () => (
    <>
      <C r={[0.17, 0.22]} h={0.08} p={[0, 0.04, 0]} c={PAL.stoneDark} seg={8} />
      <C r={[0.12, 0.15]} h={0.1} p={[0, 0.13, 0]} c={PAL.stone} seg={8} />
      <C r={0.065} h={0.06} p={[0, 0.21, 0]} c={PAL.brass} seg={10} />
      <C r={[0.035, 0.055]} h={1.32} p={[0, 0.9, 0]} c={PAL.ink} seg={8} />
      <C r={0.07} h={0.05} p={[0, 1.57, 0]} c={PAL.brass} seg={10} />
      <B s={[0.3, 0.04, 0.3]} p={[0, 1.61, 0]} c={PAL.ink} />

      <SoftGlow
        p={[0, 1.76, 0]}
        size={0.9}
        color="#ffd98a"
        opacity={0.15}
      />

      {/* Lit glass, solid so nothing behind it shows through (see-through panes overlapped into a dark
          cross). Same brightness as the old lamp; the sides are a deeper amber than the front and back, so the box
          keeps its depth. */}
      <Select enabled>
        <mesh position={[0, 1.78, 0.1]} material={glow('#ffd98a', 0.9)}>
          <boxGeometry args={[0.2, 0.28, 0.01]} />
        </mesh>
        <mesh position={[0, 1.78, -0.1]} material={glow('#ffd98a', 0.9)}>
          <boxGeometry args={[0.2, 0.28, 0.01]} />
        </mesh>
        <mesh position={[0.1, 1.78, 0]} material={glow('#f0b45a', 0.9)}>
          <boxGeometry args={[0.01, 0.28, 0.2]} />
        </mesh>
        <mesh position={[-0.1, 1.78, 0]} material={glow('#f0b45a', 0.9)}>
          <boxGeometry args={[0.01, 0.28, 0.2]} />
        </mesh>
      </Select>
      {/* the iron frame: four corner posts and a rim above */}
      {[-1, 1].flatMap((sx) => [-1, 1].map((sz) => <B key={`${sx}${sz}`} s={[0.035, 0.32, 0.035]} p={[sx * 0.11, 1.78, sz * 0.11]} c={PAL.ink} />))}
      <B s={[0.3, 0.04, 0.3]} p={[0, 1.95, 0]} c={PAL.ink} />

      <mesh position={[0, 2.07, 0]} rotation={[0, Math.PI / 4, 0]} material={toon(PAL.ink)} castShadow>
        <coneGeometry args={[0.24, 0.2, 4]} />
      </mesh>
      <S r={0.035} p={[0, 2.19, 0]} c={PAL.brass} />
    </>
  ),
  tree: () => (
    <>
      <C r={[0.17, 0.3]} h={1.5} p={[0, 0.75, 0]} c={PAL.woodDark} seg={8} />
      <C r={[0.07, 0.12]} h={0.8} p={[0.3, 1.5, 0.1]} c={PAL.woodDark} seg={6} rot={[0, 0, -0.7]} />
      <Sway amount={0.022}>
        {/* shaded underside, body, then sunlit crowns: three tones read as painted foliage */}
        <S r={0.95} p={[0, 1.95, 0]} c={PAL.leafDeep} s={[1.25, 0.8, 1.25]} />
        <S r={0.8} p={[-0.5, 2.3, 0.25]} c={PAL.leaf} />
        <S r={0.78} p={[0.55, 2.35, -0.1]} c={PAL.leaf} />
        <S r={0.7} p={[0.1, 2.5, 0.5]} c={PAL.green} />
        <S r={0.62} p={[-0.2, 2.85, -0.2]} c={PAL.green} />
        <S r={0.5} p={[0.45, 2.95, 0.2]} c={PAL.leafLight} />
        <S r={0.42} p={[-0.45, 3.0, 0.25]} c={PAL.leafLight} />
        <S r={0.3} p={[0.05, 3.3, 0.1]} c={PAL.leafGlow} />
        <S r={0.22} p={[0.75, 2.75, 0.3]} c={PAL.leafGlow} />
        <G r={0.09} p={[0.6, 1.45, 0.55]} c="#ffd98a" />
        <G r={0.07} p={[-0.65, 1.55, 0.4]} c="#ffc0e0" />
      </Sway>
    </>
  ),
  pond: () => (
    <>
      <C r={1.45} h={0.1} p={[0, 0.03, 0]} c={PAL.stone} seg={20} />
      <mesh position={[0, 0.09, 0]} rotation-x={-Math.PI / 2} material={toon(PAL.water)}>
        <circleGeometry args={[1.25, 28]} />
      </mesh>
      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
        const a = (i / 9) * Math.PI * 2
        return <S key={i} r={0.2 + (i % 3) * 0.04} p={[Math.cos(a) * 1.36, 0.1, Math.sin(a) * 1.36]} c={i % 2 ? PAL.stone : PAL.stoneDark} s={[1, 0.6, 1]} />
      })}
      <C r={0.2} h={0.02} p={[0.4, 0.105, 0.3]} c={PAL.leafLight} />
      <C r={0.16} h={0.02} p={[-0.5, 0.105, -0.2]} c={PAL.leaf} />
      <C r={0.13} h={0.02} p={[0.1, 0.105, -0.6]} c={PAL.leafLight} />
      <S r={0.07} p={[0.4, 0.16, 0.3]} c="#ffb0d0" />
    </>
  ),
  picnic: () => (
    <>
      <B s={[1.7, 0.08, 0.9]} p={[0, 0.6, 0]} c={PAL.woodLight} />
      <Legs w={1.4} d={0.6} h={0.58} />
      <B s={[1.7, 0.07, 0.34]} p={[0, 0.36, 0.78]} c={PAL.wood} />
      <B s={[1.7, 0.07, 0.34]} p={[0, 0.36, -0.78]} c={PAL.wood} />
      <B s={[0.5, 0.02, 0.5]} p={[0, 0.65, 0]} c={PAL.red} r={[0, 0.5, 0]} />
      <C r={0.14} h={0.16} p={[0, 0.74, 0]} c={PAL.woodLight} />
    </>
  ),
  flowers: () => (
    <>
      {[
        [0.2, 0.1, '#ff8fb0'], [-0.25, 0.25, '#ffd45c'], [0.05, -0.28, '#fff'], [-0.3, -0.15, '#c79bff'], [0.34, -0.2, '#ff8f6b'],
      ].map(([x, z, c], i) => (
        <group key={i} position={[x as number, 0, z as number]}>
          <C r={0.015} h={0.2} p={[0, 0.1, 0]} c={PAL.leaf} seg={5} />
          <S r={0.09} p={[0, 0.24, 0]} c={c as string} />
        </group>
      ))}
    </>
  ),
  rug: () => (
    <>
      <C r={1.3} h={0.02} p={[0, 0.012, 0]} c={PAL.red} seg={28} />
      <C r={1.05} h={0.02} p={[0, 0.018, 0]} c={PAL.parchment} seg={28} />
      <C r={0.8} h={0.02} p={[0, 0.024, 0]} c={PAL.teal} seg={28} />
    </>
  ),
  meditationCircle: () => (
    <>
      {/* a ring of raked ground, a standing stone with a soft light, and six cushions */}
      <C r={2.5} h={0.02} p={[0, 0.012, 0]} c="#d9cfae" seg={36} />
      <C r={2.15} h={0.02} p={[0, 0.016, 0]} c="#cbbf9c" seg={36} />
      <C r={1.0} h={0.02} p={[0, 0.02, 0]} c="#d9cfae" seg={28} />
      <S r={0.34} p={[0, 0.3, 0]} c={PAL.stoneDark} s={[1, 1.5, 0.9]} />
      <S r={0.2} p={[0.28, 0.14, 0.18]} c={PAL.stone} s={[1.2, 0.8, 1]} />
      <S r={0.16} p={[-0.3, 0.1, -0.1]} c={PAL.moss} s={[1.3, 0.6, 1.1]} />
      <Bob>
        <G r={0.07} p={[0, 0.98, 0]} c="#bfeee6" k={1.6} />
        <G r={0.04} p={[0.3, 1.25, 0.1]} c="#ffd98a" />
        <G r={0.035} p={[-0.25, 1.4, -0.15]} c="#bfeee6" />
      </Bob>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6
        return (
          <group key={i} position={[Math.cos(a) * 1.65, 0, Math.sin(a) * 1.65]}>
            <S r={0.34} p={[0, 0.07, 0]} c={i % 2 ? PAL.purple : PAL.teal} s={[1, 0.28, 1]} />
          </group>
        )
      })}
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
        const a = (i / 8) * Math.PI * 2
        return <S key={i} r={0.13} p={[Math.cos(a) * 2.5, 0.06, Math.sin(a) * 2.5]} c={i % 2 ? PAL.stone : PAL.stoneDark} s={[1.2, 0.7, 1]} />
      })}
    </>
  ),
  rugLong: () => (
    <>
      <B s={[18, 0.02, 1.5]} p={[0, 0.012, 0]} c={PAL.red} />
      <B s={[17.6, 0.02, 1.1]} p={[0, 0.018, 0]} c="#e0b98a" />
    </>
  ),
}

export function Bob({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null!)
  useFrame(({ clock }) => {
    ref.current.position.y = Math.sin(clock.elapsedTime * 2) * 0.06
    ref.current.rotation.y = Math.sin(clock.elapsedTime * 0.8) * 0.3
  })
  // Marked so StaticBatch merges its parts with each other and the group keeps moving.
  return <group ref={ref} userData={{ batchUnit: true }}>{children}</group>
}

export const Bush = () => (
  <Sway amount={0.02}>
    <S r={0.55} p={[0, 0.35, 0]} c={PAL.leafDeep} s={[1.3, 0.8, 1.2]} />
    <S r={0.42} p={[-0.3, 0.6, 0.1]} c={PAL.leaf} />
    <S r={0.4} p={[0.32, 0.62, -0.05]} c={PAL.green} />
    <S r={0.28} p={[0.02, 0.85, 0.1]} c={PAL.leafLight} />
    <S r={0.07} p={[0.35, 0.8, 0.3]} c="#ff9fc0" />
    <S r={0.06} p={[-0.3, 0.85, 0.35]} c="#fff" />
  </Sway>
)

export const Rock = () => (
  <>
    <S r={0.6} p={[0, 0.3, 0]} c={PAL.stone} s={[1.3, 0.9, 1]} />
    <S r={0.4} p={[0.5, 0.2, 0.3]} c={PAL.stoneDark} s={[1.2, 0.8, 1]} />
    <S r={0.36} p={[-0.1, 0.62, 0]} c={PAL.moss} s={[1.5, 0.45, 1.2]} />
  </>
)

export function Piece({ type }: { type: FurnitureType }) {
  return <>{PIECES[type]()}</>
}

const openJukebox = (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation()
  useGame.getState().setJukeOpen(true)
}

const openBoard = (e: ThreeEvent<MouseEvent>) => {
  e.stopPropagation()
  useGame.setState({ boardOpen: true })
}
// Things you can click say so with the cursor.
const pointer = () => {
  document.body.style.cursor = 'pointer'
}
const unpointer = () => {
  document.body.style.cursor = ''
}

export function FurnitureLayer() {
  return (
    <group>
      {FURNITURE.map((f, i) => (
        <group
          key={i}
          position={[f.x, 0, f.z]}
          rotation-y={((f.rot ?? 0) * Math.PI) / 2}
          onClick={f.type === 'gramophone' ? openJukebox : f.type === 'noticeBoard' ? openBoard : undefined}
          onPointerOver={f.type === 'gramophone' || f.type === 'noticeBoard' ? pointer : undefined}
          onPointerOut={f.type === 'gramophone' || f.type === 'noticeBoard' ? unpointer : undefined}
          // Clickable props keep their own meshes.
          userData={f.type === 'gramophone' || f.type === 'noticeBoard' ? { noBatch: true } : undefined}
        >
          <Piece type={f.type} />
        </group>
      ))}
    </group>
  )
}
