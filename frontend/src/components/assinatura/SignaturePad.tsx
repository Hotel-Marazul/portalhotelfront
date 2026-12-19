"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { fitInto } from "./assinatura-data";

export interface SignaturePadHandle {
  clear: () => void;
  /** PNG 600×200 com fundo branco: o tamanho não depende da tela do celular. */
  toPng: () => string;
}

interface SignaturePadProps {
  onInkChange: (hasInk: boolean) => void;
  disabled?: boolean;
}

// Traço mínimo para valer como assinatura (um toque solto não conta).
const MIN_POINTS = 12;

const SignaturePad = forwardRef<SignaturePadHandle, SignaturePadProps>(function SignaturePad({ onInkChange, disabled }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const points = useRef(0);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.lineWidth = 2.4;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#16324f";
  }, []);

  function position(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function clear() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.restore();
    points.current = 0;
    setEmpty(true);
    onInkChange(false);
  }

  useImperativeHandle(ref, () => ({
    clear,
    toPng() {
      const canvas = canvasRef.current;
      const out = document.createElement("canvas");
      out.width = 600;
      out.height = 200;
      const context = out.getContext("2d");
      if (!canvas || !context) return "";
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, out.width, out.height);
      const { scale, dx, dy } = fitInto(canvas.width, canvas.height);
      context.drawImage(canvas, dx, dy, canvas.width * scale, canvas.height * scale);
      return out.toDataURL("image/png");
    }
  }));

  return (
    <div className="relative rounded-[14px] border-[1.5px] border-dashed border-[#b9c3c8] bg-[#fbfcfd]">
      <canvas
        ref={canvasRef}
        aria-label="Quadro de assinatura. Assine com o dedo."
        className="block h-[160px] w-full cursor-crosshair touch-none"
        onPointerDown={(event) => {
          if (disabled) return;
          drawing.current = true;
          last.current = position(event);
          event.currentTarget.setPointerCapture(event.pointerId);
          setEmpty(false);
        }}
        onPointerMove={(event) => {
          if (!drawing.current || !last.current) return;
          const context = event.currentTarget.getContext("2d");
          const point = position(event);
          context?.beginPath();
          context?.moveTo(last.current.x, last.current.y);
          context?.lineTo(point.x, point.y);
          context?.stroke();
          last.current = point;
          points.current += 1;
          if (points.current === MIN_POINTS) onInkChange(true);
        }}
        onPointerUp={() => { drawing.current = false; }}
        onPointerCancel={() => { drawing.current = false; }}
      />
      <div aria-hidden="true" className="pointer-events-none absolute right-4 bottom-9 left-4 border-t border-[#c9d1d5]" />
      {empty && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center text-[13px] text-[#9aa6ab]">
          Assine aqui com o dedo
        </div>
      )}
    </div>
  );
});

export default SignaturePad;
