"""Argument checks against the subset of JSON Schema the MCP tools use."""

from __future__ import annotations

import pytest

from app.mcp_schema import ArgumentError, number, obj, text, validate

SCHEMA = obj(
    {
        "name": text("Name", max_length=5),
        "level": text("Level", enum=["low", "high"]),
        "ratio": number("Ratio", 0, 1),
        "flag": {"type": "boolean"},
        "free": {"description": "no type: accepted as is"},
    },
    ["name"],
)


def test_valid_arguments_are_returned_unchanged():
    args = {"name": "Eya", "level": "low", "ratio": 0.5, "flag": False, "free": [1]}
    assert validate(SCHEMA, args) == args
    assert validate(obj(), None) == {}


@pytest.mark.parametrize(
    ("args", "message"),
    [
        ({}, "missing required argument 'name'"),
        ({"name": "toolong"}, r"too long \(max 5"),
        ({"name": "a", "level": "mid"}, "one of low, high"),
        ({"name": "a", "ratio": 2}, "between 0 and 1"),
        ({"name": "a", "ratio": "1"}, "must be a number"),
        ({"name": "a", "flag": "yes"}, "must be true or false"),
        ({"name": 3}, "must be a string"),
    ],
)
def test_invalid_arguments(args, message):
    with pytest.raises(ArgumentError, match=message):
        validate(SCHEMA, args)


def test_every_problem_is_reported_at_once():
    with pytest.raises(ArgumentError) as err:
        validate(SCHEMA, {"level": "mid", "extra": 1})
    assert str(err.value).count(";") == 2
