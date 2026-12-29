"""Modular tool registry with typed argument definitions and validation."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Callable

from app.agents.permissions import PermissionLevel, get_permission_level


@dataclass
class ToolDef:
    name: str
    description: str
    category: str
    handler: Callable[..., Any]
    required_args: list[str] = field(default_factory=list)
    optional_args: list[str] = field(default_factory=list)
    permission: PermissionLevel = PermissionLevel.READ_ONLY
    is_async: bool = False


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolDef] = {}

    def register(
        self,
        name: str,
        description: str,
        category: str,
        handler: Callable[..., Any],
        *,
        required_args: list[str] | None = None,
        optional_args: list[str] | None = None,
        is_async: bool = False,
    ) -> None:
        self._tools[name] = ToolDef(
            name=name,
            description=description,
            category=category,
            handler=handler,
            required_args=required_args or [],
            optional_args=optional_args or [],
            permission=get_permission_level(name),
            is_async=is_async,
        )

    def get(self, name: str) -> ToolDef | None:
        return self._tools.get(name)

    def validate_args(self, name: str, args: dict[str, Any]) -> tuple[bool, str]:
        tool = self._tools.get(name)
        if not tool:
            return False, f"Unknown tool: {name}"
        if not isinstance(args, dict):
            return False, "Tool arguments must be a dictionary."
        missing = [req for req in tool.required_args if args.get(req) in (None, "")]
        if missing:
            return False, f"Missing required arguments for {name}: {', '.join(missing)}"
        return True, ""

    def list_tools(self) -> list[dict[str, Any]]:
        return [
            {
                "name": t.name,
                "description": t.description,
                "category": t.category,
                "permission": t.permission.value,
                "required_args": t.required_args,
                "optional_args": t.optional_args,
            }
            for t in self._tools.values()
        ]


registry = ToolRegistry()
