"""Account deletion must cover every user-owned ORM table."""

import ast
from pathlib import Path

from backend.services.privacy_service import USER_OWNED_MODELS


def test_account_deletion_covers_every_user_owned_model():
    source_path = Path(__file__).resolve().parents[2] / "database.py"
    tree = ast.parse(source_path.read_text(encoding="utf-8"))
    expected = set()
    for node in tree.body:
        if not isinstance(node, ast.ClassDef):
            continue
        if any(
            isinstance(statement, ast.Assign)
            and any(
                isinstance(target, ast.Name) and target.id == "user_id"
                for target in statement.targets
            )
            for statement in node.body
        ):
            expected.add(node.name)

    covered = {model.__name__ for model in USER_OWNED_MODELS}
    assert expected - {"User", "ChatSession"} <= covered
