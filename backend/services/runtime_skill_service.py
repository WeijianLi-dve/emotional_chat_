"""Runtime + Skills preparation and reflection for the primary chat path."""

from __future__ import annotations

from typing import Any, Dict, Optional

from backend.agent.memory_hub import get_memory_hub_async
from backend.runtime.skills.base import SkillContext
from backend.runtime.skills.emotion_skill import EmotionSkill
from backend.runtime.skills.memory_skill import MemorySkill
from backend.runtime.skills.planning_skill import PlanningSkill
from backend.runtime.skills.reflect_skill import ReflectSkill


class RuntimeSkillService:
    """Run composable Runtime skills without duplicating the chat response call."""

    async def prepare(
        self,
        *,
        user_id: str,
        session_id: str,
        message: str,
    ) -> Dict[str, Any]:
        context = SkillContext(
            session_id=session_id,
            user_id=user_id,
            workspace_id=f"workspace_{user_id}",
            user_input=message,
            iteration=1,
        )

        memory_hub = await get_memory_hub_async(
            user_id=user_id,
            session_id=session_id,
        )
        from backend.services.privacy_service import privacy_service

        memory_enabled = privacy_service.can_process_long_term_memories(user_id)
        emotion_skill = EmotionSkill()
        memory_skill = MemorySkill(memory_hub=memory_hub)
        planning_skill = PlanningSkill()

        emotion_result = await emotion_skill.execute(context)
        context.emotion_data = emotion_result.output or {}

        if memory_enabled:
            memory_result = await memory_skill.execute(context, mode="retrieve")
            context.memories = memory_result.output or []
        else:
            from backend.runtime.skills.base import SkillResult

            memory_result = SkillResult(
                success=True,
                output=[],
                skill_name="memory_skill",
            )

        planning_result = await planning_skill.execute(context)

        return {
            "context": context,
            "memory_hub": memory_hub,
            "memory_skill": memory_skill,
            "reflect_skill": ReflectSkill(),
            "emotion": context.emotion_data.get("emotion", "neutral"),
            "emotion_intensity": context.emotion_data.get(
                "emotion_intensity", 5.0
            ),
            "emotion_confidence": context.emotion_data.get("confidence"),
            "dominant_emotions": context.emotion_data.get(
                "dominant_emotions", []
            ),
            "emotion_source": context.emotion_data.get("source"),
            "memories": context.memories,
            "planning": planning_result.output or {},
            "skill_success": {
                "emotion": emotion_result.success,
                "memory": memory_result.success,
                "planning": planning_result.success,
            },
        }

    async def finalize(
        self,
        state: Optional[Dict[str, Any]],
        *,
        user_message: str,
        response: str,
        persist_memory: bool = True,
    ) -> Dict[str, Any]:
        if not state:
            return {}
        context: SkillContext = state["context"]
        memory_skill: MemorySkill = state["memory_skill"]
        reflect_skill: ReflectSkill = state["reflect_skill"]
        from backend.services.privacy_service import privacy_service

        memory_enabled = privacy_service.can_process_long_term_memories(context.user_id)

        if memory_enabled and persist_memory:
            await memory_skill.execute(
                context,
                mode="encode",
                content=user_message,
                role="user",
            )
            await memory_skill.execute(context, mode="consolidate")
        reflection = await reflect_skill.execute(
            context,
            mode="evaluate",
            interaction={
                "id": context.session_id,
                "user_input": user_message,
                "emotion_data": context.emotion_data,
                "response": response,
                "response_time": 0.0,
            },
        )
        return {
            "success": reflection.success,
            "output": reflection.output,
        }


runtime_skill_service = RuntimeSkillService()
