<!--
	3D-аватар (SPEC 12.4): модель GLB с мимикой ARKit (например, из Avaturn), Three.js в браузере.
	Тот же интерфейс, что у 2D-аватара: level — громкость 0..1, mode — 'idle' | 'thinking' | 'speaking' | 'listening',
	плюс shapes — формы рта по звуку { aa, ee, ih, oh, ou } (lipsync.js).
	Кадр — голова и плечи; руки из T-позы опускаются вниз. Моргает, «дышит», в «думает» смотрит вверх,
	в «слушает» наклоняет голову. Не загрузилось — onfail(), и страница показывает 2D.
	Three.js подгружается только здесь, остальные страницы его не качают.
-->
<script>
	import { onMount } from 'svelte';
	import { loadAvatar } from '$lib/avatar-cache.js';

	let { level = 0, shapes = null, mode = 'idle', src = '/api/avatar', onfail = () => {} } = $props();

	let box;
	let canvas;
	let progress = $state(0);
	let ready = $state(false);

	onMount(() => {
		let alive = true;
		let raf = 0;
		let cleanup = () => {};

		(async () => {
			const THREE = await import('three');
			const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
			const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
			const { clone } = await import('three/examples/jsm/utils/SkeletonUtils.js');
			if (!alive) return;

			const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
			renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
			renderer.toneMapping = THREE.ACESFilmicToneMapping;
			const scene = new THREE.Scene();
			const pmrem = new THREE.PMREMGenerator(renderer);
			const roomEnv = new RoomEnvironment();
			const envRT = pmrem.fromScene(roomEnv, 0.04);
			scene.environment = envRT.texture;
			roomEnv.dispose();
			pmrem.dispose();
			scene.environmentIntensity = 0.9;
			const camera = new THREE.PerspectiveCamera(22, 1, 0.05, 20);
			scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, 0.8));
			const key = new THREE.DirectionalLight(0xfff2e0, 1.4);
			key.position.set(0.6, 1.6, 1.4);
			scene.add(key);

			// Файл — из хранилища телефона, модель — из памяти (avatar-cache.js); у каждого показа своя копия
			const gltf = await loadAvatar(src, GLTFLoader, (p) => (progress = p));
			if (!alive) return;
			const model = clone(gltf.scene);
			scene.add(model);
			model.updateMatrixWorld(true);

			// Мимика: все сетки с формами лица; имена ARKit без приставок, в нижнем регистре
			const morphs = [];
			model.traverse((o) => {
				if (o.isMesh && o.morphTargetDictionary) {
					o.frustumCulled = false;
					const idx = {};
					for (const [name, i] of Object.entries(o.morphTargetDictionary)) idx[name.split('.').pop().toLowerCase()] = i;
					morphs.push({ mesh: o, idx });
				}
			});
			const cur = {};
			const setMorph = (name, target, speed = 0.45) => {
				const k = name.toLowerCase();
				const v = (cur[k] ?? 0) + (target - (cur[k] ?? 0)) * speed;
				cur[k] = v;
				for (const m of morphs) {
					const i = m.idx[k];
					if (i != null) m.mesh.morphTargetInfluences[i] = v;
				}
			};

			const bone = (...names) => {
				for (const n of names) {
					const b = model.getObjectByName(n);
					if (b) return b;
				}
				let found = null;
				model.traverse((o) => {
					if (!found && o.isBone && names.some((n) => o.name.toLowerCase().endsWith(n.toLowerCase()))) found = o;
				});
				return found;
			};

			// Руки из T-позы — вниз и чуть в стороны (в мировых координатах, оси костей у моделей разные)
			const lowerArm = (upper, lower, side) => {
				if (!upper || !lower) return;
				const a = new THREE.Vector3().setFromMatrixPosition(upper.matrixWorld);
				const b = new THREE.Vector3().setFromMatrixPosition(lower.matrixWorld);
				const dir = b.sub(a).normalize();
				const want = new THREE.Vector3(0.28 * side, -1, 0.05).normalize();
				const q = new THREE.Quaternion().setFromUnitVectors(dir, want);
				const parentQ = new THREE.Quaternion();
				upper.parent.getWorldQuaternion(parentQ);
				const worldQ = new THREE.Quaternion();
				upper.getWorldQuaternion(worldQ);
				upper.quaternion.copy(parentQ.invert().multiply(q.multiply(worldQ)));
				model.updateMatrixWorld(true);
			};
			lowerArm(bone('LeftArm', 'LeftUpperArm'), bone('LeftForeArm', 'LeftLowerArm'), 1);
			lowerArm(bone('RightArm', 'RightUpperArm'), bone('RightForeArm', 'RightLowerArm'), -1);

			// Кадр: голова и плечи, смотрим в лицо (модели glTF смотрят вдоль +Z)
			const head = bone('Head');
			const neck = bone('Neck');
			const headPos = new THREE.Vector3();
			if (head) head.getWorldPosition(headPos);
			else new THREE.Box3().setFromObject(model).getCenter(headPos);
			const face = headPos.clone().add(new THREE.Vector3(0, 0.06, 0));
			camera.position.set(face.x, face.y + 0.01, face.z + 0.95);
			camera.lookAt(face.x, face.y - 0.03, face.z);
			const headBase = head ? head.rotation.clone() : null;
			const neckBase = neck ? neck.rotation.clone() : null;

			const resize = () => {
				const w = box.clientWidth;
				const h = box.clientHeight;
				renderer.setSize(w, h, false);
				camera.aspect = w / h;
				camera.updateProjectionMatrix();
			};
			const ro = new ResizeObserver(resize);
			ro.observe(box);
			resize();
			ready = true;

			let nextBlink = performance.now() + 2500;
			const clock = new THREE.Clock();
			const frame = () => {
				const t = clock.getElapsedTime();
				const now = performance.now();

				// Моргание
				let blink = 0;
				if (now > nextBlink) {
					const p = (now - nextBlink) / 160;
					blink = p < 1 ? Math.sin(p * Math.PI) : 0;
					if (p >= 1) nextBlink = now + 2500 + Math.random() * 3500;
				}
				blink = Math.max(0.12, blink);
				setMorph('eyeBlinkLeft', blink, 1);
				setMorph('eyeBlinkRight', blink, 1);

				// Взгляд и брови
				const thinking = mode === 'thinking';
				const listening = mode === 'listening';
				setMorph('eyeLookUpLeft', thinking ? 0.55 : 0, 0.1);
				setMorph('eyeLookUpRight', thinking ? 0.55 : 0, 0.1);
				setMorph('browInnerUp', thinking ? 0.35 : listening ? 0.2 : 0, 0.1);

				// Рот: формы по звуку → мимика ARKit
				const s = mode === 'speaking' ? shapes : null;
				const lv = mode === 'speaking' ? level : 0;
				const aa = s?.aa ?? lv;
				const ee = s?.ee ?? 0;
				const ih = s?.ih ?? 0;
				const oh = s?.oh ?? 0;
				const ou = s?.ou ?? 0;
				setMorph('jawOpen', Math.min(0.75, 0.6 * aa + 0.4 * oh + 0.22 * ee + 0.16 * ih + 0.12 * ou));
				setMorph('mouthFunnel', 0.6 * oh + 0.35 * ou);
				setMorph('mouthPucker', 0.75 * ou + 0.2 * oh);
				setMorph('mouthStretchLeft', 0.45 * ee + 0.35 * ih);
				setMorph('mouthStretchRight', 0.45 * ee + 0.35 * ih);
				const smile = (listening ? 0.25 : 0.12) + 0.15 * ee;
				setMorph('mouthSmileLeft', smile, 0.1);
				setMorph('mouthSmileRight', smile, 0.1);

				// Голова: лёгкое покачивание, «думает» — чуть вверх, «слушает» — наклон
				if (head && headBase) {
					head.rotation.x = headBase.x + Math.sin(t * 0.7) * 0.02 - (thinking ? 0.06 : 0) + (mode === 'speaking' ? (lv - 0.3) * 0.04 : 0);
					head.rotation.y = headBase.y + Math.sin(t * 0.43) * 0.04;
					head.rotation.z = headBase.z + Math.sin(t * 0.31) * 0.015 + (listening ? 0.1 : 0);
				}
				if (neck && neckBase) neck.rotation.x = neckBase.x + Math.sin(t * 1.1) * 0.008; // дыхание

				renderer.render(scene, camera);
				raf = requestAnimationFrame(frame);
			};
			frame();

			cleanup = () => {
				ro.disconnect();
				envRT.dispose();
				renderer.dispose();
			};
		})().catch((e) => {
			console.error('[avatar3d]', e);
			if (alive) onfail(e);
		});

		return () => {
			alive = false;
			cancelAnimationFrame(raf);
			cleanup();
		};
	});
</script>

<div class="a3d" bind:this={box}>
	<canvas bind:this={canvas} aria-label="Аватар-собеседник"></canvas>
	{#if !ready}<div class="loading"><div class="skeleton sk"></div><span class="small muted lt">готовлю лицо…{progress ? ` ${progress}%` : ''}</span></div>{/if}
</div>

<style>
	.a3d {
		position: relative;
		width: 100%;
		height: 100%;
	}
	canvas {
		width: 100%;
		height: 100%;
		display: block;
	}
	.loading {
		position: absolute;
		inset: 0;
	}
	.sk {
		position: absolute;
		inset: 0;
		border-radius: 0;
	}
	.lt {
		position: absolute;
		left: 16px;
		bottom: 12px;
	}
</style>
