import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// Lazy-load TFJS and model on client
let tfLoaded = false;
async function ensureTf() {
  if (typeof window === 'undefined' || tfLoaded) return;
  const tf = await import('@tensorflow/tfjs');
  await import('@tensorflow/tfjs-backend-webgl');
  await tf.setBackend('webgl');
  await tf.ready();
  tfLoaded = true;
}

export default function Home() {
  const videoRef = useRef(null);
  const overlayRef = useRef(null);

  const [errorMsg, setErrorMsg] = useState('');
  const [devices, setDevices] = useState([]);
  const [currentDeviceId, setCurrentDeviceId] = useState('');
  const [hasFrontBack, setHasFrontBack] = useState(false);

  const [model, setModel] = useState(null);
  const [lastLandmarks, setLastLandmarks] = useState(null);
  const lastLandmarksRef = useRef(null);
  const [running, setRunning] = useState(false);

  // UI state
  const [scaleAdj, setScaleAdj] = useState(1); // user multiplier
  const [offsetY, setOffsetY] = useState(0); // px offset down/up
  const [inferenceMs, setInferenceMs] = useState(60); // throttle inference
  const [selectedIdx, setSelectedIdx] = useState(0);
  const scaleAdjRef = useRef(1);
  const offsetYRef = useRef(0);
  const selectedIdxRef = useRef(0);

  // Gallery sources: prefer public PNGs; fall back to data URLs if missing
  const dataGlasses = useMemo(() => {
    // Tiny placeholder PNG (transparent 1x1) for fallback
    const transparent1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAhMB9o5wC1sAAAAASUVORK5CYII=';
    return [
      { src: '/glasses.png', fallback: transparent1x1, label: 'عینک ۱' },
      { src: '/glasses-2.png', fallback: transparent1x1, label: 'عینک ۲' },
      { src: '/glasses-3.png', fallback: transparent1x1, label: 'عینک ۳' },
    ];
  }, []);

  const [images, setImages] = useState([]);
  const imagesRef = useRef([]);

  // Constants for overlay math
  const BASE_EYE_DIST = 160; // baseline eye distance in px relative to video size
  const RELATIVE_WIDTH = 2.2; // glasses width ~2.2x eye distance as a starting point
  const RELATIVE_HEIGHT = 0.6; // height proportion to width

  // Load images with fallback logic
  useEffect(() => {
    let isMounted = true;
    async function load() {
      const results = await Promise.all(
        dataGlasses.map((g) =>
          new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve({ ok: true, img });
            img.onerror = () => {
              const f = new Image();
              f.onload = () => resolve({ ok: false, img: f });
              f.src = g.fallback;
            };
            img.src = g.src;
          })
        )
      );
      if (!isMounted) return;
      const imgs = results.map((r) => r.img);
      setImages(imgs);
      imagesRef.current = imgs;
    }
    load();
    return () => {
      isMounted = false;
    };
  }, [dataGlasses]);

  // Setup camera
  const startStream = useCallback(async (deviceIdOrFacing) => {
    setErrorMsg('');
    try {
      const constraints = deviceIdOrFacing && deviceIdOrFacing.startsWith('device:')
        ? { video: { deviceId: { exact: deviceIdOrFacing.slice(7) } } }
        : { video: { facingMode: deviceIdOrFacing || 'user' } };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      // Resize overlay canvas to video size (once metadata available)
      await new Promise((res) => {
        if (!videoRef.current) return res();
        const v = videoRef.current;
        if (v.readyState >= 2) return res();
        v.onloadedmetadata = () => res();
      });
      if (overlayRef.current && videoRef.current) {
        overlayRef.current.width = videoRef.current.videoWidth;
        overlayRef.current.height = videoRef.current.videoHeight;
      }
      return true;
    } catch (e) {
      console.error(e);
      setErrorMsg('دسترسی به دوربین ممکن نشد. لطفاً اجازه دسترسی را بدهید یا از مرورگر دیگری استفاده کنید.');
      return false;
    }
  }, []);

  // Enumerate devices
  const refreshDevices = useCallback(async () => {
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const vids = devs.filter((d) => d.kind === 'videoinput');
      setDevices(vids);
      setHasFrontBack(vids.length >= 2);
      if (!currentDeviceId && vids[0]) setCurrentDeviceId(vids[0].deviceId);
    } catch (e) {
      // ignore
    }
  }, [currentDeviceId]);

  // Load model
  useEffect(() => {
    let live = true;
    (async () => {
      await ensureTf();
      const fld = await import('@tensorflow-models/face-landmarks-detection');
      // Prefer createDetector API to avoid load() shape differences across versions
      const loaded = await fld.createDetector(fld.SupportedModels.MediaPipeFaceMesh, {
        runtime: 'tfjs',
        refineLandmarks: true,
        maxFaces: 1,
      });
      if (!live) return;
      setModel(loaded);
    })();
    return () => {
      live = false;
    };
  }, []);

  // Sync refs for fast loop reads without re-binding the loop
  useEffect(() => { scaleAdjRef.current = scaleAdj; }, [scaleAdj]);
  useEffect(() => { offsetYRef.current = offsetY; }, [offsetY]);
  useEffect(() => { selectedIdxRef.current = selectedIdx; }, [selectedIdx]);
  useEffect(() => { lastLandmarksRef.current = lastLandmarks; }, [lastLandmarks]);

  // Start camera on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!('mediaDevices' in navigator)) {
        setErrorMsg('مرورگر شما از دوربین پشتیبانی نمی‌کند. لطفاً مرورگر دیگری امتحان کنید.');
        return;
      }
      await startStream('user');
      await refreshDevices();
      if (!cancelled) setRunning(true);
    })();
    return () => {
      cancelled = true;
      // Stop tracks
      if (videoRef.current && videoRef.current.srcObject) {
        const tracks = videoRef.current.srcObject.getTracks?.() || [];
        tracks.forEach((t) => t.stop());
      }
    };
  }, [startStream, refreshDevices]);

  // RAF loop with throttled inference
  useEffect(() => {
    let rafId = 0;
    let lastInfer = 0;
    let destroyed = false;

    const loop = async (t) => {
      if (destroyed) return;
      const canvas = overlayRef.current;
      const video = videoRef.current;
      if (!canvas || !video) {
        rafId = requestAnimationFrame(loop);
        return;
      }
      const ctx = canvas.getContext('2d');
      // Clear overlay
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Run inference at most every inferenceMs
      if (running && model && (t - lastInfer) >= inferenceMs) {
        lastInfer = t;
        try {
          // Detector API: estimateFaces(input, { flipHorizontal })
          const faces = await model.estimateFaces(video, { flipHorizontal: true });
          if (faces && faces[0] && faces[0].keypoints) {
            const kps = faces[0].keypoints;
            lastLandmarksRef.current = kps;
            setLastLandmarks(kps);
          }
        } catch (e) {
          // swallow transient errors
        }
      }

      // Draw overlay from last landmarks (use refs to avoid re-binding the loop)
      const kps = lastLandmarksRef.current;
      const imgs = imagesRef.current;
      const idx = selectedIdxRef.current;
      const sAdj = scaleAdjRef.current;
      const offY = offsetYRef.current;
      const img = imgs && imgs[idx];
      if (kps) {
        if (img && img.naturalWidth > 1 && img.naturalHeight > 1) {
          drawGlasses(ctx, kps, img, {
            baseEyeDist: BASE_EYE_DIST,
            relWidth: RELATIVE_WIDTH,
            relHeight: RELATIVE_HEIGHT,
            scaleAdj: sAdj,
            offsetY: offY
          });
        } else {
          // Debug fallback: draw a simple line between eyes to verify tracking
          const r = kps[33];
          const l = kps[263];
          if (r && l) {
            ctx.save();
            ctx.strokeStyle = '#00c2a8';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(r.x, r.y);
            ctx.lineTo(l.x, l.y);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
    };
  }, [model, running, inferenceMs]);

  const handleSwitchCamera = useCallback(async () => {
    // If multiple cameras, toggle by facingMode fallback to specific device
    if (hasFrontBack) {
      const usingUser = videoRef.current?.srcObject?.getVideoTracks?.()[0]?.getSettings?.().facingMode !== 'environment';
      await startStream(usingUser ? 'environment' : 'user');
      await refreshDevices();
      return;
    }
    // If not, and multiple inputs exist, cycle deviceId
    if (devices.length > 1) {
      const idx = devices.findIndex((d) => d.deviceId === currentDeviceId);
      const next = devices[(idx + 1) % devices.length];
      setCurrentDeviceId(next.deviceId);
      await startStream('device:' + next.deviceId);
    }
  }, [hasFrontBack, devices, currentDeviceId, startStream, refreshDevices]);

  const handleSnapshot = useCallback(async () => {
    const video = videoRef.current;
    if (!video) return;
    const w = video.videoWidth;
    const h = video.videoHeight;
    const snap = document.createElement('canvas');
    snap.width = w;
    snap.height = h;
    const sctx = snap.getContext('2d');

    // Draw mirrored video
    sctx.save();
    sctx.translate(w, 0);
    sctx.scale(-1, 1);
    sctx.drawImage(video, 0, 0, w, h);
    sctx.restore();

    // Re-draw glasses using the same math so it matches the mirrored video
    if (lastLandmarks && images[selectedIdx]) {
      drawGlasses(sctx, lastLandmarks, images[selectedIdx], {
        baseEyeDist: BASE_EYE_DIST,
        relWidth: RELATIVE_WIDTH,
        relHeight: RELATIVE_HEIGHT,
        scaleAdj,
        offsetY
      });
    }

    const url = snap.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `عکس-عینک.png`;
    a.click();
  }, [lastLandmarks, images, selectedIdx, scaleAdj, offsetY]);

  return (
    <div className="container">
      <header className="header" role="banner">
        <div className="title" aria-label="آزمایش عینک">آزمایش عینک</div>
        <div className="hint">نسخه نمایشی موبایلی</div>
      </header>
      <main className="content" role="main">
        <section className="stage" aria-label="پیش‌نمایش دوربین">
          <video
            ref={videoRef}
            className="video"
            playsInline
            muted
            aria-label="ویدیو دوربین سلفی"
            autoPlay
          />
          <canvas ref={overlayRef} className="overlay" aria-hidden="true" />
        </section>

        {errorMsg ? (
          <div role="alert" className="hint">{errorMsg}</div>
        ) : (
          <div className="hint">برای بهترین نتیجه، صورت خود را در مرکز تصویر نگه دارید.</div>
        )}

        <div className="controls" aria-label="کنترل‌ها">
          <button onClick={handleSwitchCamera} aria-label="تعویض دوربین">
            تعویض دوربین
          </button>
          <button onClick={handleSnapshot} aria-label="ذخیره عکس">
            ذخیره عکس
          </button>
          <select
            aria-label="انتخاب عینک"
            value={selectedIdx}
            onChange={(e) => setSelectedIdx(Number(e.target.value))}
            style={{ gridColumn: '1 / span 2' }}
          >
            {dataGlasses.map((g, i) => (
              <option key={i} value={i}>{g.label}</option>
            ))}
          </select>
        </div>

        <div className="sliders" aria-label="تنظیمات دقیق">
          <div className="sliderRow">
            <span>اندازه</span>
            <input
              type="range"
              min="0.6"
              max="1.6"
              step="0.02"
              value={scaleAdj}
              onChange={(e) => setScaleAdj(parseFloat(e.target.value))}
              aria-label="اندازه عینک"
            />
            <span>{scaleAdj.toFixed(2)}×</span>
          </div>

          <div className="sliderRow">
            <span>ارتفاع</span>
            <input
              type="range"
              min="-120"
              max="120"
              step="1"
              value={offsetY}
              onChange={(e) => setOffsetY(parseInt(e.target.value, 10))}
              aria-label="جابه‌جایی عمودی"
            />
            <span>{offsetY}px</span>
          </div>

          <div className="sliderRow">
            <span>مدل</span>
            <input
              type="range"
              min="30"
              max="200"
              step="5"
              value={inferenceMs}
              onChange={(e) => setInferenceMs(parseInt(e.target.value, 10))}
              aria-label="فاصله استنتاج (میلی‌ثانیه)"
            />
            <span>{inferenceMs}ms</span>
          </div>
        </div>

        <div className="gallery" aria-label="گالری عینک‌ها">
          {images.map((img, i) => (
            <button
              key={i}
              className={`thumb ${i === selectedIdx ? 'active' : ''}`}
              onClick={() => setSelectedIdx(i)}
              aria-label={`انتخاب ${dataGlasses[i]?.label || 'عینک'}`}
            >
              {/* show thumbnail */}
              <img src={img.src} alt={dataGlasses[i]?.label || 'عینک'} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            </button>
          ))}
        </div>

        <p className="footerNote">
          برای iOS باید از HTTPS استفاده شود و دسترسی دوربین را اجازه دهید.
        </p>
      </main>
    </div>
  );
}

// Overlay math and drawing
function drawGlasses(ctx, keypoints, image, opts) {
  const { baseEyeDist, relWidth, relHeight, scaleAdj, offsetY } = opts;
  // Choose two eye corner points from MediaPipe FaceMesh indices:
  // 33 (right eye outer), 263 (left eye outer) when flipHorizontal=true yields mirrored coordinates.
  const rightEye = keypoints[33];
  const leftEye = keypoints[263];
  if (!rightEye || !leftEye) return;

  const x1 = rightEye.x;
  const y1 = rightEye.y;
  const x2 = leftEye.x;
  const y2 = leftEye.y;

  // Anchor at midpoint between outer eye corners
  const anchorX = (x1 + x2) / 2;
  const anchorY = (y1 + y2) / 2;

  // Eye distance and rotation angle
  const dx = x2 - x1;
  const dy = y2 - y1;
  const eyeDist = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx); // radians, rotated to align glasses with eye line

  // Scale relative to baseline
  const baseScale = eyeDist / baseEyeDist;
  const scale = baseScale * (scaleAdj || 1);

  const targetWidth = eyeDist * relWidth * (scaleAdj || 1) * (baseEyeDist / baseEyeDist);
  const targetHeight = targetWidth * relHeight;

  ctx.save();
  // Translate to anchor point, apply user vertical offset, rotate by face angle
  ctx.translate(anchorX, anchorY + (offsetY || 0));
  ctx.rotate(angle);
  // Draw centered on anchor
  ctx.drawImage(
    image,
    -targetWidth / 2,
    -targetHeight / 2,
    targetWidth,
    targetHeight
  );
  ctx.restore();
}
