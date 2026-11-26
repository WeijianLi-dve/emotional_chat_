"""Controlled backend skill catalog and execution APIs."""

from typing import Any, Dict, List

from fastapi import APIRouter, HTTPException, Request
from pydantic.v1 import BaseModel, Field, validator

from backend.auth.access import get_current_user_id
from backend.services.skill_registry_service import skill_registry_service


router = APIRouter(prefix="/skills", tags=["技能中心"])


class SkillCreateRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    description: str = Field(..., min_length=1, max_length=1000)
    category: str = Field("emotion", min_length=1, max_length=50)
    prompt_template: str = Field(..., min_length=1, max_length=4000)
    parameters_schema: Dict[str, Any] = {}
    permissions: List[str] = ["chat:use"]

    @validator("permissions")
    def validate_permissions(cls, value):
        if not value:
            raise ValueError("至少需要一个权限")
        return value


class SkillExecuteRequest(BaseModel):
    parameters: Dict[str, Any] = {}


@router.get("/catalog")
async def list_catalog(request: Request):
    return {
        "skills": skill_registry_service.list_catalog(
            get_current_user_id(request)
        )
    }


@router.post("/catalog")
async def create_skill(payload: SkillCreateRequest, request: Request):
    try:
        return skill_registry_service.create_custom_skill(
            user_id=get_current_user_id(request),
            **payload.dict(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.post("/{skill_name}/install")
async def install_skill(skill_name: str, request: Request):
    try:
        return skill_registry_service.install(
            get_current_user_id(request),
            skill_name,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.delete("/{skill_name}/install")
async def uninstall_skill(skill_name: str, request: Request):
    try:
        success = skill_registry_service.uninstall(
            get_current_user_id(request),
            skill_name,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    if not success:
        raise HTTPException(status_code=404, detail="技能尚未安装")
    return {"message": "技能已卸载", "skill_name": skill_name}


@router.post("/{skill_name}/execute")
async def execute_skill(
    skill_name: str,
    payload: SkillExecuteRequest,
    request: Request,
):
    try:
        return await skill_registry_service.execute(
            user_id=get_current_user_id(request),
            skill_name=skill_name,
            parameters=payload.parameters,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
