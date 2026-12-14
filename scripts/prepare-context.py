"""Prepare a site's context model for Heath from a Rhino file (#107).

Reads the buildings from a Rhino model and writes a mesh-only .3dm that ContextModelLoader shows as the context:
- keeps the objects on layers under --layer (default "BuildingBrep");
- turns polysurfaces and extrusions into meshes, from the render meshes saved in the file (no Rhino needed);
- lowers everything onto flat ground, since Heath's ground is flat (sloping terrain is #173): an object resting on
  another (e.g. an upper volume on its podium) moves with it, and every other object goes down to 0;
- moves --origin to 0,0 (Rhino's +Y must already be north).

Usage (Python with rhino3dm 9.2.0: pip install rhino3dm==9.2.0):
    python scripts/prepare-context.py model/261214campus_model.3dm public/model/context-chalmers.3dm --origin 410 785
"""
import argparse
import sys

import rhino3dm as r


def object_mesh(geometry):
    """The object as one mesh, from its saved render meshes; None if the file holds none."""
    kind = type(geometry).__name__
    if kind == 'Mesh':
        return geometry.Duplicate()
    if kind == 'Extrusion':
        return geometry.GetMesh(r.MeshType.Any)
    if kind == 'Brep':
        mesh = r.Mesh()
        for face in geometry.Faces:
            face_mesh = face.GetMesh(r.MeshType.Render)
            if face_mesh is None:
                return None
            mesh.Append(face_mesh)
        return mesh
    return None


def footprints_overlap(a, b, min_overlap=0.5):
    """Whether two bounding boxes overlap in plan by more than min_overlap metres both ways."""
    return (min(a.Max.X, b.Max.X) - max(a.Min.X, b.Min.X) > min_overlap
            and min(a.Max.Y, b.Max.Y) - max(a.Min.Y, b.Min.Y) > min_overlap)


def vertex_heights(mesh):
    """The distinct heights of a mesh's vertices, to the centimetre."""
    vertices = mesh.Vertices
    return {round(vertices[k].Z, 2) for k in range(len(vertices))}


def drops_to_flat_ground(boxes, heights, tolerance=0.5):
    """How far to lower each object. An object rests on another when their footprints overlap and the other is lower
    down with geometry at this object's base height (a roof or floor it sits on); then it moves with it. A downhill
    neighbour whose box merely overlaps has no geometry there, so it doesn't count. Every other object goes down to
    0. Lowest objects are settled first."""
    drops = [0.0] * len(boxes)
    settled = []
    for i in sorted(range(len(boxes)), key=lambda k: boxes[k].Min.Z):
        box = boxes[i]
        supports = [j for j in settled
                    if boxes[j].Min.Z < box.Min.Z - tolerance
                    and any(abs(height - box.Min.Z) <= tolerance for height in heights[j])
                    and footprints_overlap(box, boxes[j])]
        drops[i] = min(drops[j] for j in supports) if supports else box.Min.Z
        settled.append(i)
    return drops


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('source', help='the Rhino model')
    parser.add_argument('target', help='the context file to write, e.g. public/model/context-chalmers.3dm')
    parser.add_argument('--origin', nargs=2, type=float, required=True, metavar=('X', 'Y'),
                        help='the point in the Rhino model that becomes 0,0 in Heath')
    parser.add_argument('--layer', default='BuildingBrep', help='top-level layer holding the buildings')
    args = parser.parse_args()

    source = r.File3dm.Read(args.source)
    if source is None:
        sys.exit(f'Could not read {args.source}')
    if source.Settings.ModelUnitSystem != r.UnitSystem.Meters:
        sys.exit(f'{args.source} is in {source.Settings.ModelUnitSystem}; set its units to metres in Rhino first')

    names, meshes, skipped = [], [], 0
    for obj in source.Objects:
        layer = source.Layers[obj.Attributes.LayerIndex].FullPath
        if layer.split('::')[0] != args.layer:
            continue
        mesh = object_mesh(obj.Geometry)
        if mesh is None:
            skipped += 1
            kind = type(obj.Geometry).__name__
            reason = ('no render mesh saved: shade it in Rhino and save again' if kind in ('Brep', 'Extrusion')
                      else 'only meshes, polysurfaces and extrusions are kept')
            print(f'Skipped a {kind} on {layer}: {reason}', file=sys.stderr)
            continue
        names.append(layer.split('::')[-1])
        meshes.append(mesh)

    drops = drops_to_flat_ground([mesh.GetBoundingBox(True) for mesh in meshes],
                                 [vertex_heights(mesh) for mesh in meshes])
    origin_x, origin_y = args.origin
    for mesh, drop in zip(meshes, drops):
        mesh.Transform(r.Transform.Translation(-origin_x, -origin_y, -drop))

    target = r.File3dm()
    target.Settings.ModelUnitSystem = r.UnitSystem.Meters
    layer_index = target.Layers.AddLayer('Context', (140, 149, 158, 255))
    for name, mesh in zip(names, meshes):
        attributes = r.ObjectAttributes()
        attributes.LayerIndex = layer_index
        attributes.Name = name
        target.Objects.AddMesh(mesh, attributes)
    if not target.Write(args.target, 7):
        sys.exit(f'Could not write {args.target}')
    print(f'{len(meshes)} objects written to {args.target}; {skipped} skipped')


if __name__ == '__main__':
    main()
