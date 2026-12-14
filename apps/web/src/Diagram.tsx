import { Compass, Diamond, Flag, Layers3 } from 'lucide-react';
import { branches } from './useBoard';
import type { Camera } from './engine/navigation';

const symbols = [Compass, Diamond, Flag] as const;

/** A selectable starter map. Connectors share the nodes' coordinate space so zoom scales both together. */
export function Diagram({
  title,
  selected,
  onSelect,
  camera,
}: {
  title: string;
  selected: string | null;
  onSelect: (name: string) => void;
  camera: Camera;
}) {
  return (
    <div className="map-frame">
      <div
        className="map"
        style={{ scale: String(camera.scale), translate: `${camera.pan.x}px ${camera.pan.y}px` }}
      >
        <div className="map-heading">
          <p>
            FIG. 01 <span>/</span> STRATEGY MAP
          </p>
          <h1>Launch blueprint</h1>
        </div>
        <div className="graph">
          <div className="wires" aria-hidden="true">
            <i />
            <i />
            <i />
          </div>
          <button
            className="hub"
            aria-pressed={selected === 'root'}
            onClick={() => onSelect('root')}
          >
            <Layers3 size={22} />
            <span>{title}</span>
          </button>
          <div className="branches">
            {branches.map((branch, index) => {
              const Symbol = symbols[index] ?? Flag;
              return (
                <button
                  key={branch.name}
                  className={'node ' + branch.tone}
                  aria-pressed={selected === branch.name}
                  onClick={() => onSelect(branch.name)}
                >
                  <span className="node-symbol">
                    <Symbol size={20} />
                  </span>
                  <span>
                    <strong>{branch.name}</strong>
                    <small>{branch.detail}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
