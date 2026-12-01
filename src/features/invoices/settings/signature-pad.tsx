"use client";

import { useEffect, useImperativeHandle, useRef, type PointerEvent, type Ref } from "react";
import { SIGNATURE_MAX_HEIGHT, SIGNATURE_MAX_WIDTH } from "./image-tools";

type Point = { x: number; y: number };
type Stroke = Point[];

export type SignaturePadHandle = {
  clear: () => void;
  /** The drawing cropped to its strokes on a transparent background, or null while the pad is empty. */
  toCanvas: () => HTMLCanvasElement | null;
};

// Canvas cannot take a Tailwind class, so this repeats the `ink` colour token.
const INK = "#111827";
const LINE_WIDTH = 3;
const MAX_UPSCALE = 3;
const MIN_STEP = 0.8;
const PAD_HEIGHT = 240;

function paint(ctx: CanvasRenderingContext2D, strokes: Stroke[]): void {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = LINE_WIDTH;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      ctx.beginPath();
      ctx.arc(stroke[0].x, stroke[0].y, LINE_WIDTH / 2, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(stroke[0].x, stroke[0].y);
    // Curving through the midpoints turns the jagged pointer samples into a smooth pen line.
    for (let i = 1; i < stroke.length - 1; i += 1) {
      ctx.quadraticCurveTo(stroke[i].x, stroke[i].y, (stroke[i].x + stroke[i + 1].x) / 2, (stroke[i].y + stroke[i + 1].y) / 2);
    }
    const last = stroke[stroke.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
}

export function SignaturePad({
  ref,
  onInkChange,
  label,
}: {
  ref: Ref<SignaturePadHandle>;
  onInkChange: (hasInk: boolean) => void;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const strokes = useRef<Stroke[]>([]);
  const activePointer = useRef<number | null>(null);
  const width = useRef(0);
  const frame = useRef(0);

  const redraw = () => {
    frame.current = 0;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const ratio = canvas.width / (width.current || 1);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width.current, PAD_HEIGHT);
    paint(ctx, strokes.current);
  };

  const schedule = () => {
    if (frame.current === 0) frame.current = requestAnimationFrame(redraw);
  };

  const showInk = (has: boolean) => {
    if (hintRef.current) hintRef.current.hidden = has;
    onInkChange(has);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const fit = () => {
      const css = canvas.getBoundingClientRect().width;
      if (css < 1) return;
      // Strokes keep their place across the pad when the screen is turned or the window is resized.
      if (width.current > 0 && Math.abs(css - width.current) > 0.5) {
        const factor = css / width.current;
        strokes.current = strokes.current.map((stroke) => stroke.map((point) => ({ x: point.x * factor, y: point.y })));
      }
      const ratio = Math.min(window.devicePixelRatio || 1, 3);
      width.current = css;
      canvas.width = Math.round(css * ratio);
      canvas.height = Math.round(PAD_HEIGHT * ratio);
      redraw();
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear() {
      strokes.current = [];
      activePointer.current = null;
      redraw();
      showInk(false);
    },
    toCanvas() {
      const all = strokes.current.filter((stroke) => stroke.length > 0);
      if (all.length === 0) return null;
      let left = Infinity;
      let top = Infinity;
      let right = -Infinity;
      let bottom = -Infinity;
      for (const point of all.flat()) {
        left = Math.min(left, point.x);
        top = Math.min(top, point.y);
        right = Math.max(right, point.x);
        bottom = Math.max(bottom, point.y);
      }
      const minX = left - LINE_WIDTH;
      const minY = top - LINE_WIDTH;
      const boxWidth = right + LINE_WIDTH - minX;
      const boxHeight = bottom + LINE_WIDTH - minY;
      const scale = Math.min(SIGNATURE_MAX_WIDTH / boxWidth, SIGNATURE_MAX_HEIGHT / boxHeight, MAX_UPSCALE);
      const out = document.createElement("canvas");
      out.width = Math.max(1, Math.ceil(boxWidth * scale));
      out.height = Math.max(1, Math.ceil(boxHeight * scale));
      const ctx = out.getContext("2d");
      if (!ctx) return null;
      ctx.scale(scale, scale);
      ctx.translate(-minX, -minY);
      paint(ctx, all);
      return out;
    },
  }));

  const pointOf = (event: { clientX: number; clientY: number }): Point => {
    const box = canvasRef.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };

  const extend = (stroke: Stroke, point: Point) => {
    const last = stroke[stroke.length - 1];
    if (last && Math.hypot(point.x - last.x, point.y - last.y) < MIN_STEP) return;
    stroke.push(point);
  };

  const onDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (activePointer.current !== null || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    activePointer.current = event.pointerId;
    strokes.current.push([pointOf(event)]);
    showInk(true);
    schedule();
  };

  const onMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerId !== activePointer.current) return;
    const stroke = strokes.current[strokes.current.length - 1];
    if (!stroke) return;
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const sample of samples.length > 0 ? samples : [event.nativeEvent]) extend(stroke, pointOf(sample));
    schedule();
  };

  const onEnd = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.pointerId !== activePointer.current) return;
    activePointer.current = null;
    const stroke = strokes.current[strokes.current.length - 1];
    if (stroke && event.type === "pointerup") extend(stroke, pointOf(event));
    schedule();
  };

  return (
    <div className="relative overflow-hidden rounded-card border-2 border-edge bg-white">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        style={{ height: PAD_HEIGHT }}
        className="block w-full touch-none select-none [-webkit-touch-callout:none]"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onContextMenu={(event) => event.preventDefault()}
      />
      <div ref={hintRef} aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center px-4 text-center">
        <p className="text-lg text-ink-soft">Gambar tanda tangan di sini</p>
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-x-6 bottom-14 border-b border-edge" />
    </div>
  );
}
