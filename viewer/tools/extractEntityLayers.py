"""Extract selected baked Mojang ModelParts. Requires Java 25 and JPype1.

python extractEntityLayers.py client.jar libraries output.json layer[#part] ...
"""
import json
import sys
from pathlib import Path

import jpype


def extract(client, libraries, output, names):
    jars = [client, *sorted(libraries.rglob("*.jar"))]
    jpype.startJVM("-Xms256m", "-Xmx768m", "-XX:ActiveProcessorCount=2",
                   classpath=[str(p) for p in jars], convertStrings=True)
    java = jpype.JClass
    java("net.minecraft.SharedConstants").tryDetectVersion()
    java("net.minecraft.server.Bootstrap").bootStrap()
    roots = java("net.minecraft.client.model.geom.LayerDefinitions").createRoots()
    parts = java("net.minecraft.client.model.geom.ModelPart").class_
    cubes = parts.getDeclaredField("cubes")
    children = parts.getDeclaredField("children")
    cubes.setAccessible(True)
    children.setAccessible(True)

    def number(v):
        x = round(float(v), 7)
        return int(x) if x.is_integer() else x

    def part(node):
        result = {}
        for key, fields, default in [
            ("position", ("x", "y", "z"), [0, 0, 0]),
            ("rotation", ("xRot", "yRot", "zRot"), [0, 0, 0]),
            ("scale", ("xScale", "yScale", "zScale"), [1, 1, 1])
        ]:
            values = [number(getattr(node, f)) for f in fields]
            if values != default:
                result[key] = values
        faces = []
        for cube in cubes.get(node):
            for face in cube.polygons:
                faces.append([number(n) for v in face.vertices()
                              for n in (v.x(), v.y(), v.z(), v.u(), v.v())])
        if faces:
            result["quads"] = faces
        branches = children.get(node)
        if branches.size():
            result["children"] = {key: part(branches.get(key)) for key in sorted(branches.keySet())}
        return result

    available = {str(key).removeprefix("minecraft:"): key for key in roots.keySet()}
    models = {name: part(roots.get(available[name if "#" in name else name + "#main"]).bakeRoot())
              for name in sorted(set(names))}
    output.write_text(json.dumps(models, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    extract(*map(Path, sys.argv[1:4]), sys.argv[4:])
