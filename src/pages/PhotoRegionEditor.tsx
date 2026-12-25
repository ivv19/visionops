import { useRef, useState } from "react";
import type { PointerEvent } from "react";
import { ScanLine, X } from "lucide-react";
import { isPhotoRegion } from "../features/photoRegion";
import type { PhotoRegion } from "../features/photoRegion";
import "./PhotoRegionEditor.css";

const fractionUnits = 10_000;

type Point = { x: number; y: number };

function pointInPicture(event: PointerEvent<HTMLDivElement>): Point {
  const bounds = event.currentTarget.getBoundingClientRect();
  const toUnits = (position: number, length: number) =>
    length
      ? Math.round(Math.max(0, Math.min(1, position / length)) * fractionUnits)
      : 0;
  return {
    x: toUnits(event.clientX - bounds.left, bounds.width),
    y: toUnits(event.clientY - bounds.top, bounds.height),
  };
}

function regionBetween(start: Point, end: Point): PhotoRegion {
  return {
    x: Math.min(start.x, end.x) / fractionUnits,
    y: Math.min(start.y, end.y) / fractionUnits,
    width: Math.abs(start.x - end.x) / fractionUnits,
    height: Math.abs(start.y - end.y) / fractionUnits,
  };
}

function RegionOutline({ region }: { region?: PhotoRegion }) {
  return (
    region && (
      <div
        className="vb-region-outline"
        style={{
          left: `${region.x * 100}%`,
          top: `${region.y * 100}%`,
          width: `${region.width * 100}%`,
          height: `${region.height * 100}%`,
        }}
      />
    )
  );
}

function EditablePhotoRegionOverlay({
  region,
  onChange,
}: {
  region?: PhotoRegion;
  onChange: (region: PhotoRegion) => void;
}) {
  const drag = useRef<{ pointerId: number; start: Point }>(null);
  const [preview, setPreview] = useState<PhotoRegion>();

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return;
    const point = pointInPicture(event);
    drag.current = { pointerId: event.pointerId, start: point };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setPreview(regionBetween(point, point));
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (current?.pointerId === event.pointerId) {
      setPreview(regionBetween(current.start, pointInPicture(event)));
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setPreview(undefined);
    if (event.type !== "pointerup") return;

    const candidate = regionBetween(current.start, pointInPicture(event));
    if (isPhotoRegion(candidate)) onChange(candidate);
  }

  return (
    <div
      className="vb-region-overlay vb-region-editing"
      aria-hidden="true"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={finish}
    >
      <RegionOutline region={preview ?? region} />
    </div>
  );
}

export function PhotoRegionOverlay({
  region,
  editing = false,
  onChange,
}: {
  region?: PhotoRegion;
  editing?: boolean;
  onChange: (region: PhotoRegion) => void;
}) {
  if (editing)
    return <EditablePhotoRegionOverlay region={region} onChange={onChange} />;

  return (
    region && (
      <div className="vb-region-overlay" aria-hidden="true">
        <RegionOutline region={region} />
      </div>
    )
  );
}

const fields = [
  { key: "x", label: "左侧位置", min: 0, max: 99 },
  { key: "y", label: "顶部位置", min: 0, max: 99 },
  { key: "width", label: "宽度", min: 1, max: 100 },
  { key: "height", label: "高度", min: 1, max: 100 },
] as const;

type RegionFields = Record<keyof PhotoRegion, string>;

function fieldValues(region?: PhotoRegion): RegionFields {
  const percent = (value?: number) =>
    value === undefined ? "" : String(Number((value * 100).toFixed(2)));
  return {
    x: percent(region?.x),
    y: percent(region?.y),
    width: percent(region?.width),
    height: percent(region?.height),
  };
}

function regionFromFields(values: RegionFields): PhotoRegion | undefined {
  if (fields.some(({ key }) => values[key] === "")) return;

  const region = {
    x: Number(values.x) / 100,
    y: Number(values.y) / 100,
    width: Number(values.width) / 100,
    height: Number(values.height) / 100,
  };
  return isPhotoRegion(region) ? region : undefined;
}

export function PhotoRegionControls({
  forText,
  region,
  onChange,
  onApply,
  onCancel,
}: {
  forText?: boolean;
  region?: PhotoRegion;
  onChange: (region: PhotoRegion) => void;
  onApply: (region: PhotoRegion) => void;
  onCancel: () => void;
}) {
  const [uncommitted, setUncommitted] = useState<{
    source?: PhotoRegion;
    values: RegionFields;
  }>();
  const typed =
    uncommitted?.source === region ? uncommitted?.values : undefined;
  const current = typed ?? fieldValues(region);
  const candidate = regionFromFields(current);

  function changeField(key: keyof RegionFields, value: string) {
    const values = { ...current, [key]: value };
    const next = regionFromFields(values);
    if (next) {
      setUncommitted(undefined);
      onChange(next);
    } else {
      setUncommitted({ source: region, values });
    }
  }

  return (
    <form
      className="vb-region-controls"
      aria-label="框选区域"
      onSubmit={(event) => {
        event.preventDefault();
        if (candidate) onApply(candidate);
      }}
    >
      <div className="vb-region-fields">
        {fields.map(({ key, label, min, max }) => (
          <label className="vb-region-field" key={key}>
            <span>{label} (%)</span>
            <input
              type="number"
              inputMode="decimal"
              min={min}
              max={max}
              step="any"
              value={current[key]}
              onChange={(event) => changeField(key, event.currentTarget.value)}
            />
          </label>
        ))}
      </div>
      {typed && !candidate && (
        <p className="vb-region-validation" role="status">
          区域宽高至少为 1%，且边界须在照片内。
        </p>
      )}
      <div className="vb-region-actions">
        <button
          type="submit"
          className="vb-button vb-primary"
          disabled={!candidate}
        >
          <ScanLine size={16} aria-hidden="true" />{" "}
          {forText ? "识别选中单行" : "测量区域"}
        </button>
        <button type="button" className="vb-button" onClick={onCancel}>
          <X size={16} aria-hidden="true" /> 取消框选
        </button>
      </div>
    </form>
  );
}
