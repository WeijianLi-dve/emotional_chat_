#!/usr/bin/env python3
"""Generate the three tab-bar icon pairs used by the mini program."""

from pathlib import Path

from PIL import Image, ImageDraw


SIZE = 324
OUTPUT_SIZE = 81
OUTPUT_DIR = Path(__file__).resolve().parents[1] / "src" / "assets" / "tabbar"
NORMAL = "#6B817B"
SELECTED = "#173632"


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def line(
    draw: ImageDraw.ImageDraw,
    points: list[tuple[int, int]],
    fill: str,
    width: int,
) -> None:
    draw.line(points, fill=fill, width=width, joint="curve")
    radius = width // 2
    for point in (points[0], points[-1]):
        draw.ellipse(
            (
                point[0] - radius,
                point[1] - radius,
                point[0] + radius,
                point[1] + radius,
            ),
            fill=fill,
        )


def draw_chat(fill: str, active: bool) -> Image.Image:
    image, draw = canvas()
    box = (38, 62, 286, 222)
    width = 18
    if active:
        draw.rounded_rectangle(box, radius=42, fill=fill)
        draw.polygon([(94, 214), (162, 214), (115, 266)], fill=fill)
        line(draw, [(91, 143), (223, 143)], "#F7FAF8", 15)
    else:
        draw.rounded_rectangle(box, radius=42, outline=fill, width=width)
        line(draw, [(94, 214), (164, 214), (115, 268)], fill, 18)
        line(draw, [(91, 143), (223, 143)], fill, 13)
    return image


def draw_history(fill: str, active: bool) -> Image.Image:
    image, draw = canvas()
    width = 17
    if active:
        draw.rounded_rectangle((70, 34, 246, 262), radius=32, fill=fill)
        draw.rounded_rectangle((50, 58, 226, 286), radius=32, fill=fill)
        line(draw, [(102, 127), (174, 127)], "#F7FAF8", 14)
        line(draw, [(102, 174), (154, 174)], "#F7FAF8", 14)
    else:
        draw.rounded_rectangle((72, 36, 246, 258), radius=30, outline=fill, width=width)
        draw.rounded_rectangle((52, 62, 226, 284), radius=30, outline=fill, width=width)
        line(draw, [(102, 128), (176, 128)], fill, 13)
        line(draw, [(102, 174), (155, 174)], fill, 13)
    return image


def draw_profile(fill: str, active: bool) -> Image.Image:
    image, draw = canvas()
    width = 18
    head = (116, 42, 208, 134)
    shoulders = (58, 166, 266, 306)
    if active:
        draw.ellipse(head, fill=fill)
        draw.rounded_rectangle((58, 176, 266, 286), radius=90, fill=fill)
    else:
        draw.ellipse(head, outline=fill, width=width)
        draw.arc(shoulders, start=190, end=350, fill=fill, width=width)
    return image


def draw_emotion(fill: str, active: bool) -> Image.Image:
    image, draw = canvas()
    width = 17
    if active:
        draw.ellipse((40, 40, 284, 284), fill=fill)
        points = []
        for index in range(81):
            x = 82 + index * 2
            wave = (index % 20) / 20
            y = 162 + int((wave - 0.5) * 54 * (1 if index // 20 % 2 == 0 else -1))
            points.append((x, y))
        line(draw, points, "#F7FAF8", 14)
    else:
        draw.ellipse((40, 40, 284, 284), outline=fill, width=width)
        points = []
        for index in range(81):
            x = 82 + index * 2
            wave = (index % 20) / 20
            y = 162 + int((wave - 0.5) * 54 * (1 if index // 20 % 2 == 0 else -1))
            points.append((x, y))
        line(draw, points, fill, 13)
    return image


def save_icon(name: str, image: Image.Image) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    resized = image.resize((OUTPUT_SIZE, OUTPUT_SIZE), Image.Resampling.LANCZOS)
    resized.save(OUTPUT_DIR / f"{name}.png", optimize=True)


save_icon("chat", draw_chat(NORMAL, False))
save_icon("chat-active", draw_chat(SELECTED, True))
save_icon("history", draw_history(NORMAL, False))
save_icon("history-active", draw_history(SELECTED, True))
save_icon("emotion", draw_emotion(NORMAL, False))
save_icon("emotion-active", draw_emotion(SELECTED, True))
save_icon("profile", draw_profile(NORMAL, False))
save_icon("profile-active", draw_profile(SELECTED, True))
