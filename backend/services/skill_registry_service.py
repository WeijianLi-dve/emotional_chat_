"""Governed backend skill registry, installation, execution, and audit."""

from __future__ import annotations

import json
import time
import uuid
from typing import Any, Dict, List

from backend.agent import get_tool_caller
from backend.database import (
    DatabaseManager,
    SkillDefinition,
    SkillExecutionAudit,
    UserSkillInstallation,
)
from backend.models import ChatRequest
from backend.utils.privacy import redact_sensitive_text


ALLOWED_PERMISSIONS = {"chat:use", "memory:read", "calendar:use", "resource:use"}


class SkillRegistryService:
    def list_catalog(self, user_id: str) -> List[Dict[str, Any]]:
        self._seed_builtin_skills()
        with DatabaseManager() as db:
            definitions = (
                db.db.query(SkillDefinition)
                .filter(SkillDefinition.enabled == True)
                .order_by(SkillDefinition.category, SkillDefinition.name)
                .all()
            )
            installations = {
                item.skill_name: item
                for item in db.db.query(UserSkillInstallation)
                .filter(UserSkillInstallation.user_id == user_id)
                .all()
            }
            return [
                {
                    **self._serialize_definition(item),
                    "installed": item.name in installations
                    or bool(item.builtin),
                    "installation_enabled": bool(
                        installations.get(item.name).enabled
                    )
                    if item.name in installations
                    else True,
                }
                for item in definitions
            ]

    def create_custom_skill(
        self,
        *,
        user_id: str,
        name: str,
        description: str,
        category: str,
        prompt_template: str,
        parameters_schema: Dict[str, Any],
        permissions: List[str],
    ) -> Dict[str, Any]:
        normalized = self._normalize_name(name)
        invalid_permissions = set(permissions) - ALLOWED_PERMISSIONS
        if invalid_permissions:
            raise ValueError("包含不允许的权限")
        with DatabaseManager() as db:
            existing = (
                db.db.query(SkillDefinition)
                .filter(SkillDefinition.name == normalized)
                .first()
            )
            if existing and existing.created_by not in {user_id, "system"}:
                raise ValueError("技能名称已被占用")
            if existing and existing.builtin:
                raise ValueError("不能覆盖内置技能")
            definition = existing or SkillDefinition(
                name=normalized,
                created_by=user_id,
                builtin=False,
            )
            definition.description = description[:1000]
            definition.category = category[:50]
            definition.version = "1.0.0"
            definition.prompt_template = prompt_template[:4000]
            definition.parameters_schema = json.dumps(
                parameters_schema or {},
                ensure_ascii=False,
            )
            definition.permissions = json.dumps(permissions, ensure_ascii=False)
            definition.enabled = True
            if existing is None:
                db.db.add(definition)
            db.db.commit()
            db.db.refresh(definition)
            self.install(user_id, normalized)
            return self._serialize_definition(definition)

    def install(self, user_id: str, skill_name: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            definition = (
                db.db.query(SkillDefinition)
                .filter(
                    SkillDefinition.name == skill_name,
                    SkillDefinition.enabled == True,
                )
                .first()
            )
            if not definition:
                raise LookupError("技能不存在")
            installation = (
                db.db.query(UserSkillInstallation)
                .filter(
                    UserSkillInstallation.user_id == user_id,
                    UserSkillInstallation.skill_name == skill_name,
                )
                .first()
            )
            if installation is None:
                installation = UserSkillInstallation(
                    user_id=user_id,
                    skill_name=skill_name,
                    version=definition.version,
                    enabled=True,
                    config="{}",
                )
                db.db.add(installation)
            else:
                installation.enabled = True
                installation.version = definition.version
            db.db.commit()
            return {
                "skill_name": skill_name,
                "version": installation.version,
                "enabled": installation.enabled,
            }

    def uninstall(self, user_id: str, skill_name: str) -> bool:
        with DatabaseManager() as db:
            definition = (
                db.db.query(SkillDefinition)
                .filter(SkillDefinition.name == skill_name)
                .first()
            )
            if definition and definition.builtin:
                raise ValueError("内置技能不能卸载")
            deleted = (
                db.db.query(UserSkillInstallation)
                .filter(
                    UserSkillInstallation.user_id == user_id,
                    UserSkillInstallation.skill_name == skill_name,
                )
                .delete(synchronize_session=False)
            )
            db.db.commit()
            return bool(deleted)

    async def execute(
        self,
        *,
        user_id: str,
        skill_name: str,
        parameters: Dict[str, Any],
    ) -> Dict[str, Any]:
        start = time.perf_counter()
        audit_id = f"skill_{uuid.uuid4().hex}"
        status = "failed"
        result_summary = ""
        try:
            with DatabaseManager() as db:
                definition = (
                    db.db.query(SkillDefinition)
                    .filter(
                        SkillDefinition.name == skill_name,
                        SkillDefinition.enabled == True,
                    )
                    .first()
                )
                if not definition:
                    raise LookupError("技能不存在")
                installation = (
                    db.db.query(UserSkillInstallation)
                    .filter(
                        UserSkillInstallation.user_id == user_id,
                        UserSkillInstallation.skill_name == skill_name,
                        UserSkillInstallation.enabled == True,
                    )
                    .first()
                )
                if not definition.builtin and installation is None:
                    raise PermissionError("技能尚未安装")
                self._validate_parameters(definition, parameters)

            tool_names = set(get_tool_caller().registry.get_available_tools())
            if skill_name in tool_names:
                payload = dict(parameters)
                payload["user_id"] = user_id
                result = await get_tool_caller().call(skill_name, payload)
                status = "success" if not result.get("error") else "failed"
                response = {"type": "tool", "tool": skill_name, "result": result}
                result_summary = json.dumps(result, ensure_ascii=False)[:600]
            else:
                from backend.routers.chat import chat_service

                prompt_template = definition.prompt_template or (
                    f"请使用“{definition.description}”能力帮助我。"
                )
                try:
                    prompt = prompt_template.format(**parameters)
                except KeyError as exc:
                    raise ValueError(f"缺少技能参数: {exc.args[0]}")
                response_model = await chat_service.chat(
                    ChatRequest(
                        message=prompt,
                        user_id=user_id,
                        session_id=None,
                    ),
                    use_memory_system=True,
                )
                status = "success"
                response = {
                    "type": "chat",
                    "response": response_model.response,
                    "session_id": response_model.session_id,
                }
                result_summary = response_model.response[:600]
            return response
        finally:
            latency_ms = (time.perf_counter() - start) * 1000
            with DatabaseManager() as db:
                db.db.add(
                    SkillExecutionAudit(
                        audit_id=audit_id,
                        user_id=user_id,
                        skill_name=skill_name,
                        status=status,
                        params_redacted=redact_sensitive_text(
                            json.dumps(parameters, ensure_ascii=False)
                        )[:1000],
                        result_summary=redact_sensitive_text(result_summary),
                        latency_ms=round(latency_ms, 2),
                    )
                )
                db.db.commit()

    def _seed_builtin_skills(self) -> None:
        tool_caller = get_tool_caller()
        with DatabaseManager() as db:
            for tool in tool_caller.registry.list_tools():
                existing = (
                    db.db.query(SkillDefinition)
                    .filter(SkillDefinition.name == tool.name)
                    .first()
                )
                if existing:
                    continue
                db.db.add(
                    SkillDefinition(
                        name=tool.name,
                        description=tool.description,
                        category=tool.category or "general",
                        version="1.0.0",
                        parameters_schema=json.dumps(
                            tool.parameters,
                            ensure_ascii=False,
                        ),
                        permissions=json.dumps(["chat:use"]),
                        enabled=True,
                        builtin=True,
                        created_by="system",
                    )
                )
            db.db.commit()

    @staticmethod
    def _validate_parameters(
        definition: SkillDefinition,
        parameters: Dict[str, Any],
    ) -> None:
        try:
            schema = json.loads(definition.parameters_schema or "{}")
        except json.JSONDecodeError:
            schema = {}
        if "properties" in schema:
            missing = [
                name
                for name, spec in schema.get("properties", {}).items()
                if spec.get("required") and name not in parameters
            ]
            if missing:
                raise ValueError("缺少参数: " + ", ".join(missing))

    @staticmethod
    def _normalize_name(value: str) -> str:
        import re

        name = re.sub(r"[^a-zA-Z0-9_\u4e00-\u9fff-]", "_", value.strip())[:80]
        if len(name) < 2:
            raise ValueError("技能名称过短")
        return name

    @staticmethod
    def _serialize_definition(definition: SkillDefinition):
        return {
            "name": definition.name,
            "description": definition.description,
            "category": definition.category,
            "version": definition.version,
            "parameters_schema": json.loads(definition.parameters_schema or "{}"),
            "permissions": json.loads(definition.permissions or "[]"),
            "builtin": bool(definition.builtin),
        }


skill_registry_service = SkillRegistryService()
