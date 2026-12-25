import { strToU8, zipSync } from 'fflate';
import type { DesignMesh } from './kernel';

/** The files a slicer opens. Both hold the same triangles, in millimetres. */

/** Binary STL: 80 bytes of title, the number of triangles, then 50 bytes each. */
export function toStl(mesh: DesignMesh, title = 'rOOm'): Uint8Array {
  const count = mesh.index.length / 3;
  const bytes = new Uint8Array(84 + count * 50);
  bytes.set(strToU8(title.replace(/[^\x20-\x7e]/g, '?').slice(0, 79)));
  const view = new DataView(bytes.buffer);
  view.setUint32(80, count, true);
  const p = mesh.positions;
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [mesh.index[t * 3]! * 3, mesh.index[t * 3 + 1]! * 3, mesh.index[t * 3 + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const normal = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const length = Math.hypot(...normal) || 1;
    let at = 84 + t * 50;
    for (const n of normal) {
      view.setFloat32(at, n / length, true);
      at += 4;
    }
    for (const corner of [a, b, c]) {
      for (let axis = 0; axis < 3; axis++) {
        view.setFloat32(at, p[corner + axis]!, true);
        at += 4;
      }
    }
  }
  return bytes;
}

const number = (value: number) => String(Math.round(value * 10_000) / 10_000);

/** 3MF: a zip that holds the triangles as XML, with their unit. */
export function to3mf(mesh: DesignMesh): Uint8Array {
  const vertices: string[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    vertices.push(`<vertex x="${number(mesh.positions[i]!)}" y="${number(mesh.positions[i + 1]!)}" z="${number(mesh.positions[i + 2]!)}"/>`);
  }
  const triangles: string[] = [];
  for (let i = 0; i < mesh.index.length; i += 3) {
    triangles.push(`<triangle v1="${mesh.index[i]}" v2="${mesh.index[i + 1]}" v3="${mesh.index[i + 2]}"/>`);
  }
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Application">rOOm</metadata>
<resources><object id="1" type="model"><mesh>
<vertices>${vertices.join('')}</vertices>
<triangles>${triangles.join('')}</triangles>
</mesh></object></resources>
<build><item objectid="1"/></build>
</model>`;
  const types = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipSync({
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(model),
  });
}
