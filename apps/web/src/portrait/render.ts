import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { DEFAULT_LOOK, type AvatarLook } from '../look'
import { DRACO_PATH, WIZARD_URL, dressWizard, recolorWizard } from '../scene/WizardModel'

// Profile pictures, photographed from the same wizard model and materials as the figure in the world.
// The character is drawn on a transparent background; the frame and backdrop come from CSS, so they
// can change without drawing her again.

// Raise when the camera, lighting or model changes, so every portrait is taken again.
export const PORTRAIT_VERSION = 'v4'
export const PORTRAIT_SIZE = 256

// Where a look's portrait is kept. Everyone with the same look shares one picture.
export function portraitKey(look: AvatarLook): string {
  const part = (c: string) => c.replace('#', '').toLowerCase()
  return `${PORTRAIT_VERSION}/${part(look.robe)}-${part(look.hair)}-${part(look.skin)}.webp`
}

// Framing, in the model's own units (she is about 6 tall; the head joint sits at the base of the neck).
const LOOK_AT_ABOVE_NECK = 0.83
const CAMERA_OFFSET = new THREE.Vector3(0, 0.4, 6.98)
const FOV = 24
// Her bangs sweep to one side, so the face sits a little left of the body's middle; the camera pans
// this far (model units, about 2px in the picture) so the face itself is centred.
const FACE_PAN_X = -0.025

interface Stage {
  renderer: THREE.WebGLRenderer
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  model: THREE.Object3D
}

let stage: Promise<Stage> | null = null

async function build(): Promise<Stage> {
  const draco = new DRACOLoader().setDecoderPath(DRACO_PATH)
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(WIZARD_URL)
  const model = cloneSkinned(gltf.scene)
  dressWizard(model, DEFAULT_LOOK)
  // The staff is lovely in the world but cuts across a head-and-shoulders picture.
  const staff = model.getObjectByName('PROP_MagicStaff')
  if (staff) staff.visible = false

  // Her resting pose: the first frame of Idle.
  const idle = gltf.animations.find((a) => a.name === 'Idle')
  if (idle) {
    const mixer = new THREE.AnimationMixer(model)
    mixer.clipAction(idle).play()
    mixer.update(0)
  }
  model.updateMatrixWorld(true)

  const scene = new THREE.Scene()
  scene.add(model)
  // A warm daytime light, close to the house at midday.
  scene.add(new THREE.HemisphereLight('#fff4e0', '#6b4a32', 1.6))
  scene.add(new THREE.AmbientLight('#ffc98a', 0.2))

  const neck = model.getObjectByName('head')?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3(0, 3.8, 0)
  const target = neck.clone().add(new THREE.Vector3(FACE_PAN_X, LOOK_AT_ABOVE_NECK, 0))
  const key = new THREE.DirectionalLight('#fff1d6', 2.2)
  key.position.copy(target).add(new THREE.Vector3(3, 6, 6))
  key.target.position.copy(target)
  scene.add(key, key.target)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100)
  camera.position.copy(target).add(CAMERA_OFFSET)
  camera.lookAt(target)

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(PORTRAIT_SIZE, PORTRAIT_SIZE, false)
  renderer.setClearColor(0x000000, 0)
  // Matches the world's <Canvas flat>: sRGB output, no tone mapping.
  renderer.toneMapping = THREE.NoToneMapping
  renderer.outputColorSpace = THREE.SRGBColorSpace
  return { renderer, scene, camera, model }
}

// One picture at a time through the single renderer.
let queue: Promise<unknown> = Promise.resolve()

// A WebP of this look (PNG where the browser cannot write WebP).
export function renderPortrait(look: AvatarLook): Promise<Blob> {
  const job = queue.then(async () => {
    stage ??= build()
    const { renderer, scene, camera, model } = await stage.catch((e) => {
      stage = null
      throw e
    })
    recolorWizard(model, look)
    renderer.render(scene, camera)
    return new Promise<Blob>((resolve, reject) =>
      renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the portrait'))), 'image/webp', 0.9),
    )
  })
  queue = job.catch(() => {})
  return job
}
