import React, { memo, useEffect, useRef } from "react";

/**
 * Draws the orange document-border overlay. Deliberately does NOT use a
 * requestAnimationFrame loop - it only redraws when `quad` changes
 * (typically every ~280ms from the detection interval), and it only
 * resizes the backing canvas when the container itself resizes.
 */
function OverlayCanvas({ quad, sourceWidth, sourceHeight }) {
  const canvasRef = useRef(null);
  const sizeRef = useRef({ w: 0, h: 0 });

  // Keep the canvas's pixel buffer in sync with its displayed CSS size,
  // but only when that size actually changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w !== sizeRef.current.w || h !== sizeRef.current.h) {
        canvas.width = w;
        canvas.height = h;
        sizeRef.current = { w, h };
        draw(); // redraw immediately at the new size
      }
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function draw() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!quad) {
      ctx.fillStyle = "rgba(0,0,0,0.2)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const sx = canvas.width / sourceWidth;
    const sy = canvas.height / sourceHeight;

    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,165,0,0.95)";
    ctx.fillStyle = "rgba(255,165,0,0.12)";
    ctx.beginPath();
    quad.forEach((p, i) => {
      const x = p.x * sx;
      const y = p.y * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "rgba(255,165,0,1)";
    quad.forEach((p) => {
      const x = p.x * sx;
      const y = p.y * sy;
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Redraw only when the quad reference changes.
  useEffect(() => {
    draw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quad]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none"
      aria-hidden="true"
    />
  );
}

export default memo(OverlayCanvas);
