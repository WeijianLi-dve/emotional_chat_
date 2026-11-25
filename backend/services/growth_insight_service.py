"""Explainable weekly insights and evidence-based growth recommendations."""

from __future__ import annotations

import json
import math
import re
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from backend.database import (
    CrisisEvent,
    DatabaseManager,
    EmotionAnalysis,
    GrowthPlan,
    GrowthPlanCheckin,
    MemoryItem,
    MoodJournalEntry,
    RecommendationFeedback,
    UserPersonalization,
    UserGrowthCoachState,
)
from backend.modules.llm.harness import try_create_chat_openai
from backend.services.field_encryption import decrypt_sensitive_field
from backend.services.growth_service import EMOTION_LABELS, growth_service
from backend.services.privacy_service import privacy_service


# 周报分两层：
# 1. 本周证据：本周日记、授权记忆、打卡与情绪聚合。
# 2. 长期证据：近 90 天跨月趋势和睡眠、运动、社交、工作主题。
# LLM 只负责归纳，不允许诊断；无模型时走确定性回退。
class GrowthInsightService:
    RECOMMENDATION_CATEGORIES = {
        "breathing",
        "sleep",
        "exercise",
        "help_seeking",
        "social",
        "journaling",
    }
    FEEDBACK_SIGNALS = {
        "accepted",
        "dismissed",
        "helpful",
        "not_helpful",
        "not_for_me",
    }

    def weekly_insight(
        self,
        user_id: str,
        *,
        week_start: Optional[str] = None,
        use_llm: bool = True,
    ) -> Dict[str, Any]:
        report = growth_service.weekly_report(user_id, week_start)
        start = datetime.fromisoformat(report["week_start"])
        end = datetime.fromisoformat(report["week_end"]) + timedelta(days=1)
        long_term_start = datetime.utcnow() - timedelta(days=90)
        evidence = []
        with DatabaseManager() as db:
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= start,
                    MoodJournalEntry.created_at < end,
                )
                .order_by(MoodJournalEntry.created_at.asc())
                .limit(20)
                .all()
            )
            memories = []
            if privacy_service.can_process_long_term_memories(user_id):
                memories = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.user_id == user_id,
                        MemoryItem.is_active == True,
                        MemoryItem.created_at >= start,
                        MemoryItem.created_at < end,
                    )
                    .order_by(MemoryItem.importance.desc())
                    .limit(12)
                    .all()
                )
            long_term_journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= long_term_start,
                )
                .order_by(MoodJournalEntry.created_at.desc())
                .limit(120)
                .all()
            )
            long_term_memories = []
            if privacy_service.can_process_long_term_memories(user_id):
                long_term_memories = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.user_id == user_id,
                        MemoryItem.is_active == True,
                        MemoryItem.created_at >= long_term_start,
                    )
                    .order_by(MemoryItem.importance.desc())
                    .limit(60)
                    .all()
                )
            long_term_emotions = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= long_term_start,
                )
                .all()
            )
        for index, item in enumerate(journals, 1):
            evidence.append(
                {
                    "evidence_id": f"J{index}",
                    "source_type": "journal",
                    "date": item.created_at.date().isoformat(),
                    "mood": EMOTION_LABELS.get(item.mood, item.mood),
                    "intensity": item.intensity,
                    "excerpt": (decrypt_sensitive_field(item.note) or "")[:300],
                }
            )
        for index, item in enumerate(memories, 1):
            if item.expires_at and item.expires_at <= datetime.utcnow():
                continue
            if item.sensitivity == "sensitive" and not item.user_confirmed:
                continue
            evidence.append(
                {
                    "evidence_id": f"M{index}",
                    "source_type": "memory",
                    "date": item.created_at.date().isoformat(),
                    "mood": EMOTION_LABELS.get(item.emotion, item.emotion),
                    "intensity": item.emotion_intensity,
                    "excerpt": (item.summary or item.content or "")[:300],
                }
            )

        theme_keywords = {
            "sleep": ("睡", "失眠", "熬夜", "早醒", "作息"),
            "exercise": ("运动", "散步", "跑步", "瑜伽", "拉伸", "锻炼"),
            "social": ("朋友", "家人", "同事", "社交", "关系", "孤独", "伴侣"),
            "work": ("工作", "加班", "汇报", "项目", "同事", "绩效"),
        }
        themes = Counter()
        long_term_evidence = []
        seen_texts = {item["excerpt"] for item in evidence}
        long_items = [
            (item.created_at, item.mood, item.intensity, decrypt_sensitive_field(item.note) or "")
            for item in long_term_journals
        ]
        long_items.extend(
            (
                item.created_at,
                item.emotion,
                item.emotion_intensity,
                item.summary or item.content or "",
            )
            for item in long_term_memories
            if not (
                (item.expires_at and item.expires_at <= datetime.utcnow())
                or (
                    item.sensitivity == "sensitive"
                    and not item.user_confirmed
                )
            )
        )
        for created_at, mood, intensity, text in long_items:
            lowered = (text or "").lower()
            for theme, keywords in theme_keywords.items():
                if any(keyword in lowered for keyword in keywords):
                    themes[theme] += 1
            if text and text[:300] not in seen_texts and len(long_term_evidence) < 8:
                seen_texts.add(text[:300])
                long_term_evidence.append(
                    {
                        "evidence_id": f"L{len(long_term_evidence) + 1}",
                        "source_type": "long_term",
                        "date": created_at.date().isoformat(),
                        "mood": EMOTION_LABELS.get(mood, mood),
                        "intensity": intensity,
                        "excerpt": text[:300],
                    }
                )
        evidence.extend(long_term_evidence)

        monthly = defaultdict(
            lambda: {
                "count": 0,
                "intensity_sum": 0.0,
                "emotions": Counter(),
            }
        )
        for item in long_term_emotions:
            key = item.created_at.strftime("%Y-%m")
            monthly[key]["count"] += 1
            monthly[key]["intensity_sum"] += float(item.intensity or 0)
            monthly[key]["emotions"][item.emotion or "neutral"] += 1
        for item in long_term_journals:
            key = item.created_at.strftime("%Y-%m")
            monthly[key]["count"] += 1
            monthly[key]["intensity_sum"] += float(item.intensity or 0)
            monthly[key]["emotions"][item.mood or "neutral"] += 1
        long_term_trends = [
            {
                "month": month,
                "records": value["count"],
                "average_intensity": round(
                    value["intensity_sum"] / max(1, value["count"]),
                    1,
                ),
                "dominant_emotion": (
                    value["emotions"].most_common(1)[0][0]
                    if value["emotions"]
                    else None
                ),
            }
            for month, value in sorted(monthly.items())
        ]

        generated = None
        llm = try_create_chat_openai(temperature=0.2) if use_llm else None
        if llm and (evidence or report["emotion_records"]):
            generated = self._generate_with_llm(
                llm,
                report,
                evidence,
                long_term_trends=long_term_trends,
                themes=dict(themes),
            )
        if not generated:
            generated = self._fallback_insight(
                report,
                evidence,
                long_term_trends=long_term_trends,
                themes=dict(themes),
            )
        return {
            **generated,
            "period": {
                "start": report["week_start"],
                "end": report["week_end"],
            },
            "source_counts": {
                "journal_entries": len(journals),
                "authorized_memories": len(memories),
                "emotion_records": report["emotion_records"],
                "checkins": report["checkins"],
                "long_term_journals": len(long_term_journals),
                "long_term_memories": len(long_term_memories),
            },
            "evidence": evidence,
            "long_term_trends": long_term_trends,
            "themes": dict(themes),
            "privacy_note": (
                "仅使用本周日记、你授权的长期记忆和情绪统计；"
                "敏感且未确认的记忆不会参与生成。"
            ),
        }

    def long_term_trend(
        self,
        user_id: str,
        *,
        granularity: str = "month",
        periods: int = 6,
    ) -> Dict[str, Any]:
        """Generate month, quarter, or year reports from authorized records."""
        if granularity not in {"week", "month", "quarter", "year"}:
            raise ValueError("granularity 必须是 week、month、quarter 或 year")
        periods = max(2, min(int(periods), 12))
        windows = self._period_windows(granularity, periods)
        # Window keys such as "2026-06" are display labels, not datetimes.
        # MySQL strict mode rejects them in DATETIME comparisons.
        since = windows[0][1]
        with DatabaseManager() as db:
            emotions = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= since,
                )
                .order_by(EmotionAnalysis.created_at.asc())
                .all()
            )
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= since,
                )
                .order_by(MoodJournalEntry.created_at.asc())
                .limit(1000)
                .all()
            )
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.checkin_date >= since,
                )
                .order_by(GrowthPlanCheckin.checkin_date.asc())
                .all()
            )
            memories = []
            if privacy_service.can_process_long_term_memories(user_id):
                memories = (
                    db.db.query(MemoryItem)
                    .filter(
                        MemoryItem.user_id == user_id,
                        MemoryItem.is_active == True,
                        MemoryItem.created_at >= since,
                    )
                    .order_by(MemoryItem.created_at.asc())
                    .limit(500)
                    .all()
                )

        buckets = {
            key: {
                "period": key,
                "start": start,
                "end": end,
                "emotions": Counter(),
                "records": 0,
                "intensity_sum": 0.0,
                "intensity_count": 0,
                "journal_entries": 0,
                "emotion_records": 0,
                "checkins": 0,
                "progress_sum": 0.0,
                "themes": Counter(),
            }
            for key, start, end in windows
        }
        for item in emotions:
            bucket = self._bucket_for(buckets, item.created_at)
            if not bucket:
                continue
            bucket["emotions"][item.emotion or "neutral"] += 1
            bucket["records"] += 1
            bucket["emotion_records"] += 1
            bucket["intensity_sum"] += float(item.intensity or 0)
            bucket["intensity_count"] += 1
        for item in journals:
            bucket = self._bucket_for(buckets, item.created_at)
            if not bucket:
                continue
            bucket["emotions"][item.mood or "neutral"] += 1
            bucket["records"] += 1
            bucket["journal_entries"] += 1
            bucket["intensity_sum"] += float(item.intensity or 0)
            bucket["intensity_count"] += 1
            self._increment_themes(
                bucket["themes"],
                decrypt_sensitive_field(item.note) or "",
            )
        for item in checkins:
            bucket = self._bucket_for(buckets, item.checkin_date)
            if not bucket:
                continue
            bucket["checkins"] += 1
            bucket["progress_sum"] += float(item.progress or 0)
        for item in memories:
            if item.expires_at and item.expires_at <= datetime.utcnow():
                continue
            if item.sensitivity == "sensitive" and not item.user_confirmed:
                continue
            bucket = self._bucket_for(buckets, item.created_at)
            if not bucket:
                continue
            self._increment_themes(
                bucket["themes"],
                item.summary or item.content or "",
            )

        reports = []
        previous_score = None
        for key, start, end in windows:
            value = buckets[key]
            average_intensity = (
                value["intensity_sum"] / value["intensity_count"]
                if value["intensity_count"]
                else 0
            )
            dominant = (
                value["emotions"].most_common(1)[0][0]
                if value["emotions"]
                else None
            )
            wellbeing_score = self._wellbeing_score(
                value["emotions"],
                average_intensity,
            )
            if previous_score is None:
                direction = "baseline"
            elif wellbeing_score - previous_score >= 0.5:
                direction = "improving"
            elif wellbeing_score - previous_score <= -0.5:
                direction = "declining"
            else:
                direction = "stable"
            previous_score = wellbeing_score
            reports.append(
                {
                    "period": key,
                    "period_start": start.date().isoformat(),
                    "period_end": (end - timedelta(days=1)).date().isoformat(),
                    "records": value["records"],
                    "emotion_records": value["emotion_records"],
                    "journal_entries": value["journal_entries"],
                    "checkins": value["checkins"],
                    "average_intensity": round(average_intensity, 1),
                    "dominant_emotion": dominant,
                    "emotion_distribution": dict(value["emotions"]),
                    "average_progress": round(
                        value["progress_sum"] / max(1, value["checkins"]),
                        1,
                    )
                    if value["checkins"]
                    else 0,
                    "completion_rate": round(
                        value["progress_sum"] / max(1, value["checkins"]) / 100,
                        3,
                    )
                    if value["checkins"]
                    else 0,
                    "themes": dict(value["themes"]),
                    "wellbeing_score": round(wellbeing_score, 2),
                    "trend": direction,
                }
            )
        latest = reports[-1]
        previous = reports[-2] if len(reports) > 1 else None
        delta = (
            round(latest["wellbeing_score"] - previous["wellbeing_score"], 2)
            if previous
            else 0
        )
        return {
            "granularity": granularity,
            "periods": reports,
            "latest_period": latest["period"],
            "trend": latest["trend"],
            "wellbeing_delta": delta,
            "summary": self._trend_summary(reports, granularity),
            "source_counts": {
                "emotion_records": len(emotions),
                "journal_entries": len(journals),
                "checkins": len(checkins),
                "authorized_memories": len(memories),
            },
            "privacy_note": (
                "长期报告只聚合记录数量、情绪、计划完成度和生活主题；"
                "不返回原始日记或敏感记忆正文。"
            ),
        }

    def record_recommendation_feedback(
        self,
        user_id: str,
        *,
        category: str,
        signal: str,
    ) -> Dict[str, Any]:
        if category not in self.RECOMMENDATION_CATEGORIES:
            raise ValueError("不支持的成长建议类别")
        if signal not in self.FEEDBACK_SIGNALS:
            raise ValueError("不支持的建议反馈信号")
        row = RecommendationFeedback(
            feedback_id=f"recfb_{uuid.uuid4().hex}",
            user_id=user_id,
            category=category,
            signal=signal,
        )
        with DatabaseManager() as db:
            db.db.add(row)
            db.db.commit()
            db.db.refresh(row)
            return {
                "feedback_id": row.feedback_id,
                "category": row.category,
                "signal": row.signal,
                "created_at": row.created_at.isoformat() if row.created_at else None,
            }

    @staticmethod
    def _generate_with_llm(
        llm,
        report: Dict[str, Any],
        evidence: List[Dict[str, Any]],
        *,
        long_term_trends: List[Dict[str, Any]],
        themes: Dict[str, int],
    ) -> Optional[Dict[str, Any]]:
        evidence_text = "\n".join(
            f"{item['evidence_id']} [{item['source_type']} {item['date']} "
            f"mood={item.get('mood')} intensity={item.get('intensity')}]: "
            f"{item.get('excerpt', '')[:220]}"
            for item in evidence[:20]
        )
        prompt = (
            "根据授权证据生成温和、可解释的周报。不得诊断、处方或夸大结论。"
            "每条洞察必须引用 evidence_id；证据不足时明确说明。\n\n"
            f"统计摘要：{json.dumps(report, ensure_ascii=False)}\n\n"
            f"近 90 天月度趋势：{json.dumps(long_term_trends, ensure_ascii=False)}\n"
            f"长期主题计数：{json.dumps(themes, ensure_ascii=False)}\n\n"
            f"授权证据：\n{evidence_text or '无额外日记或记忆证据'}\n\n"
            "只返回 JSON："
            '{"summary":"...","overall_tone":"...","insights":['
            '{"title":"...","detail":"...","evidence_ids":["J1"],'
            '"rationale":"为什么由此证据得出","confidence":0.0}],'
            '"next_steps":["..."]}'
        )
        try:
            response = llm.invoke(
                [
                    ("system", "你是谨慎、可解释的心理健康成长记录总结助手。"),
                    ("user", prompt),
                ]
            )
            text = str(getattr(response, "content", response) or "").strip()
            start = text.find("{")
            end = text.rfind("}") + 1
            result = json.loads(text[start:end])
            valid_ids = {item["evidence_id"] for item in evidence}
            result["insights"] = [
                {
                    **item,
                    "evidence_ids": [
                        value
                        for value in item.get("evidence_ids", [])
                        if value in valid_ids
                    ],
                }
                for item in result.get("insights", [])[:6]
            ]
            result["generated_by"] = "llm"
            return result
        except Exception:
            return None

    @staticmethod
    def _fallback_insight(
        report: Dict[str, Any],
        evidence: List[Dict[str, Any]],
        *,
        long_term_trends: List[Dict[str, Any]],
        themes: Dict[str, int],
    ) -> Dict[str, Any]:
        insights = []
        if report.get("dominant_emotion"):
            insights.append(
                {
                    "title": "本周主要情绪",
                    "detail": (
                        f"本周较常出现「"
                        f"{EMOTION_LABELS.get(report['dominant_emotion'], report['dominant_emotion'])}」"
                        f"，平均强度 {report.get('average_intensity', 0)}/10。"
                    ),
                    "evidence_ids": [],
                    "rationale": "来自本周情绪记录和日记的聚合统计。",
                    "confidence": 0.7,
                }
            )
        if report.get("checkins"):
            insights.append(
                {
                    "title": "行动连续性",
                    "detail": f"本周完成 {report['checkins']} 次成长打卡。",
                    "evidence_ids": [],
                    "rationale": "来自成长计划打卡记录。",
                    "confidence": 0.8,
                }
            )
        if evidence:
            insights.append(
                {
                    "title": "可回看的具体片段",
                    "detail": f"本周有 {len(evidence)} 条经过授权的日记或记忆证据可供回顾。",
                    "evidence_ids": [item["evidence_id"] for item in evidence[:4]],
                    "rationale": "这些证据用于帮助理解统计结果背后的具体经历。",
                    "confidence": 0.75,
                }
            )
        if long_term_trends:
            latest = long_term_trends[-1]
            insights.append(
                {
                    "title": "跨月变化",
                    "detail": (
                        f"{latest['month']} 已记录 {latest['records']} 条情绪或日记，"
                        f"平均强度 {latest['average_intensity']}/10。"
                    ),
                    "evidence_ids": [],
                    "rationale": "来自近 90 天按月聚合趋势。",
                    "confidence": 0.68,
                }
            )
        if themes:
            themed = "、".join(
                f"{key} {value} 次"
                for key, value in sorted(
                    themes.items(),
                    key=lambda item: item[1],
                    reverse=True,
                )
            )
            insights.append(
                {
                    "title": "长期生活主题",
                    "detail": f"近期记录涉及：{themed}。",
                    "evidence_ids": [
                        item["evidence_id"]
                        for item in evidence
                        if item["source_type"] == "long_term"
                    ][:3],
                    "rationale": "来自授权日记和记忆中的睡眠、运动、社交及工作关键词。",
                    "confidence": 0.62,
                }
            )
        return {
            "summary": report.get("summary") or "本周记录较少，可以继续从一条简短日记开始。",
            "overall_tone": "平稳观察",
            "insights": insights,
            "next_steps": [
                "继续记录睡眠、压力和情绪强度。",
                "选择一个足够小的成长行动。",
                "如果高强度情绪持续，主动联系可信任的人或专业人士。",
            ],
            "generated_by": "deterministic_fallback",
        }

    def recommend(self, user_id: str, days: int = 30) -> Dict[str, Any]:
        since = datetime.utcnow() - timedelta(days=max(7, min(days, 90)))
        with DatabaseManager() as db:
            emotions = (
                db.db.query(EmotionAnalysis)
                .filter(
                    EmotionAnalysis.user_id == user_id,
                    EmotionAnalysis.created_at >= since,
                )
                .all()
            )
            journals = (
                db.db.query(MoodJournalEntry)
                .filter(
                    MoodJournalEntry.user_id == user_id,
                    MoodJournalEntry.created_at >= since,
                )
                .all()
            )
            high_crises = (
                db.db.query(CrisisEvent)
                .filter(
                    CrisisEvent.user_id == user_id,
                    CrisisEvent.created_at >= since,
                    CrisisEvent.risk_level.in_(("high", "critical")),
                )
                .count()
            )
            plans = (
                db.db.query(GrowthPlan)
                .filter(GrowthPlan.user_id == user_id)
                .order_by(GrowthPlan.created_at.desc())
                .limit(30)
                .all()
            )
            plan_ids = [item.plan_id for item in plans]
            checkins = (
                db.db.query(GrowthPlanCheckin)
                .filter(
                    GrowthPlanCheckin.user_id == user_id,
                    GrowthPlanCheckin.plan_id.in_(plan_ids),
                    GrowthPlanCheckin.checkin_date >= since,
                )
                .all()
                if plan_ids
                else []
            )
            personalization = (
                db.db.query(UserPersonalization)
                .filter(UserPersonalization.user_id == user_id)
                .first()
            )
            recommendation_feedback = (
                db.db.query(RecommendationFeedback)
                .filter(
                    RecommendationFeedback.user_id == user_id,
                    RecommendationFeedback.created_at >= since - timedelta(days=150),
                )
                .order_by(RecommendationFeedback.created_at.desc())
                .all()
            )
            coach_state = (
                db.db.query(UserGrowthCoachState)
                .filter(UserGrowthCoachState.user_id == user_id)
                .first()
            )
        counts = Counter(item.emotion or "neutral" for item in emotions)
        counts.update(item.mood or "neutral" for item in journals)
        intensity_values = [
            float(item.intensity or 0) for item in emotions
        ] + [float(item.intensity or 0) for item in journals]
        average = sum(intensity_values) / len(intensity_values) if intensity_values else 0
        dominant = counts.most_common(1)[0][0] if counts else None
        anxiety_score = sum(
            counts.get(name, 0) for name in ("anxiety", "anxious", "fear", "tense")
        )
        low_mood_score = sum(
            counts.get(name, 0) for name in ("sadness", "sad", "低落", "疲惫")
        )
        expected_checkins = sum(max(1, int(plan.weekly_target or 3)) for plan in plans)
        completion_rate = (
            min(1.0, len(checkins) / expected_checkins)
            if expected_checkins
            else 0.0
        )
        preferred_topics = GrowthInsightService._json_list(
            personalization.preferred_topics if personalization else None
        )
        avoided_topics = GrowthInsightService._json_list(
            personalization.avoided_topics if personalization else None
        )
        historical_text = " ".join(
            f"{plan.title or ''} {plan.goal or ''} {plan.motivation or ''}"
            for plan in plans
        )
        feedback_by_category = defaultdict(list)
        for item in recommendation_feedback:
            feedback_by_category[item.category].append(item.signal)
        feedback_total = len(recommendation_feedback)
        coach_mode = coach_state.mode if coach_state else "normal"
        difficulty_factor = (
            float(coach_state.difficulty_factor or 1.0)
            if coach_state
            else 1.0
        )
        if (
            coach_state
            and coach_mode != "normal"
            and coach_state.resume_at
            and coach_state.resume_at <= datetime.utcnow()
        ):
            coach_mode = "normal"
            difficulty_factor = 1.0
        recommendations = []
        if anxiety_score or average >= 6:
            recommendations.append(
                {
                    "category": "breathing",
                    "title": "每天 3 分钟呼吸练习",
                    "goal": "在压力升高时完成一次缓慢呼吸或正念练习。",
                    "motivation": "用短时、可完成的身体调节降低紧张感。",
                    "weekly_target": 5,
                    "priority": "high",
                    "evidence": f"焦虑/紧张记录 {anxiety_score} 次，平均强度 {average:.1f}/10。",
                }
            )
        if low_mood_score or average >= 7:
            recommendations.append(
                {
                    "category": "sleep",
                    "title": "稳定睡眠节律",
                    "goal": "连续一周记录入睡时间，并把目标固定在一个可执行的时间区间。",
                    "motivation": "睡眠变化可能影响情绪和恢复能力。",
                    "weekly_target": 7,
                    "priority": "high" if average >= 7 else "medium",
                    "evidence": f"低落/疲惫记录 {low_mood_score} 次。",
                }
            )
        recommendations.append(
            {
                "category": "exercise",
                "title": "每周三次轻量活动",
                "goal": "选择散步、拉伸或轻运动 10-20 分钟。",
                "motivation": "用低门槛活动建立规律和掌控感。",
                "weekly_target": 3,
                "priority": "medium",
                "evidence": f"近 {days} 天共有 {len(intensity_values)} 条情绪记录。",
            }
        )
        if high_crises or (average >= 8 and len(intensity_values) >= 3):
            recommendations.insert(
                0,
                {
                    "category": "help_seeking",
                    "title": "建立现实支持联系",
                    "goal": "本周联系一位可信任的人或专业支持渠道，并记录可使用的求助方式。",
                    "motivation": "持续高强度痛苦时，现实支持比独自承受更重要。",
                    "weekly_target": 1,
                    "priority": "critical",
                    "evidence": (
                        f"高风险危机事件 {high_crises} 次，平均情绪强度 {average:.1f}/10。"
                    ),
                },
            )
        for item in recommendations:
            keywords = {
                "breathing": ("呼吸", "正念", "冥想", "放松"),
                "sleep": ("睡眠", "早睡", "入睡", "作息"),
                "exercise": ("运动", "散步", "跑步", "瑜伽", "拉伸"),
                "help_seeking": ("求助", "医生", "咨询", "朋友", "家人"),
            }[item["category"]]
            preference_hits = sum(
                1 for keyword in keywords if keyword in " ".join(preferred_topics)
            )
            historical_hits = sum(
                1 for keyword in keywords if keyword in historical_text
            )
            avoidance_hit = any(keyword in " ".join(avoided_topics) for keyword in keywords)
            base_target = int(item.get("weekly_target", 3))
            signals = feedback_by_category.get(item["category"], [])
            positive_feedback = sum(
                signal in {"accepted", "helpful"}
                for signal in signals
            )
            negative_feedback = sum(
                signal in {"dismissed", "not_helpful", "not_for_me"}
                for signal in signals
            )
            feedback_count = positive_feedback + negative_feedback
            positive_rate = positive_feedback / max(1, feedback_count)
            negative_rate = negative_feedback / max(1, feedback_count)
            ucb_score = (
                positive_rate
                + math.sqrt(
                    2 * math.log(feedback_total + 1)
                    / max(1, feedback_count)
                )
                if feedback_count
                else 0.55
            )
            if completion_rate < 0.35:
                adaptive_target = max(1, base_target - 1)
                adaptation = "最近计划完成率偏低，先降低每周目标。"
            elif completion_rate > 0.75 and len(checkins) >= 3:
                adaptive_target = min(14, base_target + 1)
                adaptation = "近期完成率较好，适度提高挑战。"
            else:
                adaptive_target = base_target
                adaptation = "保持当前难度，继续积累完成记录。"
            if (
                feedback_count >= 2
                and positive_rate >= 0.6
                and completion_rate >= 0.45
            ):
                adaptive_target = min(14, adaptive_target + 1)
                adaptation += " 类似建议的反馈较好，适当增加目标。"
            elif feedback_count >= 2 and negative_rate >= 0.6:
                adaptive_target = max(1, adaptive_target - 1)
                adaptation += " 类似建议近期反馈一般，降低目标和排序。"
            if avoidance_hit:
                item["priority"] = "low"
                adaptation += " 你曾表示希望避开这一方向，因此降低排序。"
            if coach_mode in {"tired", "low_energy", "recovery"}:
                adaptive_target = max(
                    1,
                    min(adaptive_target, round(base_target * difficulty_factor)),
                )
                if item["category"] != "help_seeking":
                    item["priority"] = (
                        "low" if item["priority"] == "medium" else item["priority"]
                    )
                adaptation += " 当前处于恢复模式，目标已自动降低。"
            if (
                item["category"] != "help_seeking"
                and negative_rate >= 0.6
                and feedback_count >= 2
            ):
                item["priority"] = "low"
            item["weekly_target"] = adaptive_target
            item["difficulty"] = GrowthInsightService._difficulty(adaptive_target)
            item["preference_score"] = preference_hits + historical_hits
            item["feedback_score"] = round(ucb_score, 3)
            item["feedback"] = {
                "positive": positive_feedback,
                "negative": negative_feedback,
                "positive_rate": round(positive_rate, 3) if feedback_count else None,
            }
            item["adaptive_reason"] = adaptation
            item["completion_rate"] = round(completion_rate, 3)
            item["ranking_score"] = round(
                min(1.0, ucb_score) * 0.45
                + min(1.0, (preference_hits + historical_hits) / 4) * 0.2
                + min(1.0, completion_rate) * 0.35,
                3,
            )
        recommendations.sort(
            key=lambda item: (
                {"critical": 0, "high": 1, "medium": 2, "low": 3}.get(
                    item["priority"],
                    4,
                ),
                -item.get("ranking_score", 0),
            )
        )
        return {
            "window_days": days,
            "dominant_emotion": EMOTION_LABELS.get(dominant, dominant),
            "average_intensity": round(average, 1),
            "recommendations": recommendations[:4],
            "plan_context": {
                "plan_count": len(plans),
                "checkins_30d": len(checkins),
                "expected_checkins_30d": expected_checkins,
                "completion_rate": round(completion_rate, 3),
                "preferred_topics": preferred_topics,
                "avoided_topics": avoided_topics,
                "recommendation_feedback_count": feedback_total,
                "coach_state": {
                    "mode": coach_mode,
                    "difficulty_factor": difficulty_factor,
                },
            },
            "recurrence_prevention": (
                [
                    "保持最低可行目标，不再追加未完成计划。",
                    "记录复发前的睡眠、压力或社交触发因素。",
                    "连续三天状态下降时恢复练习并联系可信任的人。",
                ]
                if high_crises
                or low_mood_score >= 2
                or (expected_checkins and completion_rate < 0.3)
                else []
            ),
            "disclaimer": "建议用于自助成长和记录，不构成诊断或治疗建议。",
        }

    @staticmethod
    def _json_list(value: Optional[str]) -> List[str]:
        if not value:
            return []
        try:
            parsed = json.loads(value)
        except (TypeError, json.JSONDecodeError):
            return []
        return [str(item) for item in parsed] if isinstance(parsed, list) else []

    @staticmethod
    def _difficulty(weekly_target: int) -> str:
        if weekly_target <= 2:
            return "gentle"
        if weekly_target <= 5:
            return "standard"
        return "challenging"

    @staticmethod
    def _period_windows(
        granularity: str,
        periods: int,
    ) -> List[tuple[str, datetime, datetime]]:
        now = datetime.utcnow()
        windows = []
        if granularity == "week":
            current_start = datetime(now.year, now.month, now.day) - timedelta(
                days=now.weekday()
            )
            for offset in range(periods - 1, -1, -1):
                start = current_start - timedelta(days=7 * offset)
                end = start + timedelta(days=7)
                windows.append(
                    (f"{start.isocalendar().year}-W{start.isocalendar().week:02d}", start, end)
                )
            return windows
        if granularity == "month":
            year, month = now.year, now.month
            for offset in range(periods - 1, -1, -1):
                total = year * 12 + month - 1 - offset
                item_year, item_month_zero = divmod(total, 12)
                start = datetime(item_year, item_month_zero + 1, 1)
                next_total = total + 1
                next_year, next_month_zero = divmod(next_total, 12)
                end = datetime(next_year, next_month_zero + 1, 1)
                windows.append(
                    (start.strftime("%Y-%m"), start, end)
                )
            return windows
        if granularity == "quarter":
            current_quarter = (now.month - 1) // 3 + 1
            current_index = now.year * 4 + current_quarter - 1
            for offset in range(periods - 1, -1, -1):
                total = current_index - offset
                year, quarter_zero = divmod(total, 4)
                start_month = quarter_zero * 3 + 1
                start = datetime(year, start_month, 1)
                if start_month + 3 > 12:
                    end = datetime(year + 1, 1, 1)
                else:
                    end = datetime(year, start_month + 3, 1)
                windows.append(
                    (f"{year}-Q{quarter_zero + 1}", start, end)
                )
            return windows
        for year in range(now.year - periods + 1, now.year + 1):
            windows.append((str(year), datetime(year, 1, 1), datetime(year + 1, 1, 1)))
        return windows

    @staticmethod
    def _bucket_for(buckets: Dict[str, Dict[str, Any]], value: datetime):
        for bucket in buckets.values():
            if bucket["start"] <= value < bucket["end"]:
                return bucket
        return None

    @staticmethod
    def _increment_themes(counter: Counter, text: str) -> None:
        lowered = (text or "").lower()
        themes = {
            "sleep": ("睡", "失眠", "熬夜", "早醒", "作息"),
            "exercise": ("运动", "散步", "跑步", "瑜伽", "拉伸", "锻炼"),
            "social": ("朋友", "家人", "同事", "社交", "关系", "伴侣"),
            "work": ("工作", "加班", "项目", "绩效", "汇报"),
            "self_care": ("休息", "放松", "呼吸", "正念", "照顾自己"),
        }
        for name, keywords in themes.items():
            if any(keyword in lowered for keyword in keywords):
                counter[name] += 1

    @staticmethod
    def _wellbeing_score(counts: Counter, average_intensity: float) -> float:
        positive = sum(
            counts.get(key, 0)
            for key in ("joy", "happy", "calm", "neutral", "开心", "平静")
        )
        negative = sum(
            counts.get(key, 0)
            for key in (
                "sadness",
                "sad",
                "anxiety",
                "anxious",
                "fear",
                "anger",
                "低落",
                "焦虑",
                "紧张",
                "生气",
                "疲惫",
                "有压力",
            )
        )
        total = positive + negative
        if not total:
            return 0.0
        base = (positive / total) * 10
        intensity_penalty = max(0.0, average_intensity - 5) * 0.45
        return max(0.0, min(10.0, base - intensity_penalty))

    @staticmethod
    def _trend_summary(reports: List[Dict[str, Any]], granularity: str) -> str:
        if not reports:
            return "暂无可用于长期趋势的记录。"
        latest = reports[-1]
        label = {
            "week": "周",
            "month": "月",
            "quarter": "季度",
            "year": "年度",
        }[granularity]
        if latest["records"] == 0:
            return f"本{label}还没有记录，继续记录后再观察长期变化。"
        direction = {
            "improving": "较上一周期有所改善",
            "declining": "较上一周期有所下降",
            "stable": "与上一周期基本稳定",
            "baseline": "已建立首个观察基线",
        }[latest["trend"]]
        return (
            f"{latest['period']} 共记录 {latest['records']} 条，"
            f"主要情绪为 {EMOTION_LABELS.get(latest['dominant_emotion'], latest['dominant_emotion']) }，"
            f"整体状态{direction}。"
        )


growth_insight_service = GrowthInsightService()
