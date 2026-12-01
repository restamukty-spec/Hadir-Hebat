import React, { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeCanvasProps {
  value: string;
  height?: number;
  width?: number;
  className?: string;
}

export const BarcodeCanvas: React.FC<BarcodeCanvasProps> = ({
  value,
  height = 52,
  width = 1.8,
  className = '',
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, value, {
        format: 'CODE128',
        width,
        height,
        displayValue: true,
        fontSize: 13,
        font: 'JetBrains Mono, monospace',
        margin: 6,
        background: '#FFFFFF',
        lineColor: '#141E1B',
      });
    } catch {
      // Ignore invalid barcode characters
    }
  }, [value, height, width]);

  if (!value) return null;
  return (
    <div className={`inline-flex items-center justify-center rounded-xl bg-white p-2 border border-[#E3ECE7] ${className}`}>
      <svg ref={svgRef} className="max-w-full h-auto" />
    </div>
  );
};
