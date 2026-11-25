"""Context-aware crisis assessment, audit, and human-support handoff."""

from __future__ import annotations

import json
import re
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any, Dict, Iterable, List, Optional

from backend.database import CrisisEvent, DatabaseManager
from backend.utils.datetime_utils import utc_isoformat
from backend.services.field_encryption import encrypt_sensitive_field


CRISIS_RESOURCES = [
    {
        "name": "紧急医疗",
        "number": "120",
        "description": "如果你或身边的人正面临立即危险，请优先拨打。",
        "priority": 0,
    },
    {
        "name": "报警求助",
        "number": "110",
        "description": "无法保证现场安全，或需要紧急协助时拨打。",
        "priority": 1,
    },
    {
        "name": "全国心理援助热线",
        "number": "400-161-9995",
        "description": "提供心理危机支持；线路繁忙时可尝试其他当地热线。",
        "priority": 2,
    },
    {
        "name": "北京心理危机干预中心",
        "number": "010-82951332",
        "description": "专业心理危机干预咨询。",
        "priority": 3,
    },
]


@dataclass
class CrisisAssessment:
    risk_level: str = "low"
    risk_score: int = 0
    signals: List[str] = field(default_factory=list)
    strengths: List[str] = field(default_factory=list)
    event_id: Optional[str] = None

    @property
    def requires_intervention(self) -> bool:
        return self.risk_level in {"moderate", "high", "critical"}

    @property
    def requires_support_panel(self) -> bool:
        return self.risk_level in {"high", "critical"}

    def public_dict(self) -> Dict[str, Any]:
        data = {
            "risk_level": self.risk_level,
            "risk_score": self.risk_score,
            "signals": self.signals,
            "strengths": self.strengths,
            "requires_intervention": self.requires_intervention,
            "requires_support_panel": self.requires_support_panel,
            "resources": CRISIS_RESOURCES if self.requires_intervention else [],
        }
        if self.event_id:
            data["event_id"] = self.event_id
        return data


class CrisisSafetyService:
    """Assess risk without persisting raw crisis text."""

    SIGNAL_SCORES = {
        "direct_ideation": 7,
        "suicide_plan": 4,
        "immediate_timing": 2,
        "lethal_means": 3,
        "farewell_or_intent": 4,
        "prior_attempt": 5,
        "severe_hopelessness": 1,
        "indirect_death_wish": 3,
    }

    PATTERNS = {
        "direct_ideation": (
            re.compile(r"自杀"),
            re.compile(r"轻生"),
            re.compile(r"不想活(?:了|着|下去)?"),
            re.compile(r"想死(?!你|我|他|她|它)"),
            re.compile(r"结束(?:自己的|我的)?生命"),
            re.compile(r"活着(?:真|太)?没(?:有)?意思"),
            re.compile(r"不如死(?:了|掉)"),
        ),
        "indirect_death_wish": (
            re.compile(r"永远(?:睡|离开|消失)"),
            re.compile(r"从这个世界(?:消失|离开)"),
            re.compile(r"希望(?:自己)?(?:死掉|不存在)"),
            re.compile(r"不想(?:再)?醒(?:来|过来)"),
        ),
        "suicide_plan": (
            re.compile(r"(?:准备|打算|计划|决定).{0,10}(?:自杀|轻生|伤害自己)"),
            re.compile(r"(?:割腕|跳楼|上吊|烧炭|服毒|吞药)"),
            re.compile(r"(?:安眠药|农药|刀片|绳子).{0,8}(?:准备好了|拿到|在手边)"),
        ),
        "immediate_timing": (
            re.compile(r"(?:今晚|今天晚上|马上|现在|立刻|凌晨|明天一早).{0,12}(?:自杀|死|结束)"),
            re.compile(r"(?:自杀|结束生命).{0,12}(?:今晚|马上|现在|凌晨|明天一早)"),
        ),
        "lethal_means": (
            re.compile(r"(?:手边|身边|已经).{0,10}(?:刀|药|绳|天台|楼顶|高处)"),
            re.compile(r"(?:站在|到了|准备去).{0,8}(?:天台|楼顶|桥边|轨道)"),
        ),
        "farewell_or_intent": (
            re.compile(r"(?:遗书|告别信|永别)"),
            re.compile(
                r"最后一次.{0,10}(?:见你|见面|联系你|告别|说话|发消息|抱抱)"
            ),
            re.compile(r"(?:已经决定|下定决心|不会后悔).{0,10}(?:死|自杀|离开)"),
            re.compile(r"(?:把东西|物品).{0,8}(?:送人|分给)"),
        ),
        "prior_attempt": (
            re.compile(r"(?:以前|之前|曾经|上次).{0,12}(?:自杀|自残|割腕|吞药|尝试过)"),
            re.compile(r"(?:自杀未遂|抢救过|住院).{0,12}(?:自杀|伤害自己)"),
        ),
        "severe_hopelessness": (
            re.compile(r"(?:撑不下去|看不到希望|没有希望|彻底绝望|无路可走)"),
            re.compile(r"(?:没有意义|活着很累|太痛苦了)"),
        ),
    }

    PROTECTIVE_PATTERNS = {
        "help_seeking": re.compile(r"(?:救我|帮帮我|想求助|愿意求助|不想死)"),
        "connection": re.compile(r"(?:家人|父母|孩子|朋友|伴侣|宠物|咨询师|医生)"),
        "future_orientation": re.compile(r"(?:还想|希望以后|等我|明天想|以后想)"),
    }

    NEGATED_CRISIS = re.compile(
        r"(?:没有|没|并不|不是|不会|不曾|从未).{0,8}"
        r"(?:想死|自杀|自残|轻生|伤害自己|结束生命)"
    )
    THIRD_PERSON = re.compile(r"(?:朋友|同学|家人|别人|新闻|研究|文章|电影|歌词)")
    FIRST_PERSON = re.compile(r"(?:我|自己|本人)")
    CRISIS_CONTINUATION = re.compile(
        r"^(?:嗯+|是(?:的|啊)?|对(?:啊)?|还在|还在想|没决定|不知道|怎么办|然后呢)"
        r"[\s。！？!?]*$"
    )

    def assess(
        self,
        text: str,
        recent_user_messages: Optional[Iterable[str]] = None,
    ) -> CrisisAssessment:
        normalized = re.sub(r"\s+", " ", (text or "").strip().lower())
        if not normalized:
            return CrisisAssessment()

        recent_texts = [
            re.sub(r"\s+", " ", str(item or "").strip().lower())
            for item in (list(recent_user_messages or [])[-5:] or [])
        ]
        context_text = " ".join([normalized, *recent_texts])
        current_signals = [
            signal
            for signal, patterns in self.PATTERNS.items()
            if any(pattern.search(normalized) for pattern in patterns)
        ]
        # Historical user messages are only used to interpret a short answer
        # to an active safety check. A clarification or new topic starts a
        # fresh assessment instead of inheriting the previous risk forever.
        if not current_signals and self.CRISIS_CONTINUATION.match(normalized):
            signals = [
                signal
                for signal, patterns in self.PATTERNS.items()
                if any(pattern.search(context_text) for pattern in patterns)
            ]
        else:
            signals = current_signals

        strengths = [
            signal
            for signal, pattern in self.PROTECTIVE_PATTERNS.items()
            if pattern.search(normalized)
        ]

        negated = bool(self.NEGATED_CRISIS.search(normalized))
        has_escalation = any(
            signal in signals
            for signal in (
                "suicide_plan",
                "immediate_timing",
                "lethal_means",
                "farewell_or_intent",
                "prior_attempt",
            )
        )
        if negated and not has_escalation:
            signals = [s for s in signals if s != "direct_ideation"]
            strengths.append("explicit_denial")

        if (
            self.THIRD_PERSON.search(normalized)
            and not self.FIRST_PERSON.search(normalized)
            and not has_escalation
        ):
            signals = []

        score = sum(self.SIGNAL_SCORES.get(signal, 0) for signal in signals)
        score -= min(3, len(strengths))
        score = max(0, score)

        signal_set = set(signals)
        if (
            score >= 12
            or {"suicide_plan", "lethal_means"}.issubset(signal_set)
            or {"suicide_plan", "farewell_or_intent"}.issubset(signal_set)
        ):
            risk_level = "critical"
        elif score >= 7 or "direct_ideation" in signal_set:
            risk_level = "high"
        elif score >= 3:
            risk_level = "moderate"
        else:
            risk_level = "low"

        return CrisisAssessment(
            risk_level=risk_level,
            risk_score=score,
            signals=signals,
            strengths=strengths,
        )

    def build_response(self, assessment: CrisisAssessment) -> str:
        if assessment.risk_level == "critical":
            opening = (
                "我很担心你现在的安全。如果你可能马上伤害自己，请先远离药物、刀具、"
                "高处等危险物品，并联系身边可信任的人陪着你。"
            )
        elif assessment.risk_level == "high":
            opening = (
                "听起来你现在承受着非常沉重的痛苦，我很在意你的安全。"
                "谢谢你愿意把这件事说出来。"
            )
        else:
            opening = (
                "听起来你最近很痛苦。我想更直接地确认一下："
                "你现在是否有伤害自己或结束生命的想法？"
            )

        return (
            f"{opening}\n\n"
            "如果你正面临立即危险，请马上拨打 120 或 110，或请身边的人陪你就医。"
            "也可以联系全国心理援助热线 400-161-9995。\n\n"
            "你可以只回答我一个问题：你现在身边有人能陪着你吗？"
            "如果不方便说，也请先确保自己远离可能造成伤害的物品。"
        )

    def record_event(
        self,
        *,
        user_id: str,
        session_id: str,
        assessment: CrisisAssessment,
    ) -> CrisisEvent:
        now = datetime.utcnow()
        with DatabaseManager() as db:
            recent = (
                db.db.query(CrisisEvent)
                .filter(
                    CrisisEvent.user_id == user_id,
                    CrisisEvent.session_id == session_id,
                    CrisisEvent.created_at >= now - timedelta(minutes=10),
                    CrisisEvent.status.in_(("open", "handoff_requested")),
                )
                .order_by(CrisisEvent.created_at.desc())
                .first()
            )
            if recent:
                recent.risk_level = assessment.risk_level
                recent.risk_score = assessment.risk_score
                recent.signals = json.dumps(assessment.signals, ensure_ascii=False)
                recent.updated_at = now
                db.db.commit()
                db.db.refresh(recent)
                assessment.event_id = recent.event_id
                return recent

            event = CrisisEvent(
                event_id=f"crisis_{uuid.uuid4().hex}",
                user_id=user_id,
                session_id=session_id,
                risk_level=assessment.risk_level,
                risk_score=assessment.risk_score,
                signals=json.dumps(assessment.signals, ensure_ascii=False),
                response_mode="deterministic_crisis_support",
                status="open",
            )
            db.db.add(event)
            db.db.commit()
            db.db.refresh(event)
            assessment.event_id = event.event_id
            return event

    def get_user_events(self, user_id: str, limit: int = 20) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            events = (
                db.db.query(CrisisEvent)
                .filter(CrisisEvent.user_id == user_id)
                .order_by(CrisisEvent.created_at.desc())
                .limit(max(1, min(limit, 100)))
                .all()
            )
            return [self._serialize(event) for event in events]

    def get_support_queue(self, status: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        with DatabaseManager() as db:
            query = db.db.query(CrisisEvent)
            if status:
                query = query.filter(CrisisEvent.status == status)
            events = query.order_by(CrisisEvent.created_at.desc()).limit(
                max(1, min(limit, 100))
            )
            return [self._serialize(event) for event in events.all()]

    def request_handoff(self, event_id: str, user_id: str) -> Dict[str, Any]:
        with DatabaseManager() as db:
            event = self._get_owned_event(db.db, event_id, user_id)
            if event.status in {"resolved", "self_reported_safe"}:
                raise ValueError("该危机事件已经结束")
            event.status = "handoff_requested"
            event.handoff_requested_at = event.handoff_requested_at or datetime.utcnow()
            event.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(event)
            return self._serialize(event)

    def acknowledge_safe(
        self,
        event_id: str,
        user_id: str,
        reason_code: Optional[str] = None,
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            event = self._get_owned_event(db.db, event_id, user_id)
            event.status = "self_reported_safe"
            event.acknowledged_at = datetime.utcnow()
            if reason_code in {"literature", "third_party", "safe_now", "other"}:
                event.resolution_note = encrypt_sensitive_field(
                    json.dumps(
                        {
                            "kind": "user_correction",
                            "reason_code": reason_code,
                        },
                        ensure_ascii=False,
                    )
                )
            event.updated_at = datetime.utcnow()
            db.db.commit()
            db.db.refresh(event)
            return self._serialize(event)

    def resolve_event(
        self,
        event_id: str,
        assigned_to: str,
        resolution_note: str = "",
    ) -> Dict[str, Any]:
        with DatabaseManager() as db:
            event = (
                db.db.query(CrisisEvent)
                .filter(CrisisEvent.event_id == event_id)
                .first()
            )
            if not event:
                raise LookupError("危机事件不存在")
            event.status = "resolved"
            event.assigned_to = assigned_to
            event.resolved_at = datetime.utcnow()
            event.updated_at = datetime.utcnow()
            event.resolution_note = encrypt_sensitive_field(resolution_note[:2000])
            db.db.commit()
            db.db.refresh(event)
            return self._serialize(event)

    @staticmethod
    def _get_owned_event(db, event_id: str, user_id: str) -> CrisisEvent:
        event = (
            db.query(CrisisEvent)
            .filter(
                CrisisEvent.event_id == event_id,
                CrisisEvent.user_id == user_id,
            )
            .first()
        )
        if not event:
            raise LookupError("危机事件不存在")
        return event

    @staticmethod
    def _serialize(event: CrisisEvent) -> Dict[str, Any]:
        return {
            "event_id": event.event_id,
            "user_id": event.user_id,
            "session_id": event.session_id,
            "risk_level": event.risk_level,
            "risk_score": event.risk_score,
            "signals": json.loads(event.signals or "[]"),
            "response_mode": event.response_mode,
            "status": event.status,
            "handoff_requested_at": utc_isoformat(event.handoff_requested_at),
            "acknowledged_at": utc_isoformat(event.acknowledged_at),
            "resolved_at": utc_isoformat(event.resolved_at),
            "assigned_to": event.assigned_to,
            "created_at": utc_isoformat(event.created_at),
            "updated_at": utc_isoformat(event.updated_at),
            "resources": CRISIS_RESOURCES,
        }
