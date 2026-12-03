"""Checks tool arguments against the JSON Schema each tool declares.

The assistant reads the schema to fill the arguments; the server re-checks them
before running anything, so a tool never sees an unexpected field, a wrong type
or an out-of-range value. Only the subset of JSON Schema our tools use is
supported (object, string, integer, number, boolean, array of strings).
"""

from __future__ import annotations

from typing import Any


class ArgumentError(ValueError):
    """Bad arguments: reported to the assistant as a tool error it can fix."""


def obj(properties: dict[str, Any] | None = None, required: list[str] | None = None) -> dict[str, Any]:
    schema: dict[str, Any] = {"type": "object", "properties": properties or {}, "additionalProperties": False}
    if required:
        schema["required"] = required
    return schema


def text(description: str, *, enum: list[str] | None = None, max_length: int = 120) -> dict[str, Any]:
    out: dict[str, Any] = {"type": "string", "description": description}
    if enum:
        out["enum"] = enum
    else:
        out["minLength"] = 1
        out["maxLength"] = max_length
    return out


def number(description: str, minimum: float, maximum: float, *, integer: bool = False) -> dict[str, Any]:
    return {
        "type": "integer" if integer else "number",
        "description": description,
        "minimum": minimum,
        "maximum": maximum,
    }


def validate(schema: dict[str, Any], args: Any) -> dict[str, Any]:
    """Returns the arguments when valid, raises ``ArgumentError`` with every problem otherwise."""
    if args is None:
        args = {}
    if not isinstance(args, dict):
        raise ArgumentError("arguments must be an object")
    props: dict[str, Any] = schema.get("properties", {})
    problems = [f"missing required argument '{name}'" for name in schema.get("required", []) if name not in args]
    if schema.get("additionalProperties") is False:
        problems += [f"unknown argument '{name}'" for name in args if name not in props]
    for name, value in args.items():
        if name in props:
            problems += _check(name, props[name], value)
    if problems:
        raise ArgumentError("; ".join(problems))
    return args


def _check(name: str, spec: dict[str, Any], value: Any) -> list[str]:
    kind = spec.get("type")
    if kind == "string":
        return _check_string(name, spec, value)
    if kind in {"integer", "number"}:
        return _check_number(name, spec, value, integer=kind == "integer")
    if kind == "boolean":
        return [] if isinstance(value, bool) else [f"'{name}' must be true or false"]
    if kind == "array":
        return _check_array(name, spec, value)
    return []


def _check_string(name: str, spec: dict[str, Any], value: Any) -> list[str]:
    if not isinstance(value, str):
        return [f"'{name}' must be a string"]
    if "enum" in spec and value not in spec["enum"]:
        return [f"'{name}' must be one of {', '.join(spec['enum'])}"]
    stripped = value.strip()
    if len(stripped) < spec.get("minLength", 0):
        return [f"'{name}' must not be blank"]
    if len(value) > spec.get("maxLength", 10_000):
        return [f"'{name}' is too long (max {spec['maxLength']} characters)"]
    return []


def _check_number(name: str, spec: dict[str, Any], value: Any, *, integer: bool) -> list[str]:
    # bool is a subclass of int in Python: refuse it explicitly.
    valid_type = isinstance(value, int) if integer else isinstance(value, int | float)
    if isinstance(value, bool) or not valid_type:
        return [f"'{name}' must be {'an integer' if integer else 'a number'}"]
    low, high = spec.get("minimum"), spec.get("maximum")
    if (low is not None and value < low) or (high is not None and value > high):
        return [f"'{name}' must be between {low} and {high}"]
    return []


def _check_array(name: str, spec: dict[str, Any], value: Any) -> list[str]:
    if not isinstance(value, list):
        return [f"'{name}' must be a list"]
    if len(value) > spec.get("maxItems", 100):
        return [f"'{name}' has too many items (max {spec['maxItems']})"]
    item_spec = spec.get("items", {})
    problems: list[str] = []
    for i, item in enumerate(value):
        problems += _check(f"{name}[{i}]", item_spec, item)
    return problems
