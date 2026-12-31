'use client';

import { useEffect, useRef, useState } from 'react';

// Mesh built by scripts/hero-scene.py. Drawn with raw WebGL to keep the hero
// free of a 3D library.
const MODEL_URL = '/assets/models/hero-scene.bin';
const STRIDE = 8;

// Indexed by the material ids in hero-scene.py: [CSS color, opacity over sky].
const PALETTE: [string, number][] = [
  ['--color-kapwa-brand-500', 0.55], // far ridge
  ['--color-kapwa-brand-700', 1], // near ridge
  ['--ab-paddy-600', 1],
  ['--ab-paddy-400', 1],
  ['--ab-river-300', 1],
  ['--ab-gold-400', 1], // sun
];
const SKY = '--color-kapwa-brand-800';

const VERTEX_SHADER = `
  attribute vec3 position;
  attribute vec2 surface;
  uniform vec2 look;
  uniform vec3 palette[${PALETTE.length}];
  varying vec3 color;
  void main() {
    vec3 p = position / 4.0;
    // Shear by depth: nearer layers travel further than distant ones.
    vec2 screen = p.xy + look * p.z * vec2(0.16, 0.07);
    gl_Position = vec4(screen.x / 720.0, screen.y / 110.0 - 1.0, -p.z / 1000.0, 1.0);
    color = palette[int(surface.x)] * (surface.y / 128.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 color;
  void main() {
    gl_FragColor = vec4(color, 1.0);
  }
`;

// Resolves any CSS color syntax to RGB by painting it on a 1px canvas.
function readPalette(): Float32Array {
  const styles = getComputedStyle(document.documentElement);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const rgb = (name: string) => {
    ctx.fillStyle = styles.getPropertyValue(name).trim() || '#000';
    ctx.fillRect(0, 0, 1, 1);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) => v / 255);
  };
  const sky = rgb(SKY);
  return new Float32Array(
    PALETTE.flatMap(([name, alpha]) => rgb(name).map((v, i) => sky[i] + (v - sky[i]) * alpha))
  );
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/**
 * 3D version of the hero landscape that follows the cursor. Also publishes
 * --look-x / --look-y (-1..1) on the parent section so CSS can tilt the logo.
 * Until it draws (or without WebGL) the flat SVG passed as children shows.
 */
export default function HeroScene({ children }: { children: React.ReactNode }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const hero = canvas?.parentElement;
    const gl = canvas?.getContext('webgl', { antialias: true });
    if (!canvas || !hero || !gl) return;

    const abort = new AbortController();
    const { signal } = abort;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const target = { x: 0, y: 0 };
    const look = { x: 0, y: 0 };
    let frame = 0;
    let vertexCount = 0;
    let lookUniform: WebGLUniformLocation | null = null;

    const draw = () => {
      frame = 0;
      look.x += (target.x - look.x) * 0.08;
      look.y += (target.y - look.y) * 0.08;
      hero.style.setProperty('--look-x', look.x.toFixed(4));
      hero.style.setProperty('--look-y', look.y.toFixed(4));
      if (vertexCount) {
        gl.uniform2f(lookUniform, look.x, look.y);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, vertexCount);
      }
      // Stop looping once settled, so an idle page costs nothing.
      if (Math.abs(target.x - look.x) + Math.abs(target.y - look.y) > 0.001) schedule();
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(draw);
    };

    window.addEventListener(
      'pointermove',
      (event) => {
        if (still.matches) return;
        target.x = (event.clientX / window.innerWidth) * 2 - 1;
        target.y = 1 - (event.clientY / window.innerHeight) * 2;
        schedule();
      },
      { signal, passive: true }
    );

    const resize = new ResizeObserver(() => {
      const scale = Math.min(window.devicePixelRatio, 2);
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
      schedule();
    });

    fetch(MODEL_URL, { signal })
      .then((response) => {
        if (!response.ok) throw new Error(`${MODEL_URL}: ${response.status}`);
        return response.arrayBuffer();
      })
      .then((mesh) => {
        const program = createProgram(gl);
        if (!program) return;
        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
        const position = gl.getAttribLocation(program, 'position');
        const surface = gl.getAttribLocation(program, 'surface');
        gl.enableVertexAttribArray(position);
        gl.vertexAttribPointer(position, 3, gl.SHORT, false, STRIDE, 0);
        gl.enableVertexAttribArray(surface);
        gl.vertexAttribPointer(surface, 2, gl.UNSIGNED_BYTE, false, STRIDE, 6);
        gl.uniform3fv(gl.getUniformLocation(program, 'palette'), readPalette());
        lookUniform = gl.getUniformLocation(program, 'look');
        gl.enable(gl.DEPTH_TEST);
        vertexCount = mesh.byteLength / STRIDE;
        resize.observe(canvas);
        setReady(true);
      })
      .catch((error) => {
        if (!signal.aborted) console.error(error);
      });

    return () => {
      abort.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <>
      {!ready && children}
      <canvas
        ref={canvasRef}
        className="portal-hero-scene"
        aria-hidden="true"
        style={ready ? undefined : { visibility: 'hidden' }}
      />
    </>
  );
}
