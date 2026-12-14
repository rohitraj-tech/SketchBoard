import type { ToolSettings } from './engine/gesture';
import type { ShapeKind } from './engine/scene';

/** Preferences apply to the next gesture. Only expose properties used by the active renderer. */
export function ToolProperties({
  tool,
  settings,
  change,
}: {
  tool: ShapeKind;
  settings: ToolSettings;
  change: (value: ToolSettings) => void;
}) {
  const { ink } = settings;
  const closed = tool === 'rectangle' || tool === 'ellipse' || tool === 'diamond';
  return (
    <div className="properties tool-fields">
      <p className="caption">TOOL PROPERTIES</p>
      <h2>{tool.charAt(0).toUpperCase() + tool.slice(1)}</h2>
      {tool === 'text' && (
        <label>
          Text content
          <input
            maxLength={300}
            value={settings.text}
            onChange={(e) => change({ ...settings, text: e.target.value })}
          />
        </label>
      )}
      {tool !== 'eraser' && (
        <label>
          Stroke color
          <input
            type="color"
            value={ink.stroke}
            onChange={(e) => change({ ...settings, ink: { ...ink, stroke: e.target.value } })}
          />
        </label>
      )}
      {closed && (
        <label>
          Fill color
          <input
            type="color"
            value={ink.fill}
            onChange={(e) => change({ ...settings, ink: { ...ink, fill: e.target.value } })}
          />
        </label>
      )}
      <label>
        Stroke width · {ink.width}
        <input
          type="range"
          min="1"
          max="16"
          value={ink.width}
          onChange={(e) => change({ ...settings, ink: { ...ink, width: e.target.valueAsNumber } })}
        />
      </label>
      <label>
        Opacity · {Math.round(ink.opacity * 100)}%
        <input
          type="range"
          min="0"
          max="100"
          value={Math.round(ink.opacity * 100)}
          onChange={(e) =>
            change({ ...settings, ink: { ...ink, opacity: e.target.valueAsNumber / 100 } })
          }
        />
      </label>
    </div>
  );
}
