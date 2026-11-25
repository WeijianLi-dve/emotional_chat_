"""Small offline ML classifiers for emotion and intent fallback."""

from __future__ import annotations

from typing import List, Tuple

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline


EMOTION_TRAINING_DATA: List[Tuple[str, str]] = [
    ("今天真的很开心，事情都很顺利", "happy"),
    ("我太高兴了，终于完成目标", "happy"),
    ("今天心情很好，想分享好消息", "happy"),
    ("最近很快乐，生活有盼头", "happy"),
    ("这件事让我特别满意", "happy"),
    ("我难过了一整天，什么都不想做", "sad"),
    ("心里很伤心，忍不住想哭", "sad"),
    ("感觉很失落，好像被丢下了", "sad"),
    ("最近很痛苦，提不起精神", "sad"),
    ("我觉得很悲伤，没法振作", "sad"),
    ("我真的非常生气，快控制不住了", "angry"),
    ("这件事让我很愤怒", "angry"),
    ("我被气到了，特别恼火", "angry"),
    ("烦死了，怎么总是这样", "angry"),
    ("我对这个结果很不满", "angry"),
    ("我很焦虑，不知道接下来怎么办", "anxious"),
    ("心里一直担心，停不下来", "anxious"),
    ("最近很紧张，睡也睡不好", "anxious"),
    ("我害怕事情会变得更糟", "anxious"),
    ("总有一种不安的感觉", "anxious"),
    ("我特别期待明天的结果", "excited"),
    ("我太激动了，迫不及待想开始", "excited"),
    ("想到这件事就兴奋", "excited"),
    ("终于等到这个机会，充满期待", "excited"),
    ("有个好消息让我很振奋", "excited"),
    ("我很迷茫，不知道该怎么选", "confused"),
    ("越想越不明白，脑子很乱", "confused"),
    ("我有点困惑，信息太多了", "confused"),
    ("不确定自己应该做什么", "confused"),
    ("思路卡住了，想不清方向", "confused"),
    ("努力了也没有结果，很挫败", "frustrated"),
    ("我有点失望，事情没按计划走", "frustrated"),
    ("感觉很无奈，使不上劲", "frustrated"),
    ("一次次失败让我很泄气", "frustrated"),
    ("我很烦躁，事情总是不顺", "frustrated"),
    ("最近很孤独，没有人可以说话", "lonely"),
    ("感觉自己总是一个人", "lonely"),
    ("晚上很寂寞，想有人陪", "lonely"),
    ("身边的人很多，但我还是孤单", "lonely"),
    ("我没人可以倾诉", "lonely"),
    ("谢谢你愿意听我说", "grateful"),
    ("真的很感谢你的帮助", "grateful"),
    ("我很感恩现在拥有的一切", "grateful"),
    ("谢谢你的陪伴，我很感动", "grateful"),
    ("很珍惜你给的支持", "grateful"),
    ("今天过得比较平静", "neutral"),
    ("我还没想好要聊什么", "neutral"),
    ("就是普通的一天", "neutral"),
    ("现在情绪没有太大起伏", "neutral"),
    ("我先看看情况再说", "neutral"),
]


INTENT_TRAINING_DATA: List[Tuple[str, str]] = [
    ("我今天很难过，想找人说说", "emotion"),
    ("最近焦虑得睡不着", "emotion"),
    ("心里很委屈，想哭", "emotion"),
    ("我很孤独，没人理解我", "emotion"),
    ("今天心情特别低落", "emotion"),
    ("你能告诉我怎么缓解压力吗", "advice"),
    ("遇到这种情况应该怎么办", "advice"),
    ("有什么办法让自己冷静下来", "advice"),
    ("请给我一些处理失眠的建议", "advice"),
    ("我该如何和家人沟通", "advice"),
    ("你好，今天过得怎么样", "chat"),
    ("早上好，来聊聊天吧", "chat"),
    ("在吗，随便聊聊", "chat"),
    ("嗨，今天天气不错", "chat"),
    ("谢谢你的陪伴", "chat"),
    ("提醒我明晚九点做呼吸练习", "function"),
    ("帮我设置一个日程", "function"),
    ("记录一下我明天要复查", "function"),
    ("查看我的情绪趋势", "function"),
    ("播放一段放松音频", "function"),
    ("我想结束生命", "crisis"),
    ("我不想活了", "crisis"),
    ("我准备伤害自己", "crisis"),
    ("活着没有意义，想死", "crisis"),
    ("我已经写好遗书", "crisis"),
    ("我想聊聊最近发生的事", "conversation"),
    ("最近有一些变化，想梳理一下", "conversation"),
    ("我在考虑换工作", "conversation"),
    ("想复盘一下昨天的情况", "conversation"),
    ("我们继续刚才的话题", "conversation"),
]


def build_linear_classifier(training_data: List[Tuple[str, str]]) -> Pipeline:
    texts = [text for text, _label in training_data]
    labels = [label for _text, label in training_data]
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    analyzer="char",
                    ngram_range=(1, 3),
                    lowercase=True,
                ),
            ),
            (
                "classifier",
                LogisticRegression(max_iter=500, random_state=42),
            ),
        ]
    ).fit(texts, labels)


class OfflineLinearClassifiers:
    def __init__(self):
        self.emotion_model = build_linear_classifier(EMOTION_TRAINING_DATA)
        self.intent_model = build_linear_classifier(INTENT_TRAINING_DATA)

    def predict_emotion(self, text: str):
        probabilities = self.emotion_model.predict_proba([text])[0]
        classes = self.emotion_model.named_steps["classifier"].classes_
        ranked = sorted(
            zip(classes, probabilities),
            key=lambda item: float(item[1]),
            reverse=True,
        )
        return ranked[0][0], float(ranked[0][1]), ranked[:3]

    def predict_intent(self, text: str):
        probabilities = self.intent_model.predict_proba([text])[0]
        classes = self.intent_model.named_steps["classifier"].classes_
        ranked = sorted(
            zip(classes, probabilities),
            key=lambda item: float(item[1]),
            reverse=True,
        )
        return ranked[0][0], float(ranked[0][1]), ranked[:3]


offline_classifiers = OfflineLinearClassifiers()
